// PostgreSQL bilan ishlash. DATABASE_URL bo'lsa o'sha serverga ulanadi, bo'lmasa dastur ichidagi Postgres (PGlite) ishlaydi.
import { AsyncLocalStorage } from 'node:async_hooks';
import { closeSync, mkdirSync, openSync, readFileSync, rmSync, writeSync } from 'node:fs';
import { config } from './config.ts';
import { MIGRATIONS } from './schema.ts';
import type { Color, GameKind } from '../shared/engine.ts';

export interface User {
  id: number; tg_id: number | null; username: string | null; lang: 'uz' | 'ru' | 'en' | null;
  name: string | null; faculty: string | null; direction: string | null; grp: string | null;
  course: number | null; phone: string | null; registered_at: number | null; blocked: number;
  step: string | null; draft: string | null; start_param: string | null; created_at: number;
}
export interface Tournament {
  id: number; title: string; game: GameKind; minutes: number; starts_at: number; max_players: number;
  join_minutes: number; status: 'open' | 'running' | 'finished' | 'cancelled'; winner_id: number | null;
  reminded: number; auto_start: number; checkin: number; checkin_at: number | null; published: number; created_at: number; ended_at: number | null;
}
export interface Match {
  id: number; tournament_id: number; round: number; slot: number; p1: number | null; p2: number | null;
  winner_id: number | null; status: 'pending' | 'live' | 'done'; note: string | null; third: number;
}
export interface GameRow {
  id: number; game: GameKind; kind: 'casual' | 'tournament'; minutes: number;
  white_id: number; black_id: number; status: 'waiting' | 'active' | 'finished'; moves: string;
  white_ms: number; black_ms: number; winner: Color | null; reason: string | null; match_id: number | null;
  armageddon: number; created_at: number; ended_at: number | null;
}
export class AppError extends Error {
  code: string;
  constructor(code: string) { super(code); this.code = code; }
}

// --- Ulanish
type P = string | number | null | (string | number | null)[];
interface Conn { query(sql: string, p: P[]): Promise<{ rows: any[]; n: number }> }
interface Driver extends Conn { begin<T>(f: (c: Conn) => Promise<T>): Promise<T>; exec(sql: string): Promise<unknown>; close(): Promise<void> }

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function connectServer(url: string): Promise<Driver> {
  const { default: pg } = await import('pg');
  // Vaqtlar (bigint) va yig'indilar JS soni bo'lib keladi.
  pg.types.setTypeParser(20, Number); pg.types.setTypeParser(1700, Number);
  const pool = new pg.Pool({ connectionString: url, max: 10, idleTimeoutMillis: 60_000, connectionTimeoutMillis: 5000, statement_timeout: 15_000 });
  pool.on('error', (e) => console.error('Baza aloqasi:', e.message));
  for (let i = 1; ; i++) {
    try { await pool.query('SELECT 1'); break; } catch (e) { if (i >= 15) throw e; console.error(`Baza hali tayyor emas (${i}): ${(e as Error).message}`); await pause(2000); }
  }
  // Bitta bazada dasturning bitta nusxasi ishlaydi: o'yinlar xotirada yuradi, ikkita nusxa bir-birini buzardi.
  const guard = new pg.Client({ connectionString: url, keepAlive: true });
  await guard.connect();
  for (let i = 1; !(await guard.query('SELECT pg_try_advisory_lock(727001) ok')).rows[0].ok; i++) {
    if (i >= 10) throw new Error('Shu bazada dasturning boshqa nusxasi ishlab turibdi.');
    await pause(1000);
  }
  let closing = false;
  guard.on('error', () => { if (!closing) { console.error('Baza bilan aloqa uzildi, dastur qayta ishga tushadi.'); process.exit(1); } });
  const names = new Map<string, string>();
  const wrap = (c: { query(q: object): Promise<any> }): Conn => ({
    query: async (text, values) => {
      let name = names.get(text);
      if (!name) names.set(text, (name = `q${names.size}`));
      const r = await c.query({ name, text, values });
      return { rows: r.rows, n: r.rowCount ?? 0 };
    },
  });
  return {
    ...wrap(pool),
    exec: (sql) => pool.query(sql),
    begin: async (f) => {
      const c = await pool.connect();
      let broken: Error | undefined;
      try {
        await c.query('BEGIN');
        const r = await f(wrap(c));
        await c.query('COMMIT');
        return r;
      } catch (e) { await c.query('ROLLBACK').catch((x) => { broken = x; }); throw e; } finally { c.release(broken); }
    },
    close: async () => { closing = true; await guard.end(); await pool.end(); },
  };
}
async function connectLocal(dir: string): Promise<Driver> {
  const { PGlite, types } = await import('@electric-sql/pglite');
  const memory = dir === ':memory:', lock = `${dir}.lock`;
  if (!memory) {
    mkdirSync(dir, { recursive: true });
    // Ikki dastur bitta papkaga yozsa baza buziladi.
    const old = (() => { try { return Number(readFileSync(lock, 'utf8')); } catch { return 0; } })();
    const alive = (() => { try { return old > 0 && old !== process.pid && process.kill(old, 0); } catch { return false; } })();
    if (alive) throw new Error(`Baza band (${dir}): dastur allaqachon ishlab turibdi.`);
    rmSync(lock, { force: true });
    const f = openSync(lock, 'wx'); writeSync(f, String(process.pid)); closeSync(f);
  }
  const pg = await PGlite.create({ dataDir: memory ? 'memory://' : dir, parsers: { [types.INT8]: Number, [types.NUMERIC]: Number } });
  const wrap = (c: { query(s: string, p: unknown[]): Promise<any> }): Conn => ({ query: async (s, p) => { const r = await c.query(s, p); return { rows: r.rows, n: r.affectedRows ?? 0 }; } });
  return {
    ...wrap(pg), exec: (s) => pg.exec(s),
    begin: (f) => pg.transaction((t) => f(wrap(t))) as any,
    close: async () => { await pg.close(); if (!memory) rmSync(lock, { force: true }); },
  };
}
const driver = await (config.databaseUrl ? connectServer(config.databaseUrl) : connectLocal(config.dataDir));

// --- So'rovlar
interface Scope { conn?: Conn; hooks?: (() => void)[]; locked?: boolean }
const scope = new AsyncLocalStorage<Scope>();
const numbered = new Map<string, string>();
/** Kodda "?" yoziladi, Postgres esa $1, $2 kutadi. Qo'shtirnoq ichidagi matnga tegilmaydi. */
const sqlOf = (s: string) => { let r = numbered.get(s); if (!r) { let i = 0; numbered.set(s, (r = s.replace(/'[^']*'|\?/g, (x) => (x === '?' ? `$${++i}` : x)))); } return r; };
const query = (sql: string, p: P[]) => (scope.getStore()?.conn ?? driver).query(sqlOf(sql), p);
export const all = async <T>(sql: string, ...p: P[]): Promise<T[]> => (await query(sql, p)).rows;
export const one = async <T>(sql: string, ...p: P[]): Promise<T | undefined> => (await query(sql, p)).rows[0];
/** O'zgargan qatorlar soni. */
export const run = async (sql: string, ...p: P[]): Promise<number> => (await query(sql, p)).n;
export const insert = async (sql: string, ...p: P[]): Promise<number> => (await query(`${sql} RETURNING id`, p)).rows[0].id;

/** Hammasi yoki hech biri. Ichma-ich chaqirilsa, bitta tranzaksiya bo'ladi. */
export async function tx<T>(f: () => Promise<T>): Promise<T> {
  const s = scope.getStore();
  if (s?.conn) return f();
  const hooks: (() => void)[] = [];
  const r = await driver.begin((conn) => scope.run({ conn, hooks, locked: s?.locked }, f));
  for (const h of hooks) h();
  return r;
}
/** Tranzaksiya saqlangandan keyin bajariladi (xabar, xotiradagi o'yin). Bekor bo'lsa, bajarilmaydi. */
export function after(f: () => void) {
  const h = scope.getStore()?.hooks;
  if (h) h.push(f); else f();
}
/** O'yin va musobaqa holatini o'zgartiradigan ishlar navbat bilan, bir-birini kesmay bajariladi. */
/** Joriy tranzaksiyaga bog'lanmagan mustaqil ish. */
export const detached = <T>(f: () => T): T => scope.exit(f);
let tail: Promise<unknown> = Promise.resolve();
export function serial<T>(f: () => Promise<T>): Promise<T> {
  if (scope.getStore()?.locked) return f();
  const r = tail.then(() => scope.run({ locked: true }, f));
  tail = r.catch(() => {});
  return r;
}

// --- Sxema
await driver.exec('CREATE TABLE IF NOT EXISTS schema_version (version INTEGER PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())');
{
  const at = (await one<{ v: number | null }>('SELECT max(version) v FROM schema_version'))!.v ?? 0;
  for (let v = at + 1; v <= MIGRATIONS.length; v++) await driver.exec(`BEGIN;\n${MIGRATIONS[v - 1]}\nINSERT INTO schema_version (version) VALUES (${v});\nCOMMIT;`);
}
export const closeDb = () => driver.close();

// --- Ko'p ishlatiladiganlar
export const getUser = (id: number) => one<User>('SELECT * FROM users WHERE id = ?', id);
export const userByTg = (tg: number) => one<User>('SELECT * FROM users WHERE tg_id = ?', tg);
export const upsertTg = async (tg: number, username: string | null): Promise<User> => (await one<User>(
  'INSERT INTO users (tg_id, username, created_at) VALUES (?, ?, ?) ON CONFLICT (tg_id) DO UPDATE SET username = excluded.username RETURNING *', tg, username, Date.now()))!;

// Sozlamalar kam o'zgaradi va hamma joyda o'qiladi: xotirada turadi.
const settings = new Map((await all<{ key: string; value: string }>("SELECT key, value FROM settings")).map((r) => [r.key, r.value]));
export const getSetting = (k: string, d = '') => settings.get(k) ?? d;
export async function setSetting(k: string, v: string) {
  await run('INSERT INTO settings VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', k, v);
  settings.set(k, v);
}
/** Sozlamadagi ro'yxat: har qatorda "Fakultet: yo'nalish 1; yo'nalish 2". Nuqtali vergul bo'lmasa, vergul ajratadi. */
export function faculties(): { name: string; directions: string[] }[] {
  return getSetting('faculties').split('\n').map((l) => {
    const i = l.indexOf(':');
    const name = (i < 0 ? l : l.slice(0, i)).trim();
    return { name, directions: i < 0 ? [] : l.slice(i + 1).split(l.includes(';') ? ';' : ',').map((s) => s.trim()).filter(Boolean) };
  }).filter((f) => f.name);
}
