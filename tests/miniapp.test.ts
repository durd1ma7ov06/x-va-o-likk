// Serverdagidek (https) holatda bot havola emas, Mini App tugmalarini yuboradi.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

const sent: any[] = [], updates: any[] = []; let uid = 1, bot: any;
const srv = createServer(async (q, s) => {
  const parts: Buffer[] = []; for await (const c of q) parts.push(c as Buffer);
  const m = q.url!.split('/').pop()!, b = Buffer.concat(parts), type = q.headers['content-type'] ?? '';
  const d: any = !b.length ? {} : type.includes('multipart') ? Object.fromEntries((await new Response(b, { headers: { 'content-type': type } }).formData()).entries()) : JSON.parse(b.toString());
  if (typeof d.reply_markup === 'string') d.reply_markup = JSON.parse(d.reply_markup);
  let result: any = true;
  if (m === 'getMe') result = { id: 1, is_bot: true, first_name: 'B', username: 'sinov_bot' };
  else if (m === 'getWebhookInfo') result = { url: '' };
  else if (m === 'getUpdates') { if (!updates.length) await new Promise((r) => setTimeout(r, 5)); result = updates.splice(0); }
  else { sent.push({ m, ...d }); if (m.startsWith('send')) result = { message_id: 1, date: 1, chat: { id: 7, type: 'private' }, photo: [{ file_id: 'F' }] }; }
  s.setHeader('Content-Type', 'application/json'); s.end(JSON.stringify({ ok: true, result }));
});
before(async () => {
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  Object.assign(process.env, { DATA_DIR: ':memory:', DATABASE_URL: '', BOT_TOKEN: '1:T', ADMIN_IDS: '7', PUBLIC_URL: 'https://oyin.test', BOT_API_ROOT: `http://127.0.0.1:${(srv.address() as AddressInfo).port}` });
  bot = await (await import('../server/bot.ts')).startBot();
});
after(async () => { await bot.stop(); srv.closeAllConnections(); srv.close(); await (await import('../server/db.ts')).closeDb(); });
const u = { id: 7, is_bot: false, first_name: 'X' }, chat = { id: 7, type: 'private' };
const go = async (body: object) => { sent.length = 0; updates.push({ update_id: uid++, ...body }); await new Promise((r) => setTimeout(r, 400)); return sent.filter((x) => x.m.startsWith('send')); };
const say = (text: string) => go({ message: { message_id: 1, date: 1, from: u, chat, text, ...(text[0] === '/' ? { entities: [{ type: 'bot_command', offset: 0, length: text.length }] } : {}) } });
const tap = (data: string) => go({ callback_query: { id: '1', chat_instance: '1', from: u, data, message: { message_id: 1, date: 1, chat, text: 'x' } } });
const apps = (l: any[]) => l.flatMap((x) => x.reply_markup?.inline_keyboard ?? []).flat().filter((b: any) => b.web_app).map((b: any) => b.web_app.url);
const noLinks = (l: any[]) => assert.ok(l.every((x) => !/https?:/.test(x.text ?? x.caption ?? '')), 'matnda havola bor');

test('https: menyu, ro\'yxat, o\'yin va admin panel Mini App tugmasi bilan ochiladi', async () => {
  assert.equal(sent.find((x) => x.m === 'setChatMenuButton').menu_button.web_app.url, 'https://oyin.test');
  await say('/start');
  const w = await tap('lang:uz'); noLinks(w); assert.deepEqual(apps(w), ['https://oyin.test/']);
  const db = await import('../server/db.ts');
  await db.run("UPDATE users SET name = 'Karimov Aziz', faculty = 'F', direction = 'D', grp = '1', course = 1, phone = '+998901234567', registered_at = 1, step = NULL");
  for (const x of ['/start', "🎮 O'ynash", '🏆 Musobaqam']) { const r = await say(x); noLinks(r); assert.deepEqual(apps(r), ['https://oyin.test/'], x); }
  const a = await tap('a:web'); noLinks(a); assert.deepEqual(apps(a), ['https://oyin.test/admin']);
});
