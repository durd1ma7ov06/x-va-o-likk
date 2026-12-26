// Ro'yxatdan o'tish muddati: tekshiruv, eslatmalar va yopilgandagi hisobot.
import { AppError, all, getSetting, setSetting } from './db.ts';
import { stats } from './admin.ts';
import { studentsXlsx } from './excel.ts';
import { hub, wire } from './hub.ts';
import { fmtDate, tr } from './texts.ts';
import { leftText } from '../shared/left.ts';

const HOUR = 3600_000;
/** Ro'yxat yopiladigan aniq lahza (ms). 0 = muddat yo'q. "23:59 gacha" degani 00:00 da yopiladi. */
export const closeAt = () => Number(getSetting('reg_close')) || 0;
export const regClosed = (now = Date.now()) => closeAt() > 0 && now >= closeAt();
/** Odamlarga ko'rsatiladigan vaqt: 28.12.2026 23:59 */
export const closeLabel = () => fmtDate(closeAt() - 60_000);
export async function setCloseAt(at: number) {
  if (!Number.isFinite(at) || (at !== 0 && at !== closeAt() && at < Date.now() - 5000)) throw new AppError('bad_date');
  await setSetting('reg_close', at ? String(at) : '');
}
/** Muddat tugaganda ochiq bo'lgan musobaqaga endi yozilib bo'lmaydi; keyin ochilganiga mumkin. */
export const lateFor = (t: { created_at: number }) => regClosed() && t.created_at < closeAt();

/** Bosqichlar: 12 soat va 3 soat qolganda eslatma, keyin yopilish. Har biri bir marta. */
export async function deadlineTick(now = Date.now()) {
  const at = closeAt();
  if (!at) return;
  const due = now >= at ? 3 : now >= at - 3 * HOUR ? 2 : now >= at - 12 * HOUR ? 1 : 0;
  const [key, done] = getSetting('reg_stage').split(':');
  if (!due || (Number(key) === at && Number(done) >= due)) return;
  if (due < 3) {
    const l = await all<{ id: number }>('SELECT id FROM users WHERE registered_at IS NULL AND blocked = 0 AND tg_id IS NOT NULL ORDER BY id');
    await setSetting('reg_stage', `${at}:${due}`);
    for (const u of l) hub.notify(u.id, (g) => ({ text: tr(g).unfinished(leftText(at - Date.now(), g), closeLabel()), button: { label: tr(g).form, path: '/' } }));
    return;
  }
  const s = await stats(), file = await studentsXlsx();
  await setSetting('reg_stage', `${at}:3`);
  wire.adminFile('talabalar.xlsx', file, `🔒 <b>Ro'yxat yopildi</b>\n\nJami: <b>${s.students}</b>\nTugatmagan: ${s.unfinished}\n\nMuddatni admin bo'limida uzaytirsa bo'ladi.`);
}
