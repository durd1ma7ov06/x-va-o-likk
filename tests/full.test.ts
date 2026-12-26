// Boshidan oxirigacha: yarmi chatda, yarmi mini app'da ro'yxatdan o'tadi, admin botdan musobaqa ochadi, bitta g'olib qolguncha o'ynaladi.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io, type Socket } from 'socket.io-client';
import { createEngine } from '../shared/engine.ts';
import { bestMove } from '../shared/ai.ts';

const sent: any[] = [], updates: any[] = []; let uid = 1, bot: any, app: any, db: any, base = '';
const tgSrv = createServer(async (q, s) => {
  const parts: Buffer[] = []; for await (const c of q) parts.push(c as Buffer);
  const m = q.url!.split('/').pop()!, b = Buffer.concat(parts), type = q.headers['content-type'] ?? '';
  const d: any = !b.length ? {} : type.includes('multipart') ? Object.fromEntries((await new Response(b, { headers: { 'content-type': type } }).formData()).entries()) : JSON.parse(b.toString());
  let result: any = true;
  if (m === 'getMe') result = { id: 1, is_bot: true, first_name: 'B', username: 'sinov_bot' };
  else if (m === 'getWebhookInfo') result = { url: '' };
  else if (m === 'getUpdates') { if (!updates.length) await new Promise((r) => setTimeout(r, 5)); result = updates.splice(0); }
  else if (m.startsWith('send')) { sent.push({ m, ...d, chat_id: Number(d.chat_id), text: d.text ?? d.caption ?? '' }); result = { message_id: 1, date: 1, chat: { id: 1, type: 'private' }, photo: [{ file_id: 'F' }] }; }
  s.setHeader('Content-Type', 'application/json'); s.end(JSON.stringify({ ok: true, result }));
});
const ADMIN = 900;
before(async () => {
  await new Promise<void>((r) => tgSrv.listen(0, '127.0.0.1', r));
  Object.assign(process.env, { DATA_DIR: ':memory:', DATABASE_URL: '', BOT_TOKEN: '1:T', ADMIN_IDS: String(ADMIN), PUBLIC_URL: 'https://oyin.test', BOT_API_ROOT: `http://127.0.0.1:${(tgSrv.address() as AddressInfo).port}` });
  db = await import('../server/db.ts');
  app = (await import('../server/app.ts')).createApp();
  await new Promise<void>((r) => app.http.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(app.http.address() as AddressInfo).port}`;
  bot = await (await import('../server/bot.ts')).startBot();
});
after(async () => { await bot.stop(); for (const s of socks) s.close(); await app.io.close(); app.http.closeAllConnections(); tgSrv.closeAllConnections(); tgSrv.close(); await (await import('../server/games.ts')).saveClocks(); await db.closeDb(); });

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => unknown, what: string) => { for (let i = 0; i < 1000; i++) { if (await f()) return; await wait(25); } assert.fail(`kutilgani bo'lmadi: ${what}`); };
const push = async (id: number, body: (f: any) => object) => { updates.push({ update_id: uid++, ...body({ from: { id, is_bot: false, first_name: 'X' }, chat: { id, type: 'private' } }) }); await wait(90); };
const say = (id: number, text: string) => push(id, (f) => ({ message: { message_id: 1, date: 1, ...f, text, ...(text[0] === '/' ? { entities: [{ type: 'bot_command', offset: 0, length: text.length }] } : {}) } }));
const contact = (id: number) => push(id, (f) => ({ message: { message_id: 1, date: 1, ...f, contact: { phone_number: `99890${1000000 + id}`, first_name: 'X', user_id: id } } }));
const tap = (id: number, data: string) => push(id, (f) => ({ callback_query: { id: '1', chat_instance: '1', from: f.from, data, message: { message_id: 1, date: 1, chat: f.chat, text: 'x' } } }));
const initData = (id: number) => {
  const d = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id }) });
  const s = [...d].map(([k, v]) => `${k}=${v}`).sort().join('\n');
  d.set('hash', createHmac('sha256', createHmac('sha256', 'WebAppData').update('1:T').digest()).update(s).digest('hex'));
  return d.toString();
};
const http = async (path: string, token = '', body?: object) => { const r = await fetch(`${base}/api${path}`, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) }); return { code: r.status, ...(await r.json()) }; };
const enter = async (id: number) => (await http('/auth', '', { initData: initData(id) })).token as string;
const socks: Socket[] = [];
const info = { faculty: 'Tarix', direction: 'Arxeologiya', grp: '211-22', course: 2 };

test("chatda ham, mini app'da ham ro'yxatdan o'tib, bitta g'olib qolguncha o'ynaladi", async () => {
  await db.setSetting('faculties', '');
  const NAMES = ['Aliyev Bekzod', 'Karimov Aziz', 'Saidova Nilufar', 'Qodirov Sardor', 'Umarova Zarina', 'Toshmatov Jasur', 'Rahimova Dilnoza'], ids = NAMES.map((_, i) => 101 + i);
  // 101-103: faqat chatda.
  for (const id of ids.slice(0, 3)) {
    await say(id, '/start'); await tap(id, 'lang:uz'); await tap(id, 'reg:chat');
    for (const x of [NAMES[id - 101], info.faculty, info.direction, info.grp, '2']) await say(id, x);
    await contact(id); await tap(id, 'reg:ok');
  }
  // 104-106: faqat mini app'da (raqamni Telegram bot orqali yuboradi).
  for (const id of ids.slice(3, 6)) {
    const t = await enter(id);
    assert.equal((await http('/me', t)).error, 'not_registered');
    assert.equal((await http('/reg', t, { lang: 'uz', name: NAMES[id - 101], ...info })).code, 200);
    assert.equal((await http('/reg', t, { phone: '901234567' })).error, 'bad_phone'); // birovning raqamini yozib bo'lmaydi
    await contact(id);
    assert.equal((await http('/reg', t, { finish: true })).code, 200);
  }
  // 107: chatda boshlab, mini app'da tugatadi.
  await say(107, '/start'); await tap(107, 'lang:uz'); await tap(107, 'reg:chat'); await say(107, NAMES[6]); await say(107, info.faculty);
  const t7 = await enter(107), half = await http('/reg', t7);
  assert.deepEqual([half.draft.name, half.draft.faculty, half.next], [NAMES[6], info.faculty, 'direction']);
  await http('/reg', t7, info); await contact(107); assert.equal((await http('/reg', t7, { finish: true })).code, 200);

  // Qayerda ro'yxatdan o'tgan bo'lsa ham, ilova qayta so'ramasdan ochiladi va chat ham taniydi.
  const token = new Map<number, string>();
  for (const id of ids) { const t = await enter(id), me = await http('/me', t); assert.equal(me.user?.name, NAMES[id - 101]); assert.equal(me.admin, false); token.set(id, t); }
  sent.length = 0; await say(104, '/start'); assert.ok(sent.some((x) => x.chat_id === 104 && /Salom, <b>Sardor/.test(x.text)));

  // Admin botda musobaqa ochadi: hamma setkaga o'zi tushadi.
  await say(ADMIN, '/start'); await tap(ADMIN, 'a:new'); await say(ADMIN, 'Sinov kubogi'); await tap(ADMIN, 'a:nm:3');
  const d = new Date(Date.now() + 5 * 3600_000 + 86400_000 * 2), p2 = (n: number) => String(n).padStart(2, '0');
  await say(ADMIN, `${p2(d.getUTCDate())}.${p2(d.getUTCMonth() + 1)}.${d.getUTCFullYear()} 18:00`); await tap(ADMIN, 'a:nx:2048'); await tap(ADMIN, 'a:nok');
  await until(async () => (await db.all('SELECT * FROM participants')).length === 7, "7 kishi setkada");

  // O'yinchilar. Birinchi ikki o'yinda durang so'raydi, hal qiluvchida oxirigacha o'ynaydi.
  let draws = 0, deciders = 0;
  const uids = new Map<number, number>();
  for (const id of ids) {
    const me = (await http('/me', token.get(id)!)).user.id; uids.set(me, id);
    const s = io(base, { auth: { token: token.get(id) }, transports: ['websocket'] }); socks.push(s);
    const busy = new Set<string>();
    const on = async (g: any) => {
      if (g?.status !== 'active') return;
      const c = g.white.id === me ? 'w' : g.black.id === me ? 'b' : null; if (!c) return;
      const key = `${g.id}:${g.moves.length}:${g.offer ?? ''}`; if (busy.has(key)) return; busy.add(key);
      if (!g.armageddon && g.id % 2) { // toq raqamli o'yinlar kelishuv bilan durang
        if (g.offer && g.offer !== c) { draws++; await s.emitWithAck('game:draw', { id: g.id, action: 'accept' }); } else if (!g.offer && c === 'w') await s.emitWithAck('game:draw', { id: g.id, action: 'offer' });
        return;
      }
      const e = createEngine(g.moves, g.armageddon); if (e.turn() !== c || e.result()) return;
      if (g.armageddon && !g.moves.length) deciders++;
      await wait(110); // odamdek: server soniyasiga 15 tadan ko'p amalni spam deb to'xtatadi
      const free = e.cells.flatMap((x, i) => (x ? [] : ['abc'[i % 3] + (Math.floor(i / 3) + 1)]));
      await s.emitWithAck('game:move', { id: g.id, move: g.armageddon ? free[Math.floor(Math.random() * free.length)] : bestMove(g.moves, c === 'w' ? 3 : 1) });
    };
    s.on('game:state', on);
    s.on('game:start', async (g: any) => on((await s.emitWithAck('game:join', { id: g.id })).data));
    await new Promise<void>((r) => { s.on('connect', () => r()); });
  }

  // Admin panelga mini app ichidan kiradi; oddiy talaba kira olmaydi.
  assert.equal((await http('/admin/login', '', { initData: initData(101) })).error, 'not_admin');
  assert.equal((await http('/admin/login', '', { initData: initData(ADMIN).replace(String(ADMIN), '901') })).error, 'not_admin');
  assert.equal((await http('/admin/stats', token.get(101))).code, 401);
  const adm = (await http('/admin/login', '', { initData: initData(ADMIN) })).token;
  const st = await http('/admin/stats', adm); assert.deepEqual([st.students, st.tours.length], [7, 1]);
  sent.length = 0; assert.equal((await http('/admin/users.xlsx', adm, {})).code, 200); await until(() => sent.some((x) => x.m === 'sendDocument' && x.chat_id === ADMIN), 'Excel admin chatida');

  sent.length = 0;
  assert.equal((await http('/admin/tournaments/1/start', adm, {})).code, 200);
  await until(async () => (await http('/admin/tournaments/1', adm)).status === 'finished', "musobaqa tugadi");
  const v = await http('/admin/tournaments/1', adm);
  assert.equal(v.players.filter((p: any) => p.status === 'winner').length, 1);
  assert.deepEqual(v.players.filter((p: any) => p.place).map((p: any) => p.place), [1, 2, 3]);
  assert.ok(v.matches.every((m: any) => m.status === 'done' && m.winner));
  assert.ok(draws > 0, "durang bo'lib qayta o'ynalgan o'yin yo'q");
  console.log(`G'olib: ${v.winner}. Durang: ${draws}, hal qiluvchi o'yin: ${deciders}`);
  const champ = uids.get(v.winner_id)!;
  await until(() => sent.some((x) => x.chat_id === champ && /1-o'rinni/.test(x.text)), "g'olibga tabrik");
  assert.equal((await http('/me', token.get(champ)!)).active.length, 0);
});
