import test from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env, { DATA_DIR: ':memory:', DATABASE_URL: '', BOT_TOKEN: '' });
const { insert, one, getSetting, setSetting } = await import('../server/db.ts');
const { wire } = await import('../server/hub.ts');
const D = await import('../server/deadline.ts');
const R = await import('../server/registration.ts');
const T = await import('../server/tournaments.ts');
const { leftText } = await import('../shared/left.ts');

const got: { uid: number; text: string; actions?: unknown[] }[] = []; let files: string[] = []; const adminMsg: string[] = [];
const tell = (uid: number, m: any) => { const x = m('uz'); got.push({ uid, text: x.text, actions: x.actions }); };
wire.notify = tell;
wire.adminFile = (n, d, c) => { assert.ok(d.length > 1000); files.push(c); };
wire.notifyAdmins = (t) => { adminMsg.push(t); };
let tg = 1;
const user = (name: string | null) => insert('INSERT INTO users (tg_id, name, registered_at, created_at) VALUES (?, ?, ?, 1)', tg++, name, name ? 1 : null);
const H = 3600_000;

test("dastlab muddat yo'q; 23:59 deb qo'yilsa, 00:00 da yopiladi (Toshkent)", async () => {
  assert.equal(D.closeAt(), 0); assert.equal(D.regClosed(), false);
  await (await import("../server/db.ts")).setSetting("reg_close", String(Date.UTC(2026, 11, 28, 19)));
  assert.equal(new Date(D.closeAt()).toISOString(), '2026-12-28T19:00:00.000Z');
  assert.equal(D.closeLabel(), '28.12.2026 23:59');
  assert.equal(D.regClosed(Date.parse('2026-12-28T23:59:59+05:00')), false);
  assert.equal(D.regClosed(Date.parse('2026-12-29T00:00:00+05:00')), true);
  assert.deepEqual([leftText(28 * H, 'uz'), leftText(200 * 60_000, 'uz'), leftText(24 * H, 'ru'), leftText(1, 'en')], ['1 kun 4 soat', '3 soat 20 daqiqa', '1 дн.', '1 min']);
});
test('eslatma 12:00 va 21:00 da bir martadan, faqat tugatmaganlarga; yopilganda hisobot', async () => {
  const half = await user(null); await user('Aziz Karimov');
  const at = Date.now() + 100 * H; await D.setCloseAt(at);
  for (const [h, n] of [[13, 0], [12, 1], [11, 1], [3, 2], [1, 2], [0, 2], [-1, 2]]) { await D.deadlineTick(at - h * H); assert.equal(got.length, n, `${h} soat`); }
  assert.ok(got.every((x) => x.uid === half && /tugatmadingiz/.test(x.text)));
  assert.equal(files.length, 1); assert.match(files[0], /Jami: <b>1<\/b>/);
  // Uzaytirilsa, hammasi yangidan ishlaydi.
  await D.setCloseAt(at + 50 * H); await D.deadlineTick(at); assert.equal(got.length, 2);
  await D.deadlineTick(at + 50 * H); assert.equal(files.length, 2);
  await assert.rejects(D.setCloseAt(Date.now() - H), /bad_date/); await assert.rejects(D.setCloseAt(NaN), /bad_date/);
  await setSetting('reg_close', '');
});
test("yopilgach ro'yxatdan o'tilmaydi va eski musobaqaga yozilib bo'lmaydi, yangisiga mumkin", async () => {
  const u = await user(null);
  const mk = (title: string) => T.createTournament({ title, minutes: 5, startsAt: Date.now() + 1e8, maxPlayers: 64, joinMinutes: 5 }, false);
  const old = await mk('Eski'), reg = await user('Vali Aliyev');
  await new Promise((r) => setTimeout(r, 5)); await D.setCloseAt(Date.now()); await new Promise((r) => setTimeout(r, 5));
  await assert.rejects(R.setField(u, 'name', 'Ali Valiyev'), /reg_closed/); await assert.rejects(R.finish(u), /reg_closed/);
  await assert.rejects(T.joinTournament(old.id, reg), /reg_closed/);
  assert.equal((await T.tournamentView(old.id, reg)).canJoin, false);
  assert.equal((await T.tournamentView(old.id, reg)).joined, false);
  const fresh = await mk('Yangi'); assert.equal((await T.tournamentView(fresh.id, reg)).joined, true);
  await setSetting('reg_close', '');
});
test("tasdiq: 3 soat oldin so'raladi, 1 soatda qaytariladi, 30 daqiqada setka ochiladi, faqat tasdiqlaganlar o'ynaydi", async () => {
  const p = [await user('Bir Birov'), await user('Ikki Birov'), await user('Uch Birov')];
  const at = Date.now() + 10 * H;
  const t = await T.createTournament({ title: 'Kubok', minutes: 5, startsAt: at, maxPlayers: 64, joinMinutes: 5 }, false);
  const n = (await T.tournamentView(t.id)).players.length;
  got.length = 0;
  await T.tick(at - 3.1 * H); assert.equal(got.length, 0);
  await T.tick(at - 3 * H); assert.equal(got.length, n); assert.equal(got[0].actions?.length, 2);
  await T.tick(at - 2 * H); assert.equal(got.length, n);
  await T.confirmPlay(t.id, p[0]); await T.confirmPlay(t.id, p[1]);
  got.length = 0; await T.tick(at - H); assert.equal(got.length, n - 2);
  // Talabalarga hali ko'rinmaydi, admin esa hammani ko'radi.
  const seen = async (admin = false) => (await T.tournamentView(t.id, p[0], admin)).matches;
  assert.equal((await seen()).length, 0); assert.equal((await seen(true)).length, Math.ceil(n / 2));
  await T.tick(at - 31 * 60_000); assert.equal((await seen()).length, 0);
  got.length = 0; await T.tick(at - 30 * 60_000);
  const m = await seen(); assert.equal(m.length, 1); assert.deepEqual([m[0].p1!.id, m[0].p2!.id].sort(), [p[0], p[1]]);
  assert.match(got.find((x) => x.uid === p[0])!.text, /setka tayyor[\s\S]*Ikki Birov/); assert.equal(got.filter((x) => /unda yo'qsiz/.test(x.text)).length, n - 2);
  got.length = 0; await T.tick(at - 9 * 60_000); assert.deepEqual(got.map((x) => x.uid).sort(), [p[0], p[1]]); assert.match(got[0].text, /9 daqiqadan/);
  // Tasdiq so'ralayotganda yozilgan odamdan qayta so'ralmaydi.
  const late = await user('Kech Kelgan'); await T.joinTournament(t.id, late); assert.equal((await T.tournamentView(t.id, late)).confirmed, true);
  const before = await seen(); assert.equal(before.length, 2); assert.equal(before[1].p1!.id, late); assert.deepEqual(before[0], m[0]);
  got.length = 0; await T.startTournament(t.id);
  const v = await T.tournamentView(t.id);
  assert.equal(v.players.filter((x) => x.status === 'in').length, 3); assert.equal(v.matches.length, 2);
  assert.deepEqual([v.matches[0].p1!.id, v.matches[0].p2!.id], [m[0].p1!.id, m[0].p2!.id]); assert.equal(v.matches[1].winner, late);
  assert.equal(got.filter((x) => /qur'aga tushmadingiz/.test(x.text)).length, n - 2);
});
test("hech kim tasdiqlamasa musobaqa bekor bo'lmaydi, admin hammasi bilan boshlay oladi", async () => {
  const at = Date.now() + 5 * H;
  const t = await T.createTournament({ title: 'Jim', minutes: 5, startsAt: at, maxPlayers: 64, joinMinutes: 5, autoStart: true }, false);
  await T.tick(at - H); adminMsg.length = 0; await T.tick(at + 1);
  assert.equal((await T.getT(t.id)).status, 'open'); assert.ok(adminMsg.some((x) => /2 kishi ham tasdiqlamadi/.test(x)));
  await assert.rejects(T.startTournament(t.id), /few_confirmed/);
  await T.startTournament(t.id, true); assert.equal((await T.getT(t.id)).status, 'running');
  assert.ok(getSetting('reg_stage')); assert.ok(await one('SELECT 1 FROM matches WHERE tournament_id = ?', t.id));
});
// Tugallanmagan o'yinlarning soati va ichki baza test jarayonini ushlab turmasin.
test.after(async () => { await (await import('../server/games.ts')).saveClocks(); await (await import('../server/db.ts')).closeDb(); });
