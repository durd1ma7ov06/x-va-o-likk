import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
process.env.DATA_DIR = ':memory:'; process.env.DATABASE_URL = '';
const { run, insert, one, all, serial } = await import('../server/db.ts');
const G = await import('../server/games.ts');
const T = await import('../server/tournaments.ts');
const { checkInitData, issue, consume, verify } = await import('../server/auth.ts');

const mk = async (n: number) => { const r: number[] = []; for (let i = 0; i < n; i++) r.push(await insert('INSERT INTO users (name, registered_at, created_at) VALUES (?, 1, 1)', `O'yinchi ${i + 1}`)); return r; };
/** Vaqt surilganda ishga tushgan ishlar tugashini kutadi. */
const settle = () => serial(async () => {});
const tour = async (players: number[], max = 64) => {
  const t = await T.createTournament({ title: 'Sinov', minutes: 5, startsAt: Date.now() + 1e6, maxPlayers: max, joinMinutes: 5 });
  // Ro'yxatdagi hamma o'zi yoziladi; sinovga faqat keraklilari qoldiriladi.
  await run('DELETE FROM participants WHERE tournament_id = ? AND user_id <> ALL(?::int[])', t.id, players);
  for (const p of players) await T.joinTournament(t.id, p);
  return t.id;
};
const open = () => all<any>("SELECT * FROM games WHERE status <> 'finished' AND match_id IS NOT NULL ORDER BY id");
const enter = async (g: any) => { await G.joinGame(g.id, g.white_id); await G.joinGame(g.id, g.black_id); };
const drawIt = async (g: any) => { await enter(g); await G.draw(g.id, g.white_id, 'offer'); await G.draw(g.id, g.black_id, 'accept'); };

test("setka: har xil ishtirokchilar sonida bitta g'olib qoladi", async () => {
  for (const n of [2, 3, 5, 8, 13, 33]) {
    const id = await tour(await mk(n));
    await T.startTournament(id);
    let played = 0;
    for (let g; (g = (await open())[0]); played++) { await enter(g); await G.resign(g.id, g.black_id); }
    const v = await T.tournamentView(id);
    assert.equal(v.status, 'finished');
    assert.equal(played, n - 1 + v.matches.filter((m) => m.third).length);
    assert.deepEqual(v.players.filter((p) => p.place).map((p) => p.place), n > 2 ? [1, 2, 3] : [1, 2]);
    assert.equal(v.players.filter((p) => p.status === 'winner').length, 1);
    assert.equal(v.players.filter((p) => p.status === 'out').length, n - 1);
    assert.ok(!v.matches.some((m) => m.round === 1 && !m.p1 && !m.p2));
  }
});
test("durang: rang almashadi, vaqt qisqaradi, uchinchisida belgilar o'chadi va durang bo'lmaydi", async () => {
  const id = await tour(await mk(2));
  await T.startTournament(id);
  const a = (await open())[0]; await drawIt(a);
  const b = (await open())[0];
  assert.equal(b.white_id, a.black_id); assert.equal(b.minutes, 1); assert.equal(b.armageddon, 0);
  await drawIt(b);
  const c = (await open())[0]; assert.equal(c.armageddon, 1); await assert.rejects(drawIt(c), /no_draw/);
  await G.resign(c.id, c.white_id);
  assert.equal((await T.getT(id)).winner_id, c.black_id);
});
test('kelmagan yutqazadi; ikkalasi kelmasa ham musobaqa tugaydi', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() });
  const id = await tour(await mk(2)); await T.startTournament(id);
  const g = (await open())[0]; await G.joinGame(g.id, g.black_id);
  t.mock.timers.tick(5 * 60_000 + 100); await settle();
  assert.equal((await T.getT(id)).winner_id, g.black_id);
  const id2 = await tour(await mk(3)); await T.startTournament(id2);
  t.mock.timers.tick(5 * 60_000 + 100); await settle();
  const v = await T.tournamentView(id2);
  assert.equal(v.status, 'finished');
  assert.ok(v.winner_id);
});
test("ikkala musobaqa birga ketsa: boshqa taxtada o'ynayotgan odam kelmagan deb yutqazmaydi", async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() });
  const p = await mk(2), one_ = await tour(p), two = await tour(p);
  await T.startTournament(one_); assert.equal((await T.tournamentView(two)).busy, 2); await T.startTournament(two);
  const l = await open(), main = l[0], other = l[1];
  await enter(main); await G.joinGame(other.id, p[0]);
  t.mock.timers.tick(3 * 60_000); await G.playMove(main.id, main.white_id, 'b2');
  t.mock.timers.tick(2 * 60_000 + 100); await settle();
  assert.equal((await one<any>('SELECT status FROM games WHERE id = ?', other.id)).status, 'waiting');
  await G.resign(main.id, p[1]);
  t.mock.timers.tick(2 * 60_000 + 100); await settle();
  assert.equal((await T.getT(two)).winner_id, p[0]);
});
test('vaqt tugasa yutqazadi', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() });
  const [a, b] = await mk(2);
  await G.joinQueue(a, 'classic', 3); await G.joinQueue(b, 'classic', 3);
  const g = await one<any>("SELECT * FROM games WHERE kind = 'casual'"); await enter(g);
  await assert.rejects(async () => G.playMove(g.id, g.black_id, 'a1'), /not_your_turn/);
  await assert.rejects(async () => G.playMove(g.id, g.white_id, 'd4'), /illegal_move/);
  await G.playMove(g.id, g.white_id, 'b2'); await G.playMove(g.id, g.black_id, 'a1');
  t.mock.timers.tick(3 * 60_000 + 100); await settle();
  const r = await one<any>('SELECT * FROM games WHERE id = ?', g.id);
  assert.deepEqual([r.winner, r.reason], ['b', 'time']);
});
test("admin g'olibni belgilaydi va bekor qiladi; cheklovlar", async () => {
  const ps = await mk(4); const id = await tour(ps, 4);
  await assert.rejects(async () => T.joinTournament(id, (await mk(1))[0]), /tour_full/);
  await T.startTournament(id);
  await assert.rejects(async () => T.joinTournament(id, ps[0]), /tour_closed/);
  const m = (await T.matchesOf(id))[0];
  await T.adminSetWinner(m.id, m.p1!); await T.adminSetWinner(m.id, m.p2!);
  assert.equal((await T.matchesOf(id))[0].winner_id, m.p2);
  assert.equal((await T.tournamentView(id)).players.find((p) => p.id === m.p2)!.status, 'in');
  await T.cancelTournament(id);
  assert.equal((await open()).length, 0);
});
test("belgilangan vaqtda o'zi boshlanadi", async () => {
  const id = await tour(await mk(2)), empty = await tour(await mk(1)), manual = await tour(await mk(2));
  await run('UPDATE tournaments SET auto_start = 1 WHERE id IN (?, ?)', id, empty);
  await T.tick(Date.now() + 2e6);
  assert.equal((await T.getT(id)).status, 'running'); assert.equal((await T.getT(empty)).status, 'cancelled');
  assert.equal((await T.getT(manual)).status, 'open'); await T.cancelTournament(manual);
  await T.cancelTournament(id);
});
test('kirish: Telegram imzosi va bir martalik havola', async () => {
  const d = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), user: '{"id":7}' });
  const s = [...d].map(([k, v]) => `${k}=${v}`).sort().join('\n');
  d.set('hash', createHmac('sha256', createHmac('sha256', 'WebAppData').update('T').digest()).update(s).digest('hex'));
  assert.equal(checkInitData(d.toString(), 'T')?.id, 7);
  assert.equal(checkInitData(d.toString().replace('7', '8'), 'T'), null);
  assert.equal(checkInitData(d.toString(), 'X'), null);
  const l = await issue('link', 1, 1000);
  assert.equal(await verify('admin', l), null); assert.equal((await consume('link', l))?.userId, 1); assert.equal(await consume('link', l), null);
});
test("admin oddiy o'yinni to'xtatadi", async () => {
  const [a, b] = await mk(2);
  await G.joinQueue(a, 'classic', 10); assert.equal(G.waiting().length, 1);
  await G.joinQueue(b, 'classic', 10); assert.equal(G.waiting().length, 0);
  const id = G.activeGames(a)[0].id; const g = await one<any>('SELECT * FROM games WHERE id = ?', id); await enter(g);
  await G.playMove(id, g.white_id, 'b2'); await G.playMove(id, g.black_id, 'a1');
  await G.adminStop(id);
  assert.equal((await one<any>('SELECT reason FROM games WHERE id = ?', id)).reason, 'admin');
  await assert.rejects(async () => G.adminStop(id), /not_found/);
});
test('85 talaba: hammasi qo\'shiladi, 7 bosqich, 84 juftlik', async () => {
  await run("UPDATE users SET blocked = 1"); await mk(85);
  const id = await tour([], 128);
  assert.equal(await T.addAll(id), 85); assert.equal(await T.addAll(id), 0);
  await T.startTournament(id);
  const first = (await T.matchesOf(id)).filter((m) => m.round === 1);
  assert.deepEqual([first.filter((m) => m.status === 'live').length, first.filter((m) => m.note === 'bye').length], [42, 1]);
  let n = 0;
  for (let g; (g = (await open())[0]); n++) { await enter(g); await G.resign(g.id, g.black_id); }
  const v = await T.tournamentView(id);
  assert.deepEqual([n, Math.max(...v.matches.map((m) => m.round)), v.status], [84, 7, 'finished']);
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7].map((r) => v.matches.filter((m) => m.round === r).reduce((k, m) => k + (m.p2 ? 2 : 1), 0)), [85, 43, 22, 11, 6, 3, 2]);
  const small = await tour([], 10);
  await assert.rejects(async () => T.addAll(small), /tour_full/);
});
test("1, 2, 3-o'rin to'g'ri odamlarga beriladi", async () => {
  const id = await tour(await mk(4)); await T.startTournament(id);
  const lost: number[] = [];
  for (const g of await open()) { await enter(g); lost.push(g.black_id); await G.resign(g.id, g.black_id); }
  const third = (await T.matchesOf(id)).find((m) => m.third)!;
  assert.deepEqual([third.p1, third.p2].sort(), lost.sort());
  const rank: number[] = [];
  // 3-o'rin o'yini avval tugasa ham musobaqa finalni kutadi.
  for (const g of (await open()).sort((a, b) => Number(b.match_id === third.id) - Number(a.match_id === third.id))) {
    await enter(g); await G.resign(g.id, g.white_id);
    if (g.match_id === third.id) { rank[2] = g.black_id; assert.equal((await T.getT(id)).status, 'running'); } else { rank[0] = g.black_id; rank[1] = g.white_id; }
  }
  assert.equal((await T.getT(id)).status, 'finished');
  assert.deepEqual((await T.tournamentView(id)).players.filter((p) => p.place).map((p) => p.id), rank);
});
test("3x3 hal qiluvchi o'yin: durang so'rab bo'lmaydi, belgilar o'chib boradi", async () => {
  const id = await tour(await mk(2)); await T.startTournament(id);
  // Birinchi o'yin haqiqiy durang: doska to'ladi.
  const a = (await open())[0]; await enter(a);
  for (const [i, m] of ['a1', 'b1', 'c1', 'b2', 'a2', 'c2', 'b3', 'a3', 'c3'].entries()) await G.playMove(a.id, i % 2 ? a.black_id : a.white_id, m);
  assert.equal((await one<any>('SELECT reason FROM games WHERE id = ?', a.id)).reason, 'full');
  await drawIt((await open())[0]);
  const c = (await open())[0]; assert.equal(c.armageddon, 1); await enter(c);
  await assert.rejects(async () => G.draw(c.id, c.white_id, 'offer'), /no_draw/);
  const go = async (list: string[], from = 0) => { for (const [i, m] of list.entries()) await G.playMove(c.id, (i + from) % 2 ? c.black_id : c.white_id, m); };
  await go(['a1', 'b1', 'b2', 'c1', 'a2', 'a3', 'c3']); // a1 o'chgan: a1-b2-c3 hisobga o'tmaydi
  assert.equal((await one<any>('SELECT status FROM games WHERE id = ?', c.id)).status, 'active');
  await go(['a1', 'c2'], 1); // O: c1, a3, a1; X: a2, c3, c2
  await go(['b3', 'c1'], 1); // O ning c1 belgisi o'chdi, X o'sha yerga qo'yib o'ng ustunni yig'adi
  assert.equal((await T.getT(id)).winner_id, c.white_id);
});
// Tugallanmagan o'yinlarning soati va ichki baza test jarayonini ushlab turmasin.
test.after(async () => { await G.saveClocks(); await (await import('../server/db.ts')).closeDb(); });
