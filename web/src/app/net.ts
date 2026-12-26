import { io, type Socket } from 'socket.io-client';
export class ApiError extends Error { code: string; constructor(c: string) { super(c); this.code = c; } }
// sessionStorage: har bir brauzer oynasi alohida talaba bo'la oladi (sinashga qulay).
let token = sessionStorage.getItem('token') ?? '';
export async function api<T = any>(path: string, body?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch('/api' + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch { throw new ApiError('network'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(d.error ?? 'server');
  return d;
}
export async function login(body: object) {
  token = '';
  token = (await api<{ token: string }>('/auth', body)).token;
  sessionStorage.setItem('token', token);
}
export const hasToken = () => !!token;
export const forget = () => { token = ''; sessionStorage.removeItem('token'); };
export let socket: Socket;
export const connect = () => (socket ??= io({ auth: (cb) => cb({ token }) }));
export async function call<T = any>(ev: string, data: object = {}): Promise<T> {
  let r: any;
  try { r = await socket.timeout(8000).emitWithAck(ev, data); } catch { throw new ApiError('network'); }
  if (!r.ok) throw new ApiError(r.error);
  return r.data;
}
export const tg = (window as any).Telegram?.WebApp;
/** Telegram ichida ochilganmi va versiyasi yetarlimi. */
export const inTelegram = (v = '6.0') => !!tg?.initData && !!tg.isVersionAtLeast?.(v);
export const haptic = () => { try { tg?.HapticFeedback?.impactOccurred('light'); } catch { /* eski versiya */ } };
