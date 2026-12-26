import { config } from './config.ts';
import { closeDb, serial } from './db.ts';
import { cleanSessions } from './auth.ts';
import { restoreGames, saveClocks } from './games.ts';
import { tick } from './tournaments.ts';
import { deadlineTick } from './deadline.ts';
import { createApp } from './app.ts';
import { startBot } from './bot.ts';

const { http, io } = createApp();
await restoreGames();
await cleanSessions();
/** Takrorlanadigan ish: oldingisi tugamasdan yangisi boshlanmaydi. */
const every = (ms: number, f: () => Promise<unknown>) => {
  let busy = false;
  setInterval(() => { if (busy) return; busy = true; f().catch((e) => console.error(e)).finally(() => { busy = false; }); }, ms);
};
every(5000, () => tick());
every(20_000, () => deadlineTick());
every(3600_000, cleanSessions);

http.on('error', (e: NodeJS.ErrnoException) => {
  console.error(e.code === 'EADDRINUSE' ? `${config.port}-port band. Dastur allaqachon ishlab turgan bo'lishi mumkin.` : e);
  process.exit(1);
});
http.listen(config.port, config.host, () => {
  console.log(`O'yin:       ${config.publicUrl}`);
  console.log(`Admin panel: ${config.publicUrl}/admin`);
  if (!config.adminPassword) console.log("Diqqat: .env faylida ADMIN_PASSWORD yo'q, admin panelga parol bilan kirib bo'lmaydi.");
});
let bot: Awaited<ReturnType<typeof startBot>> | undefined;
if (config.botToken) {
  startBot().then((b) => { bot = b; console.log(`Bot ishga tushdi: @${b.info.username}${config.adminIds.length ? '' : " (ADMIN_IDS bo'sh: botga /id yozib, raqamingizni .env ga qo'ying)"}`); })
    .catch((e) => console.error("Bot ishga tushmadi (sayt ishlayapti):", e.message));
} else console.log("BOT_TOKEN kiritilmagan: sayt ishlaydi, Telegram bot o'chirilgan.");

// To'xtaganda: yangi so'rov olinmaydi, boshlangan ish tugaydi, soatlar saqlanadi.
let stopping = false;
const stop = async () => {
  if (stopping) return;
  stopping = true;
  setTimeout(() => process.exit(1), 8000).unref();
  try { await bot?.stop(); await io.close(); await serial(saveClocks); await closeDb(); } catch (e) { console.error(e); }
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
