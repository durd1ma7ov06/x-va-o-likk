// Jonli o'yinlar xotirada yuradi (soat, taklif, kim kirgani), har bir yurish bazaga yoziladi.
import { createEngine, other, type Color, type Engine, type GameKind } from '../shared/engine.ts';
import { AppError, after, all, detached, one, run, serial, tx, type GameRow } from './db.ts';
import { hub } from './hub.ts';

interface Person { id: number; name: string }
type Clock = Record<Color, number>;
interface Live {
  row: GameRow; engine: Engine; ms: Clock; turnAt: number;
  white: Person; black: Person; tournament: { id: number; title: string } | null;
  joined: Record<Color, boolean>; deadline: number;
  offer: Color | null; offeredAt: Clock; timer?: NodeJS.Timeout;
}
const live = new Map<number, Live>();
export const GAMES: GameKind[] = ['classic'];
export const MINUTES = [1, 3, 5, 10, 15];
const START_WAIT = 45_000;
let onTournamentGame: (g: GameRow) => Promise<void> = async () => {};
export const setTournamentHandler = (f: typeof onTournamentGame) => { onTournamentGame = f; };

// O'yin qatori o'yinchilar ismi va musobaqasi bilan: har yurishda qayta so'ralmaydi.
type Full = GameRow & { white_name: string; black_name: string; t_id: number | null; t_title: string | null; join_minutes: number | null };
const FULL = `SELECT g.*, coalesce(w.name, '?') white_name, coalesce(b.name, '?') black_name, t.id t_id, t.title t_title, t.join_minutes
  FROM games g JOIN users w ON w.id = g.white_id JOIN users b ON b.id = g.black_id
  LEFT JOIN matches m ON m.id = g.match_id LEFT JOIN tournaments t ON t.id = m.tournament_id`;
const people = (f: Full) => ({ white: { id: f.white_id, name: f.white_name }, black: { id: f.black_id, name: f.black_name }, tournament: f.t_id ? { id: f.t_id, title: f.t_title! } : null });

export interface NewGame { white: number; black: number; matchId?: number }
export interface GameSetup { game: GameKind; kind: GameRow['kind']; minutes: number; armageddon?: boolean; waitMs?: number }
export async function createGames(o: GameSetup, list: NewGame[]): Promise<number[]> {
  if (!list.length) return [];
  const ms = o.minutes * 60_000;
  const made = await all<{ id: number }>(`INSERT INTO games (game, kind, minutes, status, white_ms, black_ms, armageddon, created_at, white_id, black_id, match_id)
    SELECT ?::text, ?::text, ?::int, 'waiting', ?::int, ?::int, ?::int, ?::bigint, x.w, x.b, x.m
    FROM unnest(?::int[], ?::int[], ?::int[]) WITH ORDINALITY AS x (w, b, m, i) ORDER BY x.i RETURNING id`,
  o.game, o.kind, o.minutes, ms, ms, o.armageddon ? 1 : 0, Date.now(), list.map((g) => g.white), list.map((g) => g.black), list.map((g) => g.matchId ?? null));
  const ids = made.map((r) => r.id);
  const rows = await all<Full>(`${FULL} WHERE g.id = ANY(?::int[]) ORDER BY g.id`, ids);
  after(() => { for (const r of rows) attach(r, o.waitMs ?? START_WAIT); });
  for (const r of rows) for (const u of [r.white_id, r.black_id]) hub.emit(`u:${u}`, 'game:start', { id: r.id, kind: o.kind });
  return ids;
}

function attach(f: Full, waitMs: number) {
  const { white_name, black_name, t_id, t_title, join_minutes, ...row } = f;
  const l: Live = {
    row, engine: createEngine(row.moves ? row.moves.split(' ') : [], !!row.armageddon), ...people(f),
    ms: { w: row.white_ms, b: row.black_ms }, turnAt: Date.now(), joined: { w: false, b: false },
    deadline: Date.now() + waitMs, offer: null, offeredAt: { w: -1, b: -1 },
  };
  live.set(row.id, l);
  schedule(l);
}

/** Server qayta yonganda tugallanmagan o'yinlarni davom ettiradi. */
export async function restoreGames() {
  for (const g of await all<Full>(`${FULL} WHERE g.status <> 'finished'`)) if (!live.has(g.id)) attach(g, g.join_minutes ? g.join_minutes * 60_000 : START_WAIT);
}
/** Dastur to'xtayotganda yurayotgan soatlarni saqlab qo'yadi. */
export async function saveClocks() {
  await flushMoves();
  const on = [...live.values()].filter((l) => l.row.status === 'active');
  for (const l of live.values()) clearTimeout(l.timer);
  if (on.length) await run('UPDATE games g SET white_ms = x.w, black_ms = x.b FROM unnest(?::int[], ?::int[], ?::int[]) AS x (id, w, b) WHERE g.id = x.id AND g.status = \'active\'', on.map((l) => l.row.id), on.map((l) => left(l, 'w')), on.map((l) => left(l, 'b')));
}

const sideOf = (l: Live, uid: number): Color | null => (l.row.white_id === uid ? 'w' : l.row.black_id === uid ? 'b' : null);
const left = (l: Live, c: Color, now = Date.now()) =>
  Math.max(0, Math.round(l.ms[c] - (l.row.status === 'active' && l.engine.turn() === c ? now - l.turnAt : 0)));

function schedule(l: Live, min = 0) {
  clearTimeout(l.timer);
  const wait = l.row.status === 'waiting' ? l.deadline - Date.now() : left(l, l.engine.turn());
  l.timer = setTimeout(() => {
    serial(async () => {
      if (live.get(l.row.id) !== l) return;
      await (l.row.status === 'waiting' ? noShow(l) : flag(l));
    }).catch((e) => { console.error('O\'yin vaqti:', e.message); if (live.has(l.row.id)) schedule(l, 2000); });
  }, Math.max(min, wait) + 20);
}
async function noShow(l: Live) {
  // Navbat kutilayotganda ikkalasi kirib ulgurgan bo'lishi mumkin.
  if (l.deadline > Date.now()) return schedule(l);
  const { w, b } = l.joined;
  if (l.row.kind !== 'tournament') return finish(l, null, 'aborted');
  // Kelmagan o'yinchi shu payt boshqa musobaqada o'ynayotgan bo'lsa (ikki musobaqa birga), yutqazdirmay kutamiz.
  const busy = (uid: number) => [...live.values()].some((x) => x !== l && x.row.kind === 'tournament' && x.row.status === 'active' && sideOf(x, uid));
  if ((!w && busy(l.row.white_id)) || (!b && busy(l.row.black_id))) {
    l.deadline = Date.now() + 120_000;
    schedule(l);
    return push(l);
  }
  return finish(l, w === b ? null : w ? 'w' : 'b', 'noshow');
}
async function flag(l: Live) {
  const c = l.engine.turn();
  if (left(l, c) > 0) return schedule(l);
  return finish(l, other(c), 'time');
}

/** O'yin natijasi va setkadagi o'zgarish bitta tranzaksiyada: biri saqlanib, ikkinchisi yo'qolib qolmaydi. */
async function finish(l: Live, winner: Color | null, reason: string) {
  if (l.row.status === 'finished') return;
  const ms = { w: left(l, 'w'), b: left(l, 'b') };
  const r: GameRow = { ...l.row, status: 'finished', winner, reason, white_ms: ms.w, black_ms: ms.b, moves: l.engine.history.join(' '), ended_at: Date.now() };
  await tx(async () => {
    await run(`UPDATE games SET status = 'finished', winner = ?, reason = ?, white_ms = ?, black_ms = ?, moves = ?, ended_at = ? WHERE id = ?`,
      winner, reason, ms.w, ms.b, r.moves, r.ended_at, r.id);
    after(() => { clearTimeout(l.timer); l.row = r; l.ms = ms; live.delete(r.id); });
    hub.emit(`g:${r.id}`, 'game:state', view({ ...l, row: r, ms }));
    if (r.match_id && reason !== 'admin') await onTournamentGame(r);
  });
}

/** Admin oddiy o'yinni to'xtatadi; musobaqada g'olib setkadan belgilanadi. */
export const adminStop = (id: number) => serial(async () => {
  const l = live.get(id);
  if (!l) throw new AppError('not_found');
  if (l.row.kind === 'tournament') throw new AppError('use_bracket');
  await finish(l, null, 'admin');
});
export async function stopMatchGames(matchIds: number[]) {
  for (const l of [...live.values()]) if (l.row.match_id && matchIds.includes(l.row.match_id)) await finish(l, null, 'admin');
}
export function renameLive(id: number, name: string) {
  for (const l of live.values()) for (const p of [l.white, l.black]) if (p.id === id) p.name = name;
}

const view = (l: Live) => ({
  id: l.row.id, game: l.row.game, kind: l.row.kind, minutes: l.row.minutes, status: l.row.status,
  moves: l.engine.history, white: l.white, black: l.black, ms: { w: left(l, 'w'), b: left(l, 'b') },
  joined: l.joined, waitMs: l.row.status === 'waiting' ? Math.max(0, l.deadline - Date.now()) : 0,
  offer: l.offer, winner: l.row.winner, reason: l.row.reason, armageddon: !!l.row.armageddon, tournament: l.tournament,
});
export type GameView = ReturnType<typeof view>;
const push = (l: Live) => hub.emit(`g:${l.row.id}`, 'game:state', view(l));
async function oldGame(id: number): Promise<GameView> {
  const f = Number.isSafeInteger(id) && id > 0 && id < 2 ** 31 ? await one<Full>(`${FULL} WHERE g.id = ?`, id) : null;
  if (!f) throw new AppError('not_found');
  return {
    id: f.id, game: f.game, kind: f.kind, minutes: f.minutes, status: f.status, moves: f.moves ? f.moves.split(' ') : [], ...people(f),
    ms: { w: f.white_ms, b: f.black_ms }, joined: { w: true, b: true }, waitMs: 0, offer: null, winner: f.winner, reason: f.reason, armageddon: !!f.armageddon,
  };
}

export async function joinGame(id: number, uid: number): Promise<GameView> {
  const l = live.get(id);
  if (!l) return oldGame(id);
  const c = sideOf(l, uid);
  if (c && l.row.status === 'waiting' && !l.joined[c]) await serial(async () => {
    if (l.row.status !== 'waiting' || l.joined[c]) return;
    if (l.joined[other(c)]) {
      await run("UPDATE games SET status = 'active' WHERE id = ?", id);
      l.row.status = 'active';
      l.turnAt = Date.now();
    }
    l.joined[c] = true;
    schedule(l);
    push(l);
  });
  return view(l);
}

function mine(id: number, uid: number) {
  const l = live.get(id);
  const c = l && sideOf(l, uid);
  if (!l || !c) throw new AppError('not_found');
  if (l.row.status !== 'active') throw new AppError('not_started');
  return { l, c };
}
// Yurishlar to'planib yoziladi: bir yozuv ketayotganda kelganlarining hammasi keyingi bitta so'rovga tushadi.
const dirty = new Set<Live>();
let flushing: Promise<void> | null = null;
export const flushMoves = () => (flushing ??= (async () => {
  while (dirty.size) {
    const l = [...dirty]; dirty.clear();
    try {
      await run(`UPDATE games g SET moves = x.m, white_ms = x.w, black_ms = x.b FROM unnest(?::int[], ?::text[], ?::int[], ?::int[]) AS x (id, m, w, b)
        WHERE g.id = x.id AND g.status = 'active'`, l.map((x) => x.row.id), l.map((x) => x.engine.history.join(' ')), l.map((x) => x.ms.w), l.map((x) => x.ms.b));
    } catch (e) {
      console.error('Yurishlar yozilmadi, qayta uriniladi:', (e as Error).message);
      for (const x of l) if (live.has(x.row.id)) dirty.add(x);
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
})().finally(() => { flushing = null; }));
export function playMove(id: number, uid: number, move: string) {
  const at = Date.now(); // Vaqt yurish kelgan paytdan hisoblanadi, navbatda kutgani o'yinchidan yechilmaydi.
  return serial(async () => {
    const { l, c } = mine(id, uid);
    if (l.engine.turn() !== c) throw new AppError('not_your_turn');
    const ms = left(l, c, Math.max(at, l.turnAt));
    if (ms <= 0) return flag(l);
    if (!l.engine.play(move)) throw new AppError('illegal_move');
    l.ms[c] = ms;
    l.turnAt = Date.now();
    if (l.offer && l.offer !== c) l.offer = null;
    const r = l.engine.result();
    if (r) return finish(l, r.winner, r.reason);
    schedule(l);
    push(l); // Raqib yurishni darrov ko'radi, bazaga yozish uni kuttirmaydi.
    dirty.add(l);
    detached(() => void flushMoves());
  });
}
export const resign = (id: number, uid: number) => serial(async () => {
  const { l, c } = mine(id, uid);
  if (l.engine.history.length < 2 && l.row.kind !== 'tournament') return finish(l, null, 'aborted');
  return finish(l, other(c), 'resign');
});
export const draw = (id: number, uid: number, action: 'offer' | 'accept' | 'decline') => serial(async () => {
  const { l, c } = mine(id, uid);
  if (l.engine.vanish) throw new AppError('no_draw');
  if (action === 'accept' || (action === 'offer' && l.offer === other(c))) {
    if (l.offer !== other(c)) throw new AppError('no_offer');
    return finish(l, null, 'agreed');
  }
  if (action === 'decline') { if (l.offer === other(c)) l.offer = null; }
  else {
    // Bir yurishda bir marta: ketma-ket taklif bilan bezovta qilib bo'lmaydi.
    if (l.engine.history.length < l.offeredAt[c] + 2 && l.offeredAt[c] >= 0) throw new AppError('offer_wait');
    l.offer = c; l.offeredAt[c] = l.engine.history.length;
  }
  push(l);
});

export const activeGames = (uid: number) => [...live.values()].filter((l) => sideOf(l, uid)).map((l) => ({
  id: l.row.id, game: l.row.game, kind: l.row.kind, status: l.row.status, opponent: (l.row.white_id === uid ? l.black : l.white).name,
}));
export const liveList = () => [...live.values()].map(view);
export const liveCount = () => live.size;

// Raqib topish
interface Wait { uid: number; game: GameKind; minutes: number }
const queue: Wait[] = [];
export const queueSize = () => queue.length;
export const waiting = () => queue.map((q) => ({ uid: q.uid, game: q.game, minutes: q.minutes }));
const queueChanged = () => hub.emit('tours', 'queue:changed', waiting());
export function leaveQueue(uid: number) {
  const i = queue.findIndex((q) => q.uid === uid);
  if (i >= 0) { queue.splice(i, 1); queueChanged(); }
}
function checkFree(uid: number) {
  if ([...live.values()].some((l) => sideOf(l, uid) && l.row.kind !== 'tournament')) throw new AppError('already_playing');
}
export function checkParams(game: unknown, minutes: unknown): asserts game is GameKind {
  if (!GAMES.includes(game as GameKind) || !MINUTES.includes(minutes as number)) throw new AppError('bad_request');
}
export const joinQueue = (uid: number, game: GameKind, minutes: number) => serial(async () => {
  checkParams(game, minutes);
  checkFree(uid);
  leaveQueue(uid);
  const first = queue.find((q) => q.game === game && q.minutes === minutes);
  if (!first) { queue.push({ uid, game, minutes }); queueChanged(); return; }
  leaveQueue(first.uid);
  const [white, black] = Math.random() < 0.5 ? [uid, first.uid] : [first.uid, uid];
  await createGames({ game, kind: 'casual', minutes }, [{ white, black }]);
});
