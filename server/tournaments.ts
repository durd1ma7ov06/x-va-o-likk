// Olimpiya tizimi: har bosqichda hamma juftlanadi, yutqazgan chiqadi. Holatni o'zgartiradigan har bir ish: navbat (serial) + tranzaksiya (tx).
import { AppError, all, one, run, insert, serial, tx, type GameRow, type Match, type Tournament } from './db.ts';
import { checkParams, createGames, setTournamentHandler, stopMatchGames } from './games.ts';
import { esc, fmtDate, roundName, tr, type Lang } from './texts.ts';
import { hub } from './hub.ts';
import { lateFor } from './deadline.ts';
import { grow, keep, partners, shuffle } from './seating.ts';

export const getT = async (id: number): Promise<Tournament> => {
  const t = Number.isSafeInteger(id) && id > 0 && id < 2 ** 31 ? await one<Tournament>('SELECT * FROM tournaments WHERE id = ?', id) : null;
  if (!t) throw new AppError('not_found');
  return t;
};
export const matchesOf = (tid: number) => all<Match>('SELECT * FROM matches WHERE tournament_id = ? ORDER BY round, slot', tid);
const uids = async (tid: number) => (await all<{ user_id: number }>('SELECT user_id FROM participants WHERE tournament_id = ? ORDER BY joined_at, user_id', tid)).map((p) => p.user_id);
const countOf = async (tid: number) => (await one<{ n: number }>('SELECT count(*) n FROM participants WHERE tournament_id = ?', tid))!.n;
const namesOf = async (ids: (number | null)[]) => {
  const m = new Map((await all<{ id: number; name: string | null }>('SELECT id, name FROM users WHERE id = ANY(?::int[])', ids.filter((x) => x !== null))).map((u) => [u.id, u.name ?? '?']));
  return (id: number) => esc(m.get(id) ?? '?');
};
const changed = (tid: number) => hub.emit('tours', 'tour:changed', { id: tid });
const page = (tid: number) => `/?tour=${tid}`;
export const describe = (l: Lang, t: Tournament) => `${tr(l)[t.game]}, ${t.minutes} ${tr(l).min}`;
/** Musobaqani o'zgartiradigan ish. */
const act = <T>(f: () => Promise<T>) => serial(() => tx(f));

/** Setka talabalarga boshlanishidan shuncha oldin ochiladi; ungacha faqat adminlar ko'radi. */
export const OPEN_MS = 30 * 60_000;
/**
 * Dastlabki setkani ro'yxatga moslaydi. final: musobaqa boshlanyapti, qolganlarning hammasi o'tiradi.
 * E'lon qilingan bo'lsa, raqibi o'zgargan odamga xabar boradi.
 */
async function seat(tid: number, final = false): Promise<number[]> {
  const t = await getT(tid);
  const rows = await all<{ id: number; slot: number | null; confirmed: number; told: number | null }>(`SELECT p.user_id id, p.slot, p.confirmed, p.told FROM participants p JOIN users u ON u.id = p.user_id
    WHERE p.tournament_id = ? AND p.status = 'in' AND u.blocked = 0 ORDER BY p.joined_at, p.user_id`, tid);
  const people = rows.filter((r) => final || !t.published || !t.checkin || r.confirmed).map((r) => r.id);
  const old: (number | null)[] = Array(Math.max(-1, ...rows.map((r) => r.slot ?? -1)) + 1).fill(null);
  for (const r of rows) if (r.slot !== null) old[r.slot] = r.id;
  const next = final || t.published ? keep(old, people) : grow(old, people);
  await run('UPDATE participants SET slot = NULL WHERE tournament_id = ? AND slot IS NOT NULL AND user_id <> ALL(?::int[])', tid, next);
  const was = new Map(rows.map((r) => [r.id, r])), moved = next.map((id, i) => ({ id, i })).filter((x) => was.get(x.id)!.slot !== x.i);
  if (moved.length) await run('UPDATE participants p SET slot = x.i FROM unnest(?::int[], ?::int[]) AS x (id, i) WHERE p.tournament_id = ? AND p.user_id = x.id', moved.map((x) => x.id), moved.map((x) => x.i), tid);
  if (t.published && !final) {
    const news = [...partners(next)].filter(([id, opp]) => was.get(id)!.told !== (opp ?? 0)), name = await namesOf(news.map((x) => x[1]));
    for (const [id, opp] of news) {
      const first = was.get(id)!.told === null, o = opp && name(opp);
      hub.notify(id, (l) => ({ text: (first ? tr(l).setkaOpen(esc(t.title), fmtDate(t.starts_at)) : tr(l).oppChanged(esc(t.title))) + '\n' + (o ? tr(l).yourOpp(o) : tr(l).noOpp), button: { label: tr(l).seeSetka, path: page(tid) } }));
    }
    if (news.length) await run('UPDATE participants p SET told = x.o FROM unnest(?::int[], ?::int[]) AS x (id, o) WHERE p.tournament_id = ? AND p.user_id = x.id', news.map((x) => x[0]), news.map((x) => x[1] ?? 0), tid);
  }
  return next;
}
/** Setkani talabalarga ochadi. Kamida ikki kishi tasdiqlagan bo'lmasa, hali ochilmaydi. */
export const publish = (tid: number) => act(async () => {
  const t = await getT(tid);
  if (t.status !== 'open' || t.published) return false;
  const p = await all<{ id: number; confirmed: number }>("SELECT user_id id, confirmed FROM participants WHERE tournament_id = ? AND status = 'in'", tid);
  const out = t.checkin ? p.filter((x) => !x.confirmed) : [];
  if (p.length - out.length < 2) return false;
  await run('UPDATE tournaments SET published = 1 WHERE id = ?', tid);
  await seat(tid);
  for (const u of out) hub.notify(u.id, (l) => ({ text: tr(l).lastCall(esc(t.title), fmtDate(t.starts_at)), actions: [{ label: tr(l).willPlay, data: `cf:yes:${tid}` }] }));
  hub.notifyAdmins(`📋 <b>${esc(t.title)}</b> setkasi talabalarga ochildi.\nSetkada: ${p.length - out.length} kishi${out.length ? `\nTasdiqlamagani uchun tushmadi: ${out.length}` : ''}`);
  changed(tid);
  return true;
});

/** Shu son "cheklanmagan" degani. */
export const NO_LIMIT = 2048;
export interface NewTournament { title: string; minutes: number; startsAt: number; maxPlayers: number; joinMinutes: number; autoStart?: boolean }
export const createTournament = (o: NewTournament, announce = true) => act(async () => {
  checkParams('classic', o.minutes);
  const title = String(o.title ?? '').trim();
  if (title.length < 3 || title.length > 80) throw new AppError('bad_title');
  if (!Number.isFinite(o.startsAt) || o.startsAt < Date.now()) throw new AppError('bad_date');
  if (!Number.isInteger(o.maxPlayers) || o.maxPlayers < 2 || o.maxPlayers > NO_LIMIT) throw new AppError('bad_max');
  if (!Number.isInteger(o.joinMinutes) || o.joinMinutes < 1 || o.joinMinutes > 60) throw new AppError('bad_join');
  const id = await insert('INSERT INTO tournaments (title, game, minutes, starts_at, max_players, join_minutes, auto_start, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    title, 'classic', o.minutes, o.startsAt, o.maxPlayers, o.joinMinutes, o.autoStart ? 1 : 0, Date.now());
  const t = await getT(id);
  // Ro'yxatdan o'tgan hamma talaba darrov ro'yxatga tushadi.
  await run(`INSERT INTO participants (tournament_id, user_id, joined_at)
    SELECT ?::int, id, ?::bigint FROM users WHERE registered_at IS NOT NULL AND blocked = 0 ORDER BY registered_at, id LIMIT ?`, id, Date.now(), t.max_players);
  await seat(id);
  if (announce) {
    const inside = new Set(await uids(id));
    for (const u of await all<{ id: number }>('SELECT id FROM users WHERE registered_at IS NOT NULL AND blocked = 0 AND tg_id IS NOT NULL ORDER BY id')) {
      hub.notify(u.id, (l) => ({ text: tr(l).newTour(esc(title), describe(l, t), fmtDate(t.starts_at)) + (inside.has(u.id) ? `\n\n${tr(l).enrolled}` : ''), button: { label: tr(l).joinT, path: page(id) } }));
    }
  }
  changed(id);
  return t;
});

export const joinTournament = (tid: number, uid: number, late = false) => act(async () => {
  const t = await getT(tid);
  if (t.status !== 'open') throw new AppError('tour_closed');
  if (await one('SELECT 1 FROM participants WHERE tournament_id = ? AND user_id = ?', tid, uid)) return;
  if (!late && lateFor(t)) throw new AppError('reg_closed');
  const n = await countOf(tid);
  if (n >= t.max_players) throw new AppError('tour_full');
  // Tasdiq so'ralayotgan paytda o'zi yozilgan odamdan yana so'ralmaydi.
  await run('INSERT INTO participants (tournament_id, user_id, joined_at, confirmed) VALUES (?, ?, ?, ?)', tid, uid, Date.now(), t.checkin ? 1 : 0);
  await seat(tid);
  const u = (await one<{ name: string; faculty: string; grp: string }>('SELECT name, faculty, grp FROM users WHERE id = ?', uid))!;
  hub.notifyAdmins(`✍️ <b>${esc(t.title)}</b> musobaqasiga yozildi:\n<b>${esc(u.name)}</b>, ${esc(u.faculty)}, ${esc(u.grp)}\nJami: ${n + 1}${t.max_players < NO_LIMIT ? ` / ${t.max_players}` : ''}`);
  changed(tid);
});
/** Ochiq musobaqalarga yozadi (joy bo'lsa). */
export const enroll = (uid: number) => act(async () => {
  const late = (await all<Tournament>("SELECT * FROM tournaments WHERE status = 'open'")).filter(lateFor).map((t) => t.id);
  const added = await all<{ id: number }>(`INSERT INTO participants (tournament_id, user_id, joined_at, confirmed)
    SELECT t.id, ?::int, ?::bigint, least(t.checkin, 1) FROM tournaments t WHERE t.status = 'open'
      AND t.id <> ALL(?::int[]) AND (SELECT count(*) FROM participants p WHERE p.tournament_id = t.id) < t.max_players
    ON CONFLICT DO NOTHING RETURNING tournament_id id`, uid, Date.now(), late);
  for (const t of added) { await seat(t.id); changed(t.id); }
});
/** Ro'yxatdan o'tgan barcha talabalarni qo'shadi. */
export const addAll = (tid: number) => act(async () => {
  const t = await getT(tid);
  if (t.status !== 'open') throw new AppError('tour_closed');
  const added = await all<{ id: number }>(`INSERT INTO participants (tournament_id, user_id, joined_at)
    SELECT ?::int, id, ?::bigint FROM users WHERE registered_at IS NOT NULL AND blocked = 0 ON CONFLICT DO NOTHING RETURNING user_id id`, tid, Date.now());
  if (await countOf(tid) > t.max_players) throw new AppError('tour_full');
  await seat(tid);
  if (t.checkin) askConfirm(t, added.map((x) => x.id));
  changed(tid);
  return added.length;
});
export const leaveTournament = (tid: number, uid: number) => act(async () => {
  if ((await getT(tid)).status !== 'open') throw new AppError('tour_closed');
  await run('DELETE FROM participants WHERE tournament_id = ? AND user_id = ?', tid, uid);
  await seat(tid);
  changed(tid);
});

const askConfirm = (t: Tournament, ids: number[]) => {
  for (const u of ids) hub.notify(u, (l) => ({ text: tr(l).confirmAsk(esc(t.title), describe(l, t), fmtDate(t.starts_at)), actions: [{ label: tr(l).willPlay, data: `cf:yes:${t.id}` }, { label: tr(l).wontPlay, data: `cf:no:${t.id}` }] }));
};
/** Tasdiqlamaganlardan "Qatnashasizmi?" deb so'raydi. Nechta odamga yuborilganini qaytaradi. */
export const openCheckin = (tid: number, stage = 1, now = Date.now()) => act(async () => {
  const t = await getT(tid);
  if (t.status !== 'open') throw new AppError('tour_closed');
  await run('UPDATE tournaments SET checkin = greatest(checkin, ?), checkin_at = coalesce(checkin_at, ?) WHERE id = ?', stage, now, tid);
  const ids = (await all<{ id: number }>('SELECT user_id id FROM participants WHERE tournament_id = ? AND confirmed = 0 ORDER BY user_id', tid)).map((x) => x.id);
  askConfirm(t, ids);
  changed(tid);
  return ids.length;
});
/** Boshlanish vaqtini o'zgartiradi: hammaga xabar boradi, tasdiq yangi vaqtga qarab qaytadan so'raladi. */
export const reschedule = (tid: number, at: number) => act(async () => {
  const t = await getT(tid);
  if (t.status !== 'open') throw new AppError('tour_closed');
  if (!Number.isFinite(at) || at < Date.now()) throw new AppError('bad_date');
  if (at === t.starts_at) return;
  await run('UPDATE tournaments SET starts_at = ?, checkin = 0, checkin_at = NULL, reminded = 0, published = 0 WHERE id = ?', at, tid);
  await run('UPDATE participants SET confirmed = 0, told = NULL WHERE tournament_id = ?', tid);
  await seat(tid);
  for (const u of await uids(tid)) hub.notify(u, (l) => ({ text: tr(l).moved(esc(t.title), fmtDate(at)) }));
  changed(tid);
});
export const confirmPlay = (tid: number, uid: number) => act(async () => {
  if ((await getT(tid)).status !== 'open') throw new AppError('tour_closed');
  // Avval voz kechib, keyin fikridan qaytgan bo'lsa, qayta yoziladi.
  if (!await run('UPDATE participants SET confirmed = 1 WHERE tournament_id = ? AND user_id = ?', tid, uid)) await joinTournament(tid, uid, true);
  await run('UPDATE participants SET confirmed = 1 WHERE tournament_id = ? AND user_id = ?', tid, uid);
  await seat(tid);
  changed(tid);
});

/** everyone: tasdiqlamaganlar ham qur'aga tushsin. */
export const startTournament = (tid: number, everyone = false) => act(async () => {
  const t = await getT(tid);
  if (t.status !== 'open') throw new AppError('tour_closed');
  await run("UPDATE participants SET status = 'out', out_round = 0 WHERE tournament_id = ? AND user_id IN (SELECT id FROM users WHERE blocked = 1)", tid);
  if (t.checkin && !everyone) {
    for (const u of await all<{ id: number }>("UPDATE participants SET status = 'out', out_round = 0 WHERE tournament_id = ? AND status = 'in' AND confirmed = 0 RETURNING user_id id", tid)) hub.notify(u.id, (l) => ({ text: tr(l).skipped(esc(t.title)) }));
  }
  // Admin (va oxirgi 30 daqiqada talabalar) ko'rgan juftliklar o'zgarmaydi.
  const players = await seat(tid, true);
  if (players.length < 2) throw new AppError(t.checkin && !everyone ? 'few_confirmed' : 'few_players');
  await run("UPDATE tournaments SET status = 'running' WHERE id = ?", tid);
  await makeRound(t, 1, players);
  hub.notifyAdmins(`▶️ <b>${esc(t.title)}</b> boshlandi. Ishtirokchilar: ${players.length}`);
  changed(tid);
});

/**
 * Qur'a: hamma tasodifiy juftlanadi. Son toq bo'lsa, bir kishi o'ynamay o'tadi;
 * u avval o'ynamay o'tmaganlar orasidan tanlanadi.
 */
async function drawRound(t: Tournament, round: number, players: number[]) {
  const p = shuffle(players);
  if (p.length % 2) {
    const byes = (await all<{ winner_id: number }>("SELECT winner_id FROM matches WHERE tournament_id = ? AND note = 'bye'", t.id)).map((m) => m.winner_id);
    const had = (u: number) => byes.filter((b) => b === u).length;
    const least = Math.min(...p.map(had));
    p.push(p.splice(p.findIndex((u) => had(u) === least), 1)[0]);
  }
  await makeRound(t, round, p);
}
/** Tartib bo'yicha juftlaydi: 1-2, 3-4... Toq bo'lsa, oxirgisi raqibsiz o'tadi. */
async function makeRound(t: Tournament, round: number, p: number[]) {
  const count = Math.ceil(p.length / 2);
  const pairs = Array.from({ length: Math.floor(p.length / 2) }, (_, s) => [p[s * 2], p[s * 2 + 1]] as const);
  if (p.length % 2) {
    const lucky = p.at(-1)!;
    await run("INSERT INTO matches (tournament_id, round, slot, p1, status, winner_id, note) VALUES (?, ?, ?, ?, 'done', ?, 'bye')", t.id, round, count - 1, lucky, lucky);
    hub.notify(lucky, (l) => ({ text: tr(l).bye(esc(t.title)) }));
  }
  const made = await all<{ id: number; p1: number; p2: number }>(`INSERT INTO matches (tournament_id, round, slot, p1, p2, status)
    SELECT ?::int, ?::int, x.i - 1, x.a, x.b, 'live' FROM unnest(?::int[], ?::int[]) WITH ORDINALITY AS x (a, b, i) RETURNING id, p1, p2`, t.id, round, pairs.map((x) => x[0]), pairs.map((x) => x[1]));
  await startMatches(t, made, (l) => roundName(l, round, count));
}
async function startMatches(t: Tournament, list: { id: number; p1: number; p2: number }[], stage: (l: Lang) => string) {
  await createGames({ game: t.game, kind: 'tournament', minutes: t.minutes, waitMs: t.join_minutes * 60_000 },
    list.map((m) => { const swap = Math.random() < 0.5; return { white: swap ? m.p2 : m.p1, black: swap ? m.p1 : m.p2, matchId: m.id }; }));
  const name = await namesOf(list.flatMap((m) => [m.p1, m.p2]));
  for (const m of list) for (const [me, opp] of [[m.p1, m.p2], [m.p2, m.p1]]) {
    hub.notify(me, (l) => ({ text: tr(l).matchReady(esc(t.title), stage(l), name(opp), t.join_minutes), button: { label: tr(l).open, path: page(t.id) } }));
  }
}
const loserOf = (m: Match) => (m.p1 && m.p2 && m.winner_id ? (m.winner_id === m.p1 ? m.p2 : m.p1) : null);

/** Bosqichdagi hamma o'yin tugagan bo'lsa, keyingisiga qur'a tashlaydi yoki musobaqani yopadi. */
const advance = (tid: number) => act(async () => {
  const t = await getT(tid);
  if (t.status !== 'running') return;
  const ms = await matchesOf(tid);
  const round = Math.max(...ms.map((m) => m.round));
  const cur = ms.filter((m) => m.round === round);
  if (cur.every((m) => m.status === 'done')) {
    const main = cur.filter((m) => !m.third);
    const win = main.map((m) => m.winner_id).filter((x) => x !== null);
    if (win.length > 1) {
      await drawRound(t, round + 1, win);
      // Yarim finalda yutqazganlar ikkita bo'lsa, 3-o'rin uchun o'ynaydi.
      const lost = main.map(loserOf).filter((x) => x !== null);
      if (win.length === 2 && lost.length === 2) {
        const id = await insert("INSERT INTO matches (tournament_id, round, slot, p1, p2, status, third) VALUES (?, ?, 1, ?, ?, 'live', 1)", tid, round + 1, lost[0], lost[1]);
        await startMatches(t, [{ id, p1: lost[0], p2: lost[1] }], (l) => tr(l).thirdMatch);
      }
      hub.notifyAdmins(`➡️ <b>${esc(t.title)}</b>: ${roundName('uz', round + 1, Math.ceil(win.length / 2))} boshlandi. Qoldi: ${win.length} kishi`);
    } else await finishTournament(t, ms, win[0] ?? null);
  }
  changed(tid);
});
/** 1, 2, 3-o'rin egalari (bo'lmasa null). */
function podium(ms: Match[], w: number | null): (number | null)[] {
  const main = ms.filter((m) => !m.third);
  const last = Math.max(...main.map((m) => m.round));
  const final = main.filter((m) => m.round === last && (!w || m.winner_id === w))[0];
  const second = w && final ? loserOf(final) : null;
  const third = ms.find((m) => m.third);
  if (third) return [w, second, third.winner_id];
  const lost = main.filter((m) => m.round === last - 1).map(loserOf).filter((x) => x !== null);
  return [w, second, lost.length === 1 ? lost[0] : null];
}
const MEDALS = ['🥇', '🥈', '🥉'];
async function finishTournament(t: Tournament, ms: Match[], w: number | null) {
  const top = podium(ms, w), name = await namesOf(top);
  for (const [i, u] of top.entries()) if (u) await run('UPDATE participants SET place = ? WHERE tournament_id = ? AND user_id = ?', i + 1, t.id, u);
  await run("UPDATE tournaments SET status = 'finished', winner_id = ?, ended_at = ? WHERE id = ?", w, Date.now(), t.id);
  if (w) await run("UPDATE participants SET status = 'winner' WHERE tournament_id = ? AND user_id = ?", t.id, w);
  const list = top.map((u, i) => (u ? `${MEDALS[i]} ${i + 1}. <b>${name(u)}</b>` : '')).filter(Boolean).join('\n') || '—';
  for (const u of await uids(t.id)) {
    const place = top.indexOf(u) + 1;
    hub.notify(u, (l) => ({ text: `${place ? tr(l).place(esc(t.title), place) : tr(l).finished(esc(t.title))}\n\n${list}`, art: 'winners' }));
  }
  hub.notifyAdmins(`🏁 <b>${esc(t.title)}</b> (${tr('uz')[t.game]}) tugadi.\n\n${list}`);
}

async function closeMatch(m: Match, winner: number | null, note: string | null) {
  const t = await getT(m.tournament_id);
  const count = (await one<{ n: number }>('SELECT count(*) n FROM matches WHERE third = 0 AND tournament_id = ? AND round = ?', t.id, m.round))!.n;
  await run("UPDATE matches SET winner_id = ?, status = 'done', note = ? WHERE id = ?", winner, note, m.id);
  if (!m.third) for (const p of [m.p1, m.p2]) if (p) {
    await run('UPDATE participants SET status = ?, out_round = ? WHERE tournament_id = ? AND user_id = ?', p === winner ? 'in' : 'out', p === winner ? null : m.round, t.id, p);
    // Final va 3-o'rin natijasi musobaqa yakunida umumiy ro'yxat bilan boradi.
    if (count > 1) hub.notify(p, (l) => ({ text: p === winner ? tr(l).advanced(esc(t.title)) : count === 2 && winner ? tr(l).semiLost(esc(t.title)) : tr(l).out(esc(t.title)) }));
  }
  const loser = [m.p1, m.p2].find((p) => p && p !== winner), last = m.third || count === 1, name = await namesOf([m.p1, m.p2]);
  hub.notifyAdmins(`<b>${esc(t.title)}</b>, ${m.third ? tr('uz').thirdMatch : roundName('uz', m.round, count)}\n` + (winner
    ? `✅ ${last ? 'Yutdi' : "O'tdi"}: <b>${name(winner)}</b>\n❌ ${last ? 'Yutqazdi' : 'Chiqdi'}: ${loser ? name(loser) : '—'}` : '❌ Ikkala o\'yinchi ham kelmadi'));
  await advance(t.id);
}

/** O'yin tugaganda (o'sha tranzaksiya ichida) chaqiriladi. */
async function gameDone(g: GameRow) {
  const m = (await one<Match>('SELECT * FROM matches WHERE id = ?', g.match_id!))!;
  if (m.status !== 'live') return;
  if (g.winner || g.reason === 'noshow') {
    return closeMatch(m, g.winner === 'w' ? g.white_id : g.winner === 'b' ? g.black_id : null, g.reason === 'noshow' ? 'noshow' : null);
  }
  // Durang: X va O almashib qayta o'yin, uchinchisi hal qiluvchi.
  const n = (await one<{ n: number }>("SELECT count(*) n FROM games WHERE match_id = ? AND reason <> 'admin'", m.id))!.n;
  const t = await getT(m.tournament_id), arm = n >= 2;
  const minutes = [15, 10, 5, 3, 1].find((x) => x <= g.minutes / 2) ?? 1;
  await createGames({ game: g.game, kind: 'tournament', minutes, armageddon: arm, waitMs: t.join_minutes * 60_000 }, [{ white: g.black_id, black: g.white_id, matchId: m.id }]);
  const name = await namesOf([m.p1, m.p2]);
  for (const [me, opp] of [[m.p1!, m.p2!], [m.p2!, m.p1!]]) {
    hub.notify(me, (l) => ({ text: tr(l).replay(name(opp), arm), button: { label: tr(l).open, path: page(t.id) } }));
  }
  changed(t.id);
}
setTournamentHandler(gameDone);

export const adminSetWinner = (matchId: number, winner: number) => act(async () => {
  const m = Number.isSafeInteger(matchId) ? await one<Match>('SELECT * FROM matches WHERE id = ?', matchId) : null;
  if (!m) throw new AppError('not_found');
  if ((await getT(m.tournament_id)).status !== 'running') throw new AppError('tour_closed');
  if (winner !== m.p1 && winner !== m.p2) throw new AppError('bad_request');
  if (m.status === 'done' && (m.note === 'bye' || await one('SELECT 1 FROM matches WHERE tournament_id = ? AND round > ?', m.tournament_id, m.round))) throw new AppError('next_started');
  await stopMatchGames([m.id]);
  await closeMatch(m, winner, 'admin');
});
export const cancelTournament = (tid: number) => act(async () => {
  const t = await getT(tid);
  if (t.status !== 'open' && t.status !== 'running') throw new AppError('tour_closed');
  await run("UPDATE tournaments SET status = 'cancelled', ended_at = ? WHERE id = ?", Date.now(), tid);
  await stopMatchGames((await matchesOf(tid)).filter((m) => m.status === 'live').map((m) => m.id));
  for (const u of await uids(tid)) hub.notify(u, (l) => ({ text: tr(l).cancelled(esc(t.title)) }));
  changed(tid);
});

/** Boshlanishiga shuncha qolganda qatnashish tasdig'i so'raladi, 1 soat qolganda javob bermaganlarga qaytariladi. */
const CHECKIN_MS = 3 * 3600_000;
/** Har 5 soniyada: tasdiq so'rash, eslatma, belgilangan vaqtda boshlash. */
export async function tick(now = Date.now()) {
  for (const t of await all<Tournament>("SELECT * FROM tournaments WHERE status = 'open' AND starts_at <= ?", now + CHECKIN_MS)) {
    const mins = Math.ceil((t.starts_at - now) / 60_000);
    // Bittasidagi xato boshqa musobaqalarga xalaqit bermasin.
    try {
      if (mins <= 0 && !t.auto_start) {
        if (t.reminded < 2 && await run('UPDATE tournaments SET reminded = 2 WHERE id = ? AND reminded < 2', t.id)) {
          hub.notifyAdmins(`⏰ <b>${esc(t.title)}</b> vaqti keldi. Ishtirokchilar: ${await countOf(t.id)}. Boshlash uchun tugmani bosing.`, { label: '▶️ Boshlash', data: `a:q:start:${t.id}` });
        }
      } else if (mins <= 0) {
        try { await startTournament(t.id); } catch (e) {
          if (e instanceof AppError && e.code === 'few_confirmed') {
            // Odam bor, faqat tasdiqlamagan: bekor qilmaymiz, qarorni admin qiladi.
            await run('UPDATE tournaments SET auto_start = 0, reminded = 2 WHERE id = ?', t.id);
            hub.notifyAdmins(`⏰ <b>${esc(t.title)}</b> vaqti keldi, lekin qatnashishini 2 kishi ham tasdiqlamadi. Ishtirokchilar: ${await countOf(t.id)}.`, { label: 'Musobaqani ochish', data: `a:t:${t.id}` });
            continue;
          }
          if (!(e instanceof AppError) || e.code !== 'few_players') throw e;
          await cancelTournament(t.id);
          hub.notifyAdmins(`❌ <b>${esc(t.title)}</b> bekor bo'ldi: ishtirokchilar 2 tadan kam.`);
        }
      }
      if (mins <= 0) continue;
      const stage = mins <= 60 ? 2 : 1;
      if (t.checkin < stage) await openCheckin(t.id, stage, now);
      // Kech ochilgan musobaqada ham javob berishga kamida 15 daqiqa qoladi.
      if (!t.published && mins <= OPEN_MS / 60_000 && (now - (t.checkin_at ?? now) >= 15 * 60_000 || mins <= 5)) await publish(t.id);
      if (mins <= 10 && !t.reminded && await run('UPDATE tournaments SET reminded = 1 WHERE id = ? AND reminded = 0', t.id)) {
        for (const u of (await all<{ id: number }>('SELECT user_id id FROM participants WHERE tournament_id = ? AND confirmed = 1', t.id)).map((x) => x.id)) hub.notify(u, (l) => ({ text: tr(l).remind(esc(t.title), mins), button: { label: tr(l).open, path: page(t.id) } }));
      }
    } catch (e) { if (!(e instanceof AppError)) console.error(`Musobaqa ${t.id}:`, e); }
  }
}

export const listTournaments = (uid = 0) => all<Tournament & { players: number; joined: boolean; confirmed: boolean; yes: number; my: string | null; place: number | null; still: number; round: number | null; winner: string | null }>(`
  SELECT t.*, u.name winner, count(p.user_id) players, coalesce(bool_or(p.user_id = ?), false) joined,
    coalesce(bool_or(p.user_id = ? AND p.confirmed = 1), false) confirmed, count(*) FILTER (WHERE p.confirmed = 1) yes,
    max(p.status) FILTER (WHERE p.user_id = ?) my, max(p.place) FILTER (WHERE p.user_id = ?) place, count(*) FILTER (WHERE p.status = 'in') still, (SELECT max(m.round) FROM matches m WHERE m.tournament_id = t.id) round
  FROM tournaments t LEFT JOIN users u ON u.id = t.winner_id LEFT JOIN participants p ON p.tournament_id = t.id
  GROUP BY t.id, u.name
  ORDER BY CASE t.status WHEN 'running' THEN 0 WHEN 'open' THEN 1 ELSE 2 END, CASE WHEN t.status = 'open' THEN t.starts_at ELSE -t.starts_at END LIMIT 60`, uid, uid, uid, uid);

/** admin: dastlabki setkani e'lon qilinmasdan ham ko'radi. */
export async function tournamentView(tid: number, uid = 0, admin = false) {
  const t = await getT(tid);
  const [players, matches] = await Promise.all([
    all<{ id: number; name: string; faculty: string; grp: string; course: number; status: string; out_round: number | null; place: number | null; confirmed: number }>(`
      SELECT u.id, u.name, u.faculty, u.grp, u.course, p.status, p.out_round, p.place, p.confirmed FROM participants p JOIN users u ON u.id = p.user_id
      WHERE p.tournament_id = ? ORDER BY coalesce(p.place, 9), CASE p.status WHEN 'winner' THEN 0 WHEN 'in' THEN 1 ELSE 2 END, p.out_round DESC NULLS LAST, p.joined_at, u.id`, tid),
    all<Match & { game: number | null }>('SELECT m.*, (SELECT max(g.id) FROM games g WHERE g.match_id = m.id) game FROM matches m WHERE m.tournament_id = ? ORDER BY m.round, m.slot', tid),
  ]);
  const busy = t.status !== 'open' ? 0 : (await one<{ n: number }>(`SELECT count(*) n FROM participants p WHERE p.tournament_id = ? AND EXISTS
    (SELECT 1 FROM participants o JOIN tournaments x ON x.id = o.tournament_id WHERE o.user_id = p.user_id AND o.status = 'in' AND x.status = 'running')`, tid))!.n;
  const see = t.status === 'open' && (admin || !!t.published);
  const seats = see ? (await all<{ id: number }>('SELECT user_id id FROM participants WHERE tournament_id = ? AND slot IS NOT NULL ORDER BY slot', tid)).map((x) => x.id) : [];
  const nm = new Map(players.map((p) => [p.id, p.name]));
  const ref = (id: number | null) => (id ? { id, name: nm.get(id) ?? '?' } : null);
  return {
    ...t, busy, players, joined: players.some((p) => p.id === uid), confirmed: players.some((p) => p.id === uid && p.confirmed), yes: players.filter((p) => p.confirmed).length,
    canJoin: t.status === 'open' && !lateFor(t), winner: t.winner_id ? nm.get(t.winner_id) ?? '?' : null,
    opensAt: t.starts_at - OPEN_MS,
    matches: see ? Array.from({ length: Math.ceil(seats.length / 2) }, (_, i) => ({ id: -i - 1, round: 1, slot: i, p1: ref(seats[i * 2]), p2: ref(seats[i * 2 + 1] ?? null), winner: null, status: 'pending' as Match['status'], note: seats[i * 2 + 1] ? null : 'bye', third: false, game: null as number | null }))
      : matches.map((m) => ({ id: m.id, round: m.round, slot: m.slot, p1: ref(m.p1), p2: ref(m.p2), winner: m.winner_id, status: m.status, note: m.note, third: !!m.third, game: m.game })),
  };
}
export type TournamentView = Awaited<ReturnType<typeof tournamentView>>;
