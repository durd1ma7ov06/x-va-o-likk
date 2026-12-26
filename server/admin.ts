// Veb panel va botdagi admin bo'limi uchun umumiy so'rovlar.
import { all, getUser, one, run, AppError, type User } from './db.ts';
import { liveCount, queueSize, renameLive } from './games.ts';
import { hub } from './hub.ts';
import { revokeUser } from './sessions.ts';

const REG = 'registered_at IS NOT NULL';
export async function stats() {
  const [u, g, byFaculty] = await Promise.all([
    one<Record<'students' | 'today' | 'unfinished', number>>(`SELECT count(*) FILTER (WHERE ${REG}) students, count(*) FILTER (WHERE registered_at > ?) today,
      count(*) FILTER (WHERE registered_at IS NULL) unfinished FROM users`, Date.now() - 86400_000),
    one<{ games: number; tournaments: number; questions: number }>("SELECT (SELECT count(*) FROM questions WHERE answered_at IS NULL) questions, (SELECT count(*) FROM games WHERE status = 'finished' AND reason <> 'aborted') games, (SELECT count(*) FROM tournaments WHERE status IN ('open', 'running')) tournaments"),
    all<{ faculty: string; n: number }>(`SELECT faculty, count(*) n FROM users WHERE ${REG} GROUP BY faculty ORDER BY n DESC, faculty LIMIT 12`),
  ]);
  return { ...u!, ...g!, live: liveCount(), queue: queueSize(), byFaculty };
}

export type Listed = Omit<User, 'step' | 'draft' | 'start_param'>;
export async function listUsers(o: { q?: string; faculty?: string; course?: number; limit?: number; offset?: number }): Promise<{ total: number; rows: Listed[] }> {
  const w = [REG], p: (string | number)[] = [];
  if (o.faculty) { w.push('faculty = ?'); p.push(o.faculty); }
  if (o.course) { w.push('course = ?'); p.push(o.course); }
  if (o.q?.trim()) { w.push("strpos(lower(concat_ws(' ', name, phone, grp, direction, username)), lower(?)) > 0"); p.push(o.q.trim()); }
  const rows = await all<Listed & { total: number }>(`SELECT id, tg_id, username, lang, name, faculty, direction, grp, course, phone, registered_at, blocked, created_at, count(*) OVER () total
    FROM users WHERE ${w.join(' AND ')} ORDER BY registered_at DESC, id DESC LIMIT ? OFFSET ?`, ...p, o.limit ?? 50, o.offset ?? 0);
  return { total: rows[0]?.total ?? 0, rows: rows.map(({ total, ...u }) => u) };
}

export async function setBlocked(id: number, blocked: boolean) {
  if (!await run('UPDATE users SET blocked = ? WHERE id = ?', blocked ? 1 : 0, id)) throw new AppError('not_found');
  if (blocked) { await revokeUser(id); hub.disconnect(id); }
}
export const validName = (s: string) => /^[\p{L}'ʻʼ’‘`-]{2,}(\s+[\p{L}'ʻʼ’‘`-]{2,}){1,4}$/u.test(s.trim()) && s.trim().length <= 80;
export async function editUser(id: number, b: Record<string, unknown>) {
  if (!await getUser(id)) throw new AppError('not_found');
  const s = (k: string) => String(b[k] ?? '').trim().replace(/\s+/g, ' ');
  const course = Number(b.course);
  if (!validName(s('name'))) throw new AppError('bad_name');
  if (['faculty', 'direction', 'grp'].some((k) => s(k).length < 1 || s(k).length > 80) || !(Number.isInteger(course) && course >= 1 && course <= 6)) throw new AppError('bad_request');
  if (!/^\+?\d{7,15}$/.test(s('phone'))) throw new AppError('bad_phone');
  await run('UPDATE users SET name = ?, faculty = ?, direction = ?, grp = ?, course = ?, phone = ? WHERE id = ?',
    s('name'), s('faculty'), s('direction'), s('grp'), course, s('phone'), id);
  renameLive(id, s('name'));
}
export async function broadcast(text: string) {
  const ids = await all<{ id: number }>(`SELECT id FROM users WHERE ${REG} AND blocked = 0 AND tg_id IS NOT NULL ORDER BY id`);
  for (const u of ids) hub.notify(u.id, () => ({ text }));
  return ids.length;
}
