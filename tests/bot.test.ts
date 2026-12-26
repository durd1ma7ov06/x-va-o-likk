import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

// Soxta Telegram serveri: bot yuborgan hamma narsani yozib boradi.
const sent: any[] = []; const updates: any[] = []; let mid = 1, uid = 1;
const srv = createServer(async (q, s) => {
  const parts: Buffer[] = []; for await (const c of q) parts.push(c as Buffer);
  const m = q.url!.split('/').pop()!, b = Buffer.concat(parts), type = q.headers['content-type'] ?? '';
  const d: any = !b.length ? {} : type.includes('multipart') ? Object.fromEntries((await new Response(b, { headers: { 'content-type': type } }).formData()).entries()) : JSON.parse(b.toString());
  if (typeof d.reply_markup === 'string') d.reply_markup = JSON.parse(d.reply_markup);
  if (d.chat_id) d.chat_id = Number(d.chat_id);
  let result: any = true;
  if (m === 'getMe') result = { id: 1, is_bot: true, first_name: 'B', username: 'sinov_bot' };
  else if (m === 'getWebhookInfo') result = { url: hook, pending_update_count: 0 };
  else if (m === 'deleteWebhook') deleted++;
  else if (m === 'getUpdates') { if (!updates.length) await new Promise((r) => setTimeout(r, 5)); result = updates.filter((u) => u.update_id >= (d.offset ?? 0)); updates.length = 0; }
  else if (m === 'sendMessage' || m === 'editMessageText') { sent.push({ m, ...d }); result = { message_id: mid++, date: 1, chat: { id: d.chat_id, type: 'private' }, text: d.text }; }
  else if (m === 'sendPhoto' || m === 'sendDocument') { sent.push({ m, ...d, text: d.caption ?? '' }); result = { message_id: mid++, date: 1, chat: { id: d.chat_id, type: 'private' }, photo: [{ file_id: 'F', file_unique_id: 'F', width: 1, height: 1 }] }; }
  s.setHeader('Content-Type', 'application/json'); s.end(JSON.stringify({ ok: true, result }));
});
let hook = ''; let deleted = 0;
let bot: any, db: any;
before(async () => {
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  Object.assign(process.env, { DATA_DIR: ':memory:', DATABASE_URL: '', BOT_TOKEN: '1:T', ADMIN_IDS: '500', ADMIN_USERNAMES: '@Bosh_Admin', BOT_API_ROOT: `http://127.0.0.1:${(srv.address() as AddressInfo).port}` });
  db = await import('../server/db.ts');
  await db.setSetting('reg_close', ''); await db.setSetting('faculties', '');
  bot = await (await import('../server/bot.ts')).startBot();
});
after(async () => { await bot.stop(); srv.closeAllConnections(); srv.close(); });

const settle = async () => { let n = -1, t = 0; while (t < 6) { await new Promise((r) => setTimeout(r, 15)); if (n === sent.length && !updates.length) t++; else { n = sent.length; t = 0; } } };
const push = async (id: number, body: any) => { sent.length = 0; updates.push({ update_id: uid++, ...body(from(id)) }); await settle(); return sent.filter((x) => x.chat_id === id); };
const from = (id: number) => ({ from: { id, is_bot: false, first_name: 'X' }, chat: { id, type: 'private', first_name: 'X' } });
const say = (id: number, text: string, extra = {}) => push(id, (f: any) => ({ message: { message_id: mid++, date: 1, ...f, text, ...(text.startsWith('/') ? { entities: [{ type: 'bot_command', offset: 0, length: text.split(' ')[0].length }] } : {}), ...extra } }));
const tap = (id: number, data: string) => push(id, (f: any) => ({ callback_query: { id: '1', chat_instance: '1', from: f.from, data, message: { message_id: 1, date: 1, chat: f.chat, text: 'x' } } }));
const phone = (id: number, owner = id) => say(id, '', { text: undefined, contact: { phone_number: '998901234567', first_name: 'X', user_id: owner } });
const last = (l: any[]) => l.at(-1)?.text ?? '';
const register = async (id: number, name: string) => { await say(id, '/start'); await tap(id, 'lang:uz'); await tap(id, 'reg:chat'); await say(id, name); for (const x of ['Iqtisodiyot', 'Moliya', '211-22', '2']) await say(id, x); await phone(id); return tap(id, 'reg:ok'); };

test("ro'yxatdan o'tish: til birinchi, xato javoblar qabul qilinmaydi", async () => {
  assert.match(last(await say(10, '/start t_1')), /Tilni tanlang/);
  const w = await tap(10, 'lang:ru');
  assert.equal(w[0].m, 'sendPhoto'); assert.match(w[0].text, /Олимпиада/);
  assert.match(last(await tap(10, 'reg:chat')), /фамилию и имя/);
  assert.match(last(await say(10, 'Aziz')), /минимум два слова/);
  assert.match(last(await say(10, "Aziz G'ulomov")), /факультет/);
  await say(10, 'Физика'); await say(10, 'Оптика');
  assert.match(last(await say(10, '101')), /курсе/);
  assert.match(last(await say(10, '9')), /вариантов/);
  assert.match(last(await say(10, '3')), /номер/);
  assert.match(last(await phone(10, 99)), /собственный/);
  const c = await phone(10);
  assert.match(c[0].text, /Aziz G'ulomov[\s\S]*Физика[\s\S]*Оптика[\s\S]*101[\s\S]*3[\s\S]*\+998901234567/);
  const d = await tap(10, 'reg:ok');
  assert.ok(d.some((x: any) => /зарегистрированы/.test(x.text))); assert.ok(d.some((x: any) => /tour=1#login=/.test(x.text)));
  assert.ok((await db.userByTg(10)).registered_at);
});
test("fakultet ro'yxati bo'lsa faqat tugmadan tanlanadi", async () => {
  await db.setSetting('faculties', 'Iqtisodiyot: Moliya, Bank\nTarix');
  await say(11, '/start'); await tap(11, 'lang:uz'); await tap(11, 'reg:chat');
  const a = await say(11, 'Vali Aliyev'); assert.equal(a[0].reply_markup.inline_keyboard.length, 2);
  assert.match(last(await say(11, 'Boshqa')), /tugmalardan/);
  const b = await tap(11, 'pick:faculty:0');
  assert.match(b[0].text, /Iqtisodiyot/); assert.equal(b[1].reply_markup.inline_keyboard[0][0].text, 'Moliya');
  assert.equal((await tap(11, 'pick:faculty:1')).length, 0);
  assert.match(last(await say(11, 'Soliq')), /tugmalardan/);
  assert.match(last(await tap(11, 'pick:direction:other')), /to'liq yozing/);
  assert.match(last(await say(11, 'Soliq ishi')), /Guruhingiz/);
  assert.equal(JSON.parse((await db.userByTg(11)).draft).direction, 'Soliq ishi');
  await db.setSetting('faculties', '');
});
test("admin: ko'radi, musobaqa ochadi, boshlaydi; talaba ko'ra olmaydi", async () => {
  await register(12, 'Sardor Olimov');
  assert.ok(sent.some((x) => x.chat_id === 500 && /Yangi talaba[\s\S]*Sardor Olimov/.test(x.text)));
  assert.equal((await tap(12, 'a:users:0')).length, 0);
  assert.equal((await say(12, '/admin')).filter((x) => /Admin/.test(x.text)).length, 0);
  assert.match(last(await say(500, '/admin')), /Ro'yxatdan o'tgan: <b>2/);
  assert.match(last(await tap(500, 'a:users:0')), /Sardor Olimov/);
  await tap(500, 'a:new'); await say(500, 'Kubok <1>'); await tap(500, 'a:nm:5');
  assert.match(last(await say(500, '31.02.2030 10:00')), /noto'g'ri/);
  assert.match(last(await say(500, '01.03.2030 18:30')), /necha kishi/);
  assert.match(last(await tap(500, 'a:nx:8')), /Kubok &lt;1&gt;[\s\S]*01\.03\.2030 18:30/);
  await tap(500, 'a:nok');
  assert.ok(sent.some((x) => x.chat_id === 12 && /Yangi musobaqa[\s\S]*ro'yxatidasiz/.test(x.text)));
  assert.equal((await db.all('SELECT * FROM participants')).length, 2);
  const T = await import('../server/tournaments.ts'); const G = await import('../server/games.ts');
  for (const t of [10, 12]) await T.joinTournament(1, (await db.userByTg(t)).id);
  await tap(500, 'a:do:start:1');
  assert.ok(sent.some((x) => x.chat_id === 12 && /Raqibingiz/.test(x.text)));
  const g = G.liveList()[0]; await G.joinGame(g.id, g.white.id); await G.joinGame(g.id, g.black.id);
  sent.length = 0; await G.resign(g.id, g.white.id); await settle();
  assert.ok(sent.some((x) => x.chat_id === 500 && x.text.includes(`Yutdi: <b>${g.black.name}`)));
  assert.ok(sent.some((x) => x.chat_id === 500 && x.text.includes(`🥇 1. <b>${g.black.name}`) && x.text.includes(`🥈 2. <b>${g.white.name}`)));
  assert.match(last(await tap(500, 'a:tb:1')), /final[\s\S]*✅/);
});
test("murojaat: talaba yozadi, admin javob beradi", async () => {
  assert.match(last(await say(10, '✉️ Задать вопрос')), /Напишите вопрос/);
  assert.match(last(await say(10, 'a')), /от 3 до 1000/);
  await say(10, 'Когда <начало>?');
  const q = sent.find((x) => x.chat_id === 500 && /Когда &lt;начало&gt;/.test(x.text));
  assert.ok(q);
  await tap(500, q.reply_markup.inline_keyboard[0][0].callback_data); await say(500, '30-dekabr');
  assert.ok(sent.some((x) => x.chat_id === 10 && /Ответ организатора[\s\S]*30-dekabr/.test(x.text)));
  assert.match(last(await tap(500, 'a:qs')), /Javobsiz murojaat yo'q/);
});
test('qatnashishni tugma bilan tasdiqlaydi yoki voz kechadi', async () => {
  const T = await import('../server/tournaments.ts');
  const t = await T.createTournament({ title: 'Tasdiq', minutes: 5, startsAt: Date.now() + 1e7, maxPlayers: 64, joinMinutes: 5 }, false);
  const u = (await db.userByTg(10)).id, me = async () => (await T.tournamentView(t.id, u));
  await tap(500, `a:do:check:${t.id}`);
  assert.ok(sent.some((x) => x.chat_id === 10 && /Вы участвуете/.test(x.text)));
  assert.match(last(await say(10, '🏆 Мой турнир')), /Подтвердите участие/);
  assert.match(last(await tap(10, `cf:yes:${t.id}`)), /подтверждено/);
  assert.equal((await me()).confirmed, true);
  await tap(10, `cf:no:${t.id}`); assert.equal((await me()).joined, false);
  await tap(10, `cf:yes:${t.id}`); assert.equal((await me()).confirmed, true);
  await tap(500, `a:tm:${t.id}`); await say(500, '05.01.2099 14:00');
  assert.ok(sent.some((x) => x.chat_id === 10 && /05\.01\.2099 14:00/.test(x.text))); assert.equal((await me()).confirmed, false);
});
test("muddat: admin yopadi, uzaytiradi; yopiq paytda ro'yxatdan o'tib bo'lmaydi", async () => {
  await say(13, '/start'); await tap(13, 'lang:uz'); await tap(13, 'reg:chat'); await say(13, 'Kech Qolgan');
  await tap(500, 'a:dl'); assert.match(last(await tap(500, 'a:dl:now')), /yopilgan/);
  assert.match(last(await say(13, 'Iqtisodiyot')), /Ro'yxat yopildi/);
  assert.match(last(await tap(13, 'reg:chat')), /Ro'yxat yopildi/);
  assert.equal((await db.userByTg(13)).registered_at, null);
  assert.match(last(await tap(500, 'a:dl:day')), /23 soat|1 kun/);
  await say(500, '31.12.2099 23:59'); assert.match(last(sent.filter((x) => x.chat_id === 500)), /31\.12\.2099 23:59/);
  assert.match(last(await say(13, '/start')), /akultet/);
  await tap(500, 'a:dl'); assert.match(last(await tap(500, 'a:dl:off')), /Muddat qo'yilmagan/); await tap(500, 'a:home');
});
test("username bilan admin: faqat birinchi yozgan odam, keyin boshqaga o'tmaydi", async () => {
  const as = (id: number, username: string) => (f: any) => ({ message: { message_id: mid++, date: 1, ...f, from: { ...f.from, username }, text: '/admin', entities: [{ type: 'bot_command', offset: 0, length: 6 }] } });
  assert.match(last(await push(600, as(600, 'bosh_admin'))), /Admin bo'limi/);
  assert.ok(!(await push(601, as(601, 'Bosh_Admin'))).some((x) => /Admin bo'limi|adminsiz/.test(x.text)));
  assert.match(last(await say(600, '/admin')), /Admin bo'limi/);
});
test('bloklash va xabar yuborish', async () => {
  const id = (await db.userByTg(12)).id;
  await tap(500, `a:block:${id}:1`);
  assert.match(last(await say(12, '/start')), /bloklangan/);
  await tap(500, 'a:bc'); await say(500, 'Salom'); await tap(500, 'a:bcok');
  assert.ok(sent.some((x) => x.chat_id === 10 && x.text === 'Salom')); assert.ok(!sent.some((x) => x.chat_id === 12));
});
test("boshqa serverga ulangan bot ruxsatsiz uzilmaydi", async () => {
  hook = 'https://eski.example/x'; deleted = 0;
  const { startBot } = await import('../server/bot.ts');
  await assert.rejects(startBot(), /eski\.example[\s\S]*BOT_TAKE_OVER/);
  assert.equal(deleted, 0);
});
