import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';

let base = '', srv: any, db: any, T: any, R: any;
before(async () => {
  Object.assign(process.env, { DATA_DIR: ':memory:', DATABASE_URL: '', BOT_TOKEN: '', DEV_LOGIN: '1', PUBLIC_URL: 'http://localhost:1' });
  db = await import('../server/db.ts'); T = await import('../server/tournaments.ts'); R = await import('../server/registration.ts');
  assert.equal(db.faculties().length, 11); assert.ok(db.faculties().every((f: any) => f.directions.length > 1)); assert.ok(db.faculties()[6].directions.includes('Geodeziya, kartografiya va kadastr'));
  await db.setSetting('reg_close', ''); await db.setSetting('faculties', '');
  srv = (await import('../server/app.ts')).createApp();
  await new Promise<void>((r) => srv.http.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(srv.http.address() as AddressInfo).port}/api`;
});
after(() => { srv.io.close(); srv.http.closeAllConnections(); });
const client = async () => {
  let token = '';
  const f = async (p: string, b?: object) => { const r = await fetch(base + p, { method: b ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: b && JSON.stringify(b) }); return { code: r.status, ...(await r.json()) }; };
  token = (await f('/auth', { dev: 'new' })).token;
  return f;
};
const open = async (title: string, maxPlayers = 2048) => (await T.createTournament({ title, minutes: 5, startsAt: Date.now() + 1e7, maxPlayers, joinMinutes: 5 }, false)).id;
const joined = async (tid: number, uid: number) => (await T.tournamentView(tid, uid)).joined;
const good = { name: 'Aziz Karimov', faculty: 'Tarix', direction: 'Arxeologiya', grp: '211-22', course: 2, phone: '90 123 45 67' };

test("ilovadan ro'yxatdan o'tish: tekshiruv, qoralama, ochiq musobaqalar setkasiga tushish", async () => {
  const a = await open('Birinchi kubok'), b = await open('Ikkinchi kubok');
  const f = await client();
  assert.equal((await f('/me')).error, 'not_registered');
  assert.equal((await f('/tournaments')).error, 'not_registered');
  assert.equal((await f('/reg', { name: 'Aziz' })).error, 'bad_name');
  assert.equal((await f('/reg', { course: 9 })).error, 'bad_course');
  assert.equal((await f('/reg', { phone: '12' })).error, 'bad_phone');
  await f('/reg', { lang: 'uz', name: '  Aziz   Karimov ' });
  const r = await f('/reg');
  assert.deepEqual([r.draft.name, r.next, r.tours.length], ['Aziz Karimov', 'faculty', 2]);
  assert.equal((await f('/reg', { finish: true })).error, 'bad_faculty');
  assert.equal((await f('/reg', { ...good, finish: true })).code, 200);
  const me = await f('/me');
  assert.equal(me.user.name, 'Aziz Karimov');
  assert.ok(await joined(a, me.user.id)); assert.ok(await joined(b, me.user.id));
  assert.deepEqual((await T.tournamentView(a, 0, true)).matches.map((m: any) => m.p1.id), [me.user.id]); // setkada o'rni bor
  assert.equal((await f('/reg', { name: 'Boshqa Odam' })).error, 'bad_request');
});
test("yangi musobaqaga ro'yxatdagi hamma o'zi yoziladi, chegara buzilmaydi", async () => {
  for (let i = 0; i < 4; i++) { const f = await client(); await f('/reg', { ...good, finish: true }); }
  const v = await T.tournamentView(await open('Yangi'), 0, true);
  assert.equal(v.players.length, 5); assert.equal(v.matches.length, 3);
  const small = await open('Kichik', 2);
  assert.equal((await T.tournamentView(small)).players.length, 2);
  const f = await client(); await f('/reg', { ...good, finish: true });
  assert.equal((await T.tournamentView(small)).players.length, 2);
});
test("fakultet almashsa, unga tegishli bo'lmagan yo'nalish o'chadi", async () => {
  await db.setSetting('faculties', 'Iqtisodiyot: Moliya, Bank\nTarix: Arxeologiya');
  const f = await client();
  assert.equal((await f('/reg', { faculty: 'Boshqa' })).error, 'bad_faculty');
  await f('/reg', { faculty: 'Iqtisodiyot', direction: 'Moliya' });
  assert.equal((await f('/reg', { direction: '1' })).error, 'bad_direction');
  await f('/reg', { direction: "Soliq va sug'urta" }); assert.equal((await f('/reg')).draft.direction, "Soliq va sug'urta");
  await f('/reg', { faculty: 'Tarix' });
  assert.equal((await f('/reg')).draft.direction, undefined);
  await db.setSetting('faculties', '');
});
