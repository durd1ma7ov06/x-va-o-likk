import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, api, connect, forget, hasToken, login, socket, tg } from './net.ts';
import { errText, setLang, t, type Lang } from './i18n.ts';
import { Play, Profile, Tour, Tours } from './pages.tsx';
import { Game } from './Game.tsx';
import { Local } from './Local.tsx';
import { Register } from './Register.tsx';
import { Doodle } from '../Hash.tsx';
import { Sheet } from '../notebook.tsx';

const ICON = {
  play: 'M8 3h2v5h4V3h2v5h5v2h-5v4h5v2h-5v5h-2v-5h-4v5H8v-5H3v-2h5v-4H3V8h5zM10 10v4h4v-4z',
  tours: 'M6 3h12v2h4v3a5 5 0 0 1-4.6 5A6 6 0 0 1 13 16.9V19h4v2H7v-2h4v-2.1A6 6 0 0 1 6.6 13 5 5 0 0 1 2 8V5h4zm0 4H4v1a3 3 0 0 0 2 2.8zm12 0v3.8A3 3 0 0 0 20 8V7z',
  profile: 'M12 3a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9zM3.5 21c0-4.4 3.8-7 8.5-7s8.5 2.6 8.5 7z',
};

export type Route = { p: 'play' | 'tours' | 'profile' | 'local' } | { p: 'game' | 'tour'; id: number };
export interface Me {
  user: { id: number; name: string | null; lang: Lang; faculty: string; direction: string; grp: string; course: number; phone: string | null; since: number };
  admin: boolean; stats: { n: number; w: number; d: number }; online: number; waiting: { uid: number; game: string; minutes: number }[];
  active: { id: number; game: string; kind: string; status: string; opponent: string }[];
}
export interface Ctx { me: Me; bot: string; go: (r: Route) => void; fail: (e: unknown) => void; reload: () => void }

const q = new URLSearchParams(location.search);
const first: Route = Number(q.get('tour')) ? { p: 'tour', id: Number(q.get('tour')) } : q.get('tab') === 'tours' ? { p: 'tours' } : { p: 'play' };
// t.me/bot?startapp=t_5 kabi havola ham shu musobaqani ochadi.
const deep = /^t_(\d+)$/.exec(tg?.initDataUnsafe?.start_param ?? '')?.[1];
if (deep && first.p === 'play') Object.assign(first, { p: 'tour', id: Number(deep) });
const linkToken = /[#&]login=([\w-]+)/.exec(location.hash)?.[1];
if (linkToken) history.replaceState(null, '', location.pathname + location.search);
let booting: Promise<void> | null = null;
const boot = () => (booting ??= (async () => {
  if (tg?.initData) return login({ initData: tg.initData });
  if (linkToken) return login({ link: linkToken });
  if (!hasToken()) throw new ApiError('auth');
})());

export function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [stop, setStop] = useState<string | null>(null);
  const [cfg, setCfg] = useState({ bot: '', dev: false, v: '' });
  const [route, setRoute] = useState<Route>(first);
  const [toast, setToast] = useState('');
  const [off, setOff] = useState(false);
  const cur = useRef(route); cur.current = route;
  const ver = useRef(''); ver.current ||= cfg.v;

  const go = useCallback((r: Route) => { setRoute(r); window.scrollTo(0, 0); }, []);
  const fail = useCallback((e: unknown) => {
    const c = e instanceof ApiError ? e.code : 'other';
    if (c === 'auth') { forget(); booting = null; setStop('auth'); return; }
    setToast(errText(c));
  }, []);
  const reload = useCallback(() => { api<Me>('/me').then((m) => { setLang(m.user.lang); setMe(m); }).catch(fail); }, []);
  const enter = useCallback(async () => {
    try {
      await boot();
      const m = await api<Me>('/me');
      setLang(m.user.lang); setMe(m); setStop(null);
      connect();
      socket.on('connect', () => {
        setOff(false); reload();
        // Uzilish payti sayt yangilangan bo'lishi mumkin: o'yin ustida bo'lmasa, yangisini yuklaydi.
        api('/config').then((c) => { if (ver.current && c.v !== ver.current && !['game', 'local'].includes(cur.current.p)) location.reload(); }).catch(() => {});
      });
      socket.on('disconnect', () => setOff(true));
      socket.on('game:start', (g: { id: number }) => {
        reload();
        // Boshqa o'yin ketayotgan bo'lsa, uni yopib yubormaymiz.
        if (cur.current.p === 'game') { setTimeout(reload, 300); return; }
        go({ p: 'game', id: g.id });
      });
      socket.on('queue:changed', (waiting: Me['waiting']) => setMe((x) => x && { ...x, waiting }));
      socket.on('game:state', (s: { status: string }) => { if (s.status === 'finished') reload(); });
    } catch (e) { booting = null; const c = e instanceof ApiError ? e.code : 'other'; if (c === 'auth') forget(); setStop(c); }
  }, []);
  const once = useRef(false);
  useEffect(() => {
    if (once.current) return;
    once.current = true;
    tg?.ready?.(); tg?.expand?.(); try { tg?.disableVerticalSwipes?.(); } catch { /* eski versiya */ }
    const l = (tg?.initDataUnsafe?.user?.language_code ?? navigator.language).slice(0, 2);
    setLang(l === 'ru' || l === 'en' ? l : 'uz');
    api('/config').then(setCfg).catch(() => {});
    void enter();
  }, []);
  useEffect(() => { if (!toast) return; const x = setTimeout(() => setToast(''), 4000); return () => clearTimeout(x); }, [toast]);
  useEffect(() => { if (me && ['play', 'profile', 'tour'].includes(route.p)) reload(); }, [route]);

  if (stop) {
    if (stop === 'not_registered') return <Register onDone={() => { setStop(null); void enter(); }} />;
    const auth = stop === 'auth';
    return (
      <div className="reg tall">
        <Sheet className="reg-top"><Doodle /><h1>{auth ? t('authTitle') : errText(stop)}</h1>{auth && <p>{t('authText')}</p>}</Sheet>
        <div className="reg-body center">
        {auth && cfg.bot && <a className="btn primary" href={`https://t.me/${cfg.bot}`}>{t('openTg')}</a>}
        {!auth && <button className="btn primary" onClick={() => void enter()}>{t('retry')}</button>}
        {auth && cfg.dev && <><p className="soft">{t('demo')}</p><div className="row wrap mid">{[1, 2, 3, 4, 5, 6, 7, 8].map((i) => <button key={i} className="btn" onClick={() => { booting = login({ dev: i }); void enter(); }}>{i}</button>)}</div><button className="btn" onClick={() => { booting = login({ dev: 'new' }); void enter(); }}>{t('demoNew')}</button></>}
        </div>
      </div>
    );
  }
  if (!me) return <main className="wait full"><div className="spin" /></main>;
  const ctx: Ctx = { me, bot: cfg.bot, go, fail, reload };
  const tabs = ['play', 'tours', 'profile'] as const;
  const inGame = route.p === 'game' || route.p === 'local';
  const other = route.p === 'game' ? me.active.find((a) => a.kind === 'tournament' && a.id !== route.id) : null;
  return (
    <>
      {off && <div className="offline" role="status">{t('offline')}</div>}
      <main className={inGame ? 'ingame' : ''}>
        {other && <button className="panel row active" onClick={() => go({ p: 'game', id: other.id })}><b className="grow">{t('yourMatch')}</b><span className="tag hot">{t('enter')}</span></button>}
        {route.p === 'play' && <Play ctx={ctx} />}
        {route.p === 'tours' && <Tours ctx={ctx} />}
        {route.p === 'tour' && <Tour key={route.id} id={route.id} ctx={ctx} />}
        {route.p === 'profile' && <Profile ctx={ctx} />}
        {route.p === 'game' && <Game key={route.id} id={route.id} ctx={ctx} />}
        {route.p === 'local' && <Local ctx={ctx} />}
      </main>
      {!inGame && <nav>{tabs.map((p) => <button key={p} aria-current={route.p === p || (p === 'tours' && route.p === 'tour') ? 'page' : undefined} onClick={() => go({ p })}><svg viewBox="0 0 24 24" fillRule="evenodd" aria-hidden="true"><path d={ICON[p]} /></svg>{t(p)}</button>)}</nav>}
      {toast && <div className="toast" role="alert">{toast}</div>}
    </>
  );
}
