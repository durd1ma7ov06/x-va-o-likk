import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { one, run, type User } from './db.ts';
import { config } from './config.ts';

const hash = (s: string) => createHash('sha256').update(s).digest('hex');
type Kind = 'user' | 'admin' | 'link' | 'adminlink';

export async function issue(kind: Kind, userId: number | null, ttlMs: number) {
  const token = randomBytes(24).toString('base64url');
  await run('INSERT INTO sessions (token, kind, user_id, expires_at) VALUES (?, ?, ?, ?)', hash(token), kind, userId, Date.now() + ttlMs);
  return token;
}
export async function verify(kind: Kind, token: unknown): Promise<{ userId: number | null } | null> {
  if (typeof token !== 'string' || !token) return null;
  const r = await one<{ user_id: number | null }>('SELECT user_id FROM sessions WHERE token = ? AND kind = ? AND expires_at > ?', hash(token), kind, Date.now());
  return r ? { userId: r.user_id } : null;
}
export const revoke = (token: string) => run('DELETE FROM sessions WHERE token = ?', hash(token));
/** Bir martalik: o'chirish va tekshirish bitta so'rovda, shuning uchun ikki marta ishlatib bo'lmaydi. */
export async function consume(kind: Kind, token: unknown): Promise<{ userId: number | null } | null> {
  if (typeof token !== 'string' || !token) return null;
  const r = await one<{ user_id: number | null }>('DELETE FROM sessions WHERE token = ? AND kind = ? AND expires_at > ? RETURNING user_id', hash(token), kind, Date.now());
  return r ? { userId: r.user_id } : null;
}
/** Kirgan talaba: token va foydalanuvchi bitta so'rovda. */
export const userOf = async (token: unknown) => (typeof token === 'string' && token
  ? one<User>("SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.kind = 'user' AND s.expires_at > ?", hash(token), Date.now()) : undefined);
export const cleanSessions = () => run('DELETE FROM sessions WHERE expires_at < ?', Date.now());

/** Telegram Mini App yuborgan ma'lumot imzosini tekshiradi. */
export function checkInitData(initData: string, botToken: string, maxAgeSec = 86400) {
  if (!botToken) return null;
  const p = new URLSearchParams(initData);
  const given = p.get('hash') ?? '';
  p.delete('hash');
  const text = [...p].map(([k, v]) => `${k}=${v}`).sort().join('\n');
  const key = createHmac('sha256', 'WebAppData').update(botToken).digest();
  const want = createHmac('sha256', key).update(text).digest();
  const got = Buffer.from(given, 'hex');
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  if (Date.now() / 1000 - Number(p.get('auth_date')) > maxAgeSec) return null;
  try { return JSON.parse(p.get('user') ?? '') as { id: number; username?: string }; } catch { return null; }
}

export function checkAdmin(user: unknown, pass: unknown) {
  if (!config.adminPassword || typeof user !== 'string' || typeof pass !== 'string') return false;
  const eq = (a: string, b: string) => timingSafeEqual(Buffer.from(hash(a)), Buffer.from(hash(b)));
  return eq(user, config.adminUser) && eq(pass, config.adminPassword);
}
