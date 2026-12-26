import { createContext, useCallback, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { TournamentView } from '../../../server/tournaments.ts';
import { Bracket, Podium } from '../Bracket.tsx';
import { Doodle } from '../Hash.tsx';
import { Mark } from '../Mark.tsx';
import { leftText } from '../../../shared/left.ts';

const ERR: Record<string, string> = {
  bad_login: "Login yoki parol noto'g'ri, yoki havola eskirgan.", too_many: "Juda ko'p urinish. 15 daqiqadan keyin qayta kiring.", network: 'Serverga ulanib bo\'lmadi.',
  bad_title: "Nom 3 tadan 80 tagacha belgi bo'lsin.", bad_date: "Boshlanish vaqti kelajakda bo'lsin.", bad_max: "Ishtirokchilar soni 2 dan 2048 gacha bo'lsin.", bad_join: "Kutish vaqti 1 dan 60 daqiqagacha bo'lsin.",
  bad_name: "Ism va familiya kamida ikki so'z bo'lsin, faqat harflar.", bad_phone: "Telefon raqami noto'g'ri. Masalan: +998901234567", bad_request: "Hamma maydonni to'g'ri to'ldiring.",
  tour_full: "Joy yetmaydi: ishtirokchilar chegarasi kichik.", few_players: 'Boshlash uchun kamida 2 ishtirokchi kerak.', tour_closed: "Musobaqaning hozirgi holatida bu amalni bajarib bo'lmaydi.", next_started: "Keyingi bosqich boshlangan, g'olibni o'zgartirib bo'lmaydi.", use_bracket: "Musobaqa o'yinida g'olibni setkadan belgilang.", few_confirmed: "Hali 2 kishi ham tasdiqlamagan. Tasdiqlamaganlarni ham qo'shib boshlashingiz mumkin.", no_bot: 'Bot ulanmagan. .env fayliga BOT_TOKEN yozing.', not_found: 'Topilmadi.', not_admin: "Siz admin emassiz. Botga /id yozib, raqamingizni bosh adminga bering.",
};
class Fail extends Error {}
const tg = (window as any).Telegram?.WebApp;
const inTg = !!tg?.initData;
let token = '';
async function api<T = any>(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST'): Promise<T> {
  let r: Response;
  try { r = await fetch('/api/admin' + path, { method, headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }); } catch { throw new Fail('network'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Fail(d.error ?? 'server');
  return d;
}
const date = (ms: number) => new Intl.DateTimeFormat('ru-RU', { timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(ms).replace(',', '');
const GAME: Record<string, string> = { classic: 'Klassik 3×3' };
const KIND: Record<string, string> = { casual: 'Oddiy', tournament: 'Musobaqa' };
const ST: Record<string, string> = { open: 'Ochiq', running: "O'ynalmoqda", finished: 'Tugagan', cancelled: 'Bekor qilingan' };
const WHY: Record<string, string> = { line: "chiziq to'ldi", full: "katak qolmadi", time: 'vaqt tugadi', resign: "taslim bo'ldi", agreed: 'kelishuv', noshow: 'kelmadi', admin: 'admin qarori' };
const roundName = (r: number, count: number) => (count === 1 ? 'Final' : count === 2 ? 'Yarim final' : `${r}-bosqich`);

const Ui = createContext<{ say: (m: string, bad?: boolean) => void; fail: (e: unknown) => void }>(null!);
const useUi = () => useContext(Ui);
/** Ma'lumotni yuklaydi va har bir necha soniyada yangilab turadi. */
function useLoad<T>(path: string, every = 0) {
  const { fail } = useUi();
  const [d, setD] = useState<T | null>(null);
  const seq = useRef(0);
  const load = useCallback(async () => {
    const n = ++seq.current;
    try { const r = await api<T>(path); if (n === seq.current) setD(r); } catch (e) { fail(e); }
  }, [path]);
  useEffect(() => {
    void load();
    if (!every) return;
    const i = setInterval(() => { if (!document.hidden) void load(); }, every);
    return () => clearInterval(i);
  }, [load, every]);
  return [d, load] as const;
}
function Dialog({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const r = useRef<HTMLDialogElement>(null);
  useEffect(() => { r.current?.showModal(); }, []);
  return <dialog ref={r} onClose={close} onClick={(e) => e.target === r.current && close()}><div className="dlg"><div className="row"><h2 className="grow">{title}</h2><button className="x" aria-label="Yopish" onClick={close}>✕</button></div>{children}</div></dialog>;
}
/** Brauzerda faylni yuklaydi, Telegram ichida esa bot chatiga yuboradi. */
function Excel({ path, label = 'Excel' }: { path: string; label?: string }) {
  const { say, fail } = useUi();
  const [busy, setBusy] = useState(false);
  if (!inTg) return <a className="btn" href={`/api/admin${path}`}>{label}</a>;
  return <button className="btn" disabled={busy} onClick={() => { setBusy(true); api(path, {}).then(() => say('Excel bot chatingizga yuborildi')).catch(fail).finally(() => setBusy(false)); }}>{label}</button>;
}
const Field = ({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) => <label className="field"><span>{label}</span>{children}{hint && <small className="soft">{hint}</small>}</label>;

const TABS: [string, string][] = [['home', 'Umumiy'], ['users', 'Talabalar'], ['tours', 'Musobaqalar'], ['games', "O'yinlar"], ['ask', 'Murojaatlar'], ['msg', 'Xabar yuborish'], ['set', 'Sozlamalar']];
const linkToken = /[#&]login=([\w-]+)/.exec(location.hash)?.[1];
if (linkToken) history.replaceState(null, '', '/admin');

/** Telegram o'z ma'lumotini ham # dan keyin yozadi: noma'lum manzil bosh sahifa hisoblanadi. */
const route = () => { const h = location.hash.slice(1); return TABS.some(([k]) => k === h.split('/')[0]) ? h : 'home'; };

export function Admin() {
  const [auth, setAuth] = useState<boolean | null>(null);
  const [hash, setHash] = useState(route);
  const [toast, setToast] = useState<{ m: string; bad?: boolean } | null>(null);
  const [err, setErr] = useState('');
  const once = useRef(false);
  const say = useCallback((m: string, bad?: boolean) => setToast({ m, bad }), []);
  const fail = useCallback((e: unknown) => {
    const c = e instanceof Fail ? e.message : 'server';
    if (c === 'auth') return setAuth(false);
    say(ERR[c] ?? 'Xatolik yuz berdi. Qayta urinib ko\'ring.', true);
  }, []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 4500); return () => clearTimeout(t); }, [toast]);
  useEffect(() => {
    const f = () => setHash(route());
    addEventListener('hashchange', f);
    if (!once.current) {
      once.current = true;
      (async () => {
        if (inTg) await api('/login', { initData: tg.initData }).then((r) => { token = r.token; }).catch((e) => setErr(ERR[e.message] ?? ''));
        else if (linkToken) await api('/login', { link: linkToken }).catch((e) => setErr(ERR[e.message] ?? ''));
        await api('/stats').then(() => { setErr(''); setAuth(true); }).catch(() => setAuth(false));
      })();
    }
    return () => removeEventListener('hashchange', f);
  }, []);
  const login = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    try { await api('/login', { user: f.get('user'), password: f.get('password') }); setErr(''); setAuth(true); } catch (x) { setErr(ERR[(x as Error).message] ?? ERR.network); }
  };
  // Telegram'ning "Orqaga" tugmasi: ichki sahifadan ro'yxatga, bo'limdan bosh sahifaga.
  useEffect(() => {
    if (!inTg || !tg.isVersionAtLeast('6.1')) return;
    const up = () => { const [t, i] = hash.split('/'); if (t === 'home') location.href = '/'; else location.hash = i ? t : 'home'; };
    tg.BackButton.onClick(up); tg.BackButton.show();
    return () => tg.BackButton.offClick(up);
  }, [hash]);
  useEffect(() => { document.querySelector('aside [aria-current]')?.scrollIntoView({ inline: 'center', block: 'nearest' }); scrollTo(0, 0); }, [hash, auth]);
  if (auth === null) return <p className="boot">Yuklanmoqda</p>;
  if (!auth && inTg) return <div className="login card"><Doodle /><h1>Admin panel</h1><p className="err" role="alert">{err || 'Kirish vaqti tugadi.'}</p><button className="btn primary" onClick={() => location.reload()}>Qayta urinish</button><a className="btn" href="/">O'yinga qaytish</a></div>;
  if (!auth) return (
    <><form className="login card" onSubmit={login}>
      <Doodle /><h1>Admin panel</h1>
      <Field label="Login"><input name="user" autoComplete="username" required defaultValue="admin" /></Field>
      <Field label="Parol"><input name="password" type="password" autoComplete="current-password" required autoFocus /></Field>
      {err && <p className="err" role="alert">{err}</p>}<button className="btn primary">Kirish</button>
    </form></>
  );
  const [tab, id] = hash.split('/');
  return (
    <Ui.Provider value={{ say, fail }}>
      <div className="shell">
        <aside><b className="brand"><img src="/mark.svg" width="30" alt="" /> X va O</b>
          <nav>{TABS.map(([k, s]) => <a key={k} href={`#${k}`} aria-current={tab === k ? 'page' : undefined}>{s}</a>)}</nav>
          <Doodle />
          {inTg ? <a href="/" className="out">O'yinga qaytish</a> : <button className="out" onClick={() => api('/logout', {}).finally(() => setAuth(false))}>Chiqish</button>}</aside>
        <main>{tab === 'users' ? <Users /> : tab === 'tours' ? (Number(id) ? <TourPage id={Number(id)} /> : <Tours />) : tab === 'games' ? <Games /> : tab === 'ask' ? <Asks /> : tab === 'msg' ? <Msg /> : tab === 'set' ? <Settings /> : <Home />}</main>
      </div>
      {toast && <div className={`toast${toast.bad ? ' bad' : ''}`} role="alert">{toast.m}</div>}
    </Ui.Provider>
  );
}

function Home() {
  const [d] = useLoad<any>('/stats', 5000);
  if (!d) return <h1>Umumiy</h1>;
  const closed = d.closeAt > 0 && Date.now() >= d.closeAt;
  const max = Math.max(1, ...d.byFaculty.map((f: any) => f.n));
  return (
    <>
      <h1>Umumiy</h1>
      {!d.bot && <p className="warn">Telegram bot ulanmagan. <code>.env</code> fayliga BOT_TOKEN yozib, dasturni qayta ishga tushiring.</p>}
      <div className="note row wrap"><span className="grow num">{!d.closeAt ? "Ro'yxat muddatsiz ochiq." : closed ? <><b>Ro'yxat yopilgan</b>: {date(d.closeAt - 60_000)}</> : <>Ro'yxat <b>{date(d.closeAt - 60_000)}</b> gacha ochiq, {leftText(d.closeAt - Date.now(), 'uz')} qoldi</>}</span><a href="#set">Muddatni o'zgartirish</a></div>
      {!!d.questions && <div className="note row wrap"><span className="grow">Javob kutayotgan murojaatlar: <b>{d.questions}</b></span><a href="#ask">Javob berish</a></div>}
      <section className="card"><div className="row"><h2 className="grow">Musobaqa</h2><a href="#tours">Hammasi</a></div>
        {d.tours.length ? <ul className="plain">{d.tours.map((t: any) => <li key={t.id}><a className="go" href={`#tours/${t.id}`}><span className="grow"><b>{t.title}</b><br /><span className="soft small num">{t.status === 'running' ? `${t.round}-bosqich, ${t.still} kishi qoldi` : `${date(t.starts_at)}, ${t.players} kishi${t.checkin ? `, ${t.yes} tasi tasdiqladi` : ''}`}</span></span><Tag s={t.status} /></a></li>)}</ul>
          : <><p className="soft">Ochiq musobaqa yo'q. Ochsangiz, ro'yxatdan o'tgan hamma setkaga o'zi tushadi.</p><a className="btn primary first" href="#tours/new">Musobaqa ochish</a></>}</section>
      <dl className="stats num">{[["Ro'yxatdan o'tgan", d.students], ['So\'nggi 24 soatda', `+${d.today}`], ["Ro'yxatni tugatmagan", d.unfinished], ["Hozir o'ynalayotgan", d.live], ['Tugagan o\'yinlar', d.games], ['Faol musobaqalar', d.tournaments]].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <div className="cols">
        <section className="card"><h2>Oxirgi ro'yxatdan o'tganlar</h2>
          {d.recent.length ? <ul className="plain">{d.recent.map((u: any) => <li key={u.id}><span className="grow"><b>{u.name}</b><br /><span className="soft small">{u.faculty}, {u.course}-kurs, {u.grp}</span></span><span className="soft small num">{date(u.registered_at)}</span></li>)}</ul> : <p className="soft">Hali hech kim ro'yxatdan o'tmagan.</p>}</section>
        <section className="card"><h2>Fakultetlar bo'yicha</h2>
          {d.byFaculty.length ? <ul className="plain bars">{d.byFaculty.map((f: any) => <li key={f.faculty}><span>{f.faculty}</span><b className="num">{f.n}</b><i style={{ width: `${(f.n / max) * 100}%` }} /></li>)}</ul> : <p className="soft">Ma'lumot yo'q.</p>}</section>
      </div>
    </>
  );
}

function Users() {
  const { say, fail } = useUi();
  const [f, setF] = useState({ q: '', faculty: '', course: '' });
  const [page, setPage] = useState(0);
  const [edit, setEdit] = useState<any>(null);
  const qs = new URLSearchParams(f).toString();
  const [d, load] = useLoad<any>(`/users?${qs}&page=${page}`, 10000);
  const set = (x: Partial<typeof f>) => { setF({ ...f, ...x }); setPage(0); };
  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    try { await api(`/users/${edit.id}`, Object.fromEntries(new FormData(e.currentTarget)), 'PUT'); setEdit(null); say('Saqlandi'); void load(); } catch (x) { fail(x); }
  };
  const block = async () => { try { await api(`/users/${edit.id}/block`, { blocked: !edit.blocked }); say(edit.blocked ? 'Blokdan chiqarildi' : 'Bloklandi'); setEdit(null); void load(); } catch (x) { fail(x); } };
  return (
    <>
      <div className="row wrap"><h1 className="grow">Talabalar {d && <span className="soft num">{d.total}</span>}</h1><Excel path={`/users.xlsx?${qs}`} label={inTg ? 'Excelni botga yuborish' : 'Excel yuklab olish'} /></div>
      <div className="row wrap filters">
        <input type="search" placeholder="Ism, telefon yoki guruh" aria-label="Qidirish" value={f.q} onChange={(e) => set({ q: e.target.value })} />
        <select aria-label="Fakultet" value={f.faculty} onChange={(e) => set({ faculty: e.target.value })}><option value="">Barcha fakultetlar</option>{d?.faculties.map((x: string) => <option key={x}>{x}</option>)}</select>
        <select aria-label="Kurs" value={f.course} onChange={(e) => set({ course: e.target.value })}><option value="">Barcha kurslar</option>{[1, 2, 3, 4, 5, 6].map((c) => <option key={c} value={c}>{c}-kurs</option>)}</select>
      </div>
      <div className="table cards"><table><thead><tr><th>Ism familiya</th><th>Fakultet</th><th>Yo'nalish</th><th>Guruh</th><th>Kurs</th><th>Telefon</th><th>Sana</th><th /></tr></thead>
        <tbody>{d?.rows.map((u: any) => <tr key={u.id} className={u.blocked ? 'blocked' : ''}><td><b>{u.name}</b>{!!u.blocked && <span className="tag hot">Bloklangan</span>}</td><td data-l="Fakultet">{u.faculty}</td><td data-l="Yo'nalish">{u.direction}</td><td data-l="Guruh" className="nw">{u.grp}</td><td data-l="Kurs" className="num">{u.course}</td><td data-l="Telefon" className="num nw"><a href={`tel:${u.phone}`}>{u.phone}</a></td><td data-l="Sana" className="num nw">{date(u.registered_at)}</td><td><button className="lnk" onClick={() => setEdit(u)}>Tahrirlash</button></td></tr>)}</tbody></table>
        {d && !d.rows.length && <p className="soft pad">Hech kim topilmadi.</p>}</div>
      {d && d.total > 50 && <div className="row"><button className="btn" disabled={!page} onClick={() => setPage(page - 1)}>Oldingi</button><span className="num">{page + 1} / {Math.ceil(d.total / 50)}</span><button className="btn" disabled={(page + 1) * 50 >= d.total} onClick={() => setPage(page + 1)}>Keyingi</button></div>}
      {edit && <Dialog title="Talaba ma'lumotlari" close={() => setEdit(null)}><form className="form" onSubmit={save}>
        <Field label="Ism familiya"><input name="name" defaultValue={edit.name} required /></Field><Field label="Fakultet"><input name="faculty" defaultValue={edit.faculty} required /></Field><Field label="Yo'nalish"><input name="direction" defaultValue={edit.direction} required /></Field>
        <div className="two"><Field label="Guruh"><input name="grp" defaultValue={edit.grp} required /></Field><Field label="Kurs"><input name="course" type="number" min="1" max="6" defaultValue={edit.course} required /></Field></div>
        <Field label="Telefon"><input name="phone" defaultValue={edit.phone} required /></Field>{edit.username && <p className="soft small">Telegram: @{edit.username}</p>}
        <div className="row"><button className="btn primary grow">Saqlash</button><button type="button" className="btn danger" onClick={block}>{edit.blocked ? 'Blokdan chiqarish' : 'Bloklash'}</button></div></form></Dialog>}
    </>
  );
}

const Tag = ({ s }: { s: string }) => <span className={`tag ${s === 'running' ? 'hot' : s === 'open' ? '' : 'off'}`}>{ST[s]}</span>;
function Tours() {
  const { say, fail } = useUi();
  const [l, load] = useLoad<any[]>('/tournaments', 5000);
  const [add, setAdd] = useState(location.hash === '#tours/new');
  const busy = useRef(false);
  const soon = new Date(Date.now() + 5 * 3600_000 + 3600_000).toISOString().slice(0, 16);
  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy.current) return;
    busy.current = true;
    const f = new FormData(e.currentTarget);
    try { const r = await api('/tournaments', { ...Object.fromEntries(f), announce: f.has('announce'), autoStart: f.has('autoStart') }); setAdd(false); say("Musobaqa ochildi"); void load(); location.hash = `tours/${r.id}`; } catch (x) { fail(x); } finally { busy.current = false; }
  };
  return (
    <>
      <div className="row"><h1 className="grow">Musobaqalar</h1><button className="btn primary" onClick={() => setAdd(true)}>Musobaqa ochish</button></div>
      {l && !l.length && <p className="soft">Hali musobaqa yo'q. Birinchisini oching, talabalarga bot orqali xabar boradi.</p>}
      {!!l?.length && <div className="table cards"><table><thead><tr><th>Nomi</th><th>O'yin</th><th>Boshlanishi</th><th>Ishtirokchilar</th><th>Holat</th><th>G'olib</th></tr></thead><tbody>{l.map((t) => <tr key={t.id}><td><a href={`#tours/${t.id}`}><b>{t.title}</b></a></td><td data-l="O'yin">{GAME[t.game]}, {t.minutes} daq</td><td data-l="Boshlanishi" className="num">{date(t.starts_at)}</td><td data-l="Ishtirokchilar" className="num">{t.players}{t.max_players < 2048 && ` / ${t.max_players}`}</td><td data-l="Holat"><Tag s={t.status} /></td><td data-l="G'olib">{t.winner ?? '—'}</td></tr>)}</tbody></table></div>}
      {add && <Dialog title="Yangi musobaqa" close={() => { setAdd(false); if (location.hash === '#tours/new') location.hash = 'tours'; }}><form className="form" onSubmit={save}>
        <Field label="Nomi"><input name="title" required minLength={3} maxLength={80} placeholder="Yangi yil kubogi" /></Field>
        <div className="one"><Field label="O'yinchiga vaqt"><select name="minutes" defaultValue="3">{[1, 3, 5, 10].map((m) => <option key={m} value={m}>{m} daqiqa</option>)}</select></Field></div>
        <Field label="Boshlanishi (Toshkent vaqti)" hint="Vaqti kelganda sizga xabar boradi, musobaqani o'zingiz boshlaysiz."><input name="starts" type="datetime-local" required defaultValue={soon} /></Field>
        <div className="two"><Field label="Ko'pi bilan ishtirokchi" hint="Bo'sh qoldirsangiz, cheklanmaydi"><input name="maxPlayers" type="number" min="2" max="2048" placeholder="Cheklanmagan" /></Field><Field label="Kutish, daqiqa"><input name="joinMinutes" type="number" min="1" max="60" defaultValue="5" required /></Field></div>
        <p className="soft small">Olimpiya tizimi: yutqazgan chiqib ketadi. Kutish vaqtida kirmagan o'yinchi yutqazgan hisoblanadi.</p>
        <label className="chk"><input type="checkbox" name="autoStart" /> Belgilangan vaqtda o'zi boshlansin</label>
        <label className="chk"><input type="checkbox" name="announce" defaultChecked /> Barcha talabalarga xabar yuborish</label>
        <button className="btn primary">Ochish</button></form></Dialog>}
    </>
  );
}
function TourPage({ id }: { id: number }) {
  const { say, fail } = useUi();
  const [t, load] = useLoad<TournamentView>(`/tournaments/${id}`, 3000);
  const [ask, setAsk] = useState<'start' | 'cancel' | 'all' | 'checkin' | 'time' | null>(null);
  const [m, setM] = useState<TournamentView['matches'][0] | null>(null);
  const every = useRef<HTMLInputElement>(null);
  const [out, setOut] = useState<TournamentView['players'][0] | null>(null);
  const [games] = useLoad<any>('/games', 4000);
  if (!t) return null;
  const act = async (p: string, body: object, msg: string) => { try { await api(p, body); say(msg); } catch (x) { fail(x); } setAsk(null); setM(null); setOut(null); void load(); };
  const now = (games?.live ?? []).filter((g: any) => g.tournament?.id === id);
  const total = Math.max(0, ...t.matches.map((x) => x.round));
  return (
    <>
      <a href="#tours">← Musobaqalar</a>
      <div className="row wrap"><h1>{t.title}</h1><Tag s={t.status} /><span className="grow" />
        {t.status === 'open' && <button className="btn" onClick={() => setAsk('all')}>Hammani qo'shish</button>}
        {t.status === 'open' && <button className="btn" onClick={() => setAsk('time')}>Vaqtni o'zgartirish</button>}
        {t.status === 'open' && <button className="btn" onClick={() => setAsk('checkin')}>Tasdiq so'rash</button>}
        {t.status === 'open' && <button className="btn primary" onClick={() => setAsk('start')}>Boshlash</button>}
        {(t.status === 'open' || t.status === 'running') && <button className="btn danger" onClick={() => setAsk('cancel')}>Bekor qilish</button>}
        <Excel path={`/tournaments/${id}/export.xlsx`} /></div>
      <p className="soft num">{GAME[t.game]}, {t.minutes} daqiqa. Boshlanishi: {date(t.starts_at)}. Kutish: {t.join_minutes} daqiqa.{t.status === 'open' && (t.checkin ? <> Qatnashishini tasdiqlagan: <b>{t.yes} / {t.players.length}</b>.</> : ' Boshlanishiga 3 soat qolganda qatnashish tasdig\'i so\'raladi.')}</p>
      <Podium players={t.players} />
      {!!now.length && <section className="card"><h2>Hozirgi o'yinlar <span className="soft num">{now.length}</span></h2><ul className="plain">{now.map((g: any) => <Live key={g.id} g={g} />)}</ul></section>}
      {total > 0 && <section className="card"><h2>{t.status === 'open' ? 'Dastlabki setka' : 'Setka'}</h2>{t.status === 'open' && <p className="soft small">{t.published ? 'Talabalarga ochilgan. Juftliklar endi o\'zgarmaydi, faqat kimdir voz kechsa, raqibi almashadi.' : <>Faqat adminlar ko'radi. Talabalarga <b className="num">{date(t.opensAt)}</b> da ochiladi. Yangi talaba qo'shilsa, u tasodifiy o'ringa o'tiradi va bitta-ikkita juftlik almashadi.</>}</p>}{t.status === 'running' && <p className="soft small">G'olibni qo'lda belgilash uchun juftlikni bosing.</p>}
        <Bracket matches={t.matches} names={roundName} live="O'ynalmoqda" bye="Raqibsiz o'tdi" third="3-o'rin uchun" noshow="Kelmadi" alone="Hozircha juftsiz" onMatch={setM} canOpen={(x) => t.status === 'running' && !!x.p1 && !!x.p2 && (x.status === 'live' || (x.status === 'done' && x.round === total))} /></section>}
      <section className="card"><h2>Ishtirokchilar <span className="soft num">{t.players.length}{t.max_players < 2048 && ` / ${t.max_players}`}</span></h2>
        {!t.players.length ? <p className="soft">Hali hech kim yozilmagan.</p> : <div className="table flat cards"><table><thead><tr><th>#</th><th>Ism familiya</th><th>Fakultet</th><th>Guruh</th><th>Kurs</th><th>Holat</th></tr></thead><tbody>{t.players.map((p, i) => <tr key={p.id}><td className="num soft no">{i + 1}</td><td><b>{p.name}</b></td><td data-l="Fakultet">{p.faculty}</td><td data-l="Guruh">{p.grp}</td><td data-l="Kurs">{p.course}</td><td data-l="Holat">{t.status === 'open' ? <>{!!t.checkin && <span className={p.confirmed ? 'good' : 'soft'}>{p.confirmed ? 'Tasdiqladi. ' : 'Javob yo\'q. '}</span>}<button className="lnk" onClick={() => setOut(p)}>Chiqarish</button></> : p.place ? <b>{['🥇', '🥈', '🥉'][p.place - 1]} {p.place}-o'rin</b> : p.status === 'in' ? <b className="good">Davom etmoqda</b> : <span className="soft">{p.out_round === 0 ? 'Tasdiqlamagan' : 'Chiqdi'}{p.out_round ? `: ${roundName(p.out_round, t.matches.filter((x) => x.round === p.out_round && !x.third).length)}` : ''}</span>}</td></tr>)}</tbody></table></div>}</section>
      {out && <Dialog title="Musobaqadan chiqarilsinmi?" close={() => setOut(null)}><p><b>{out.name}</b> setkadan tushadi, o'rniga juftlik qayta tuziladi. Keyin o'zi yana yozilishi mumkin.</p><div className="row"><button className="btn danger grow" onClick={() => act(`/tournaments/${id}/remove`, { user: out.id }, 'Musobaqadan chiqarildi')}>Chiqarish</button><button className="btn" onClick={() => setOut(null)}>Yopish</button></div></Dialog>}
      {ask === 'all' && <Dialog title="Hamma qo'shilsinmi?" close={() => setAsk(null)}><p>Ro'yxatdan o'tgan barcha talabalar ishtirokchi bo'ladi. Boshlanganda kelmaganlar yutqazgan hisoblanadi.</p><div className="row"><button className="btn primary grow" onClick={() => act(`/tournaments/${id}/all`, {}, "Barcha talabalar qo'shildi")}>Qo'shish</button><button className="btn" onClick={() => setAsk(null)}>Yopish</button></div></Dialog>}
      {ask === 'time' && <Dialog title="Yangi vaqt" close={() => setAsk(null)}><form className="form" onSubmit={(e) => { e.preventDefault(); void act(`/tournaments/${id}/time`, { starts: new FormData(e.currentTarget).get('starts') }, "Vaqt o'zgartirildi"); }}>
        <Field label="Boshlanishi (Toshkent vaqti)" hint="Ishtirokchilarga xabar boradi, qatnashish tasdig'i yangi vaqtga qarab qaytadan so'raladi."><input name="starts" type="datetime-local" required defaultValue={new Date(t.starts_at + 5 * 3600_000).toISOString().slice(0, 16)} /></Field><button className="btn primary">Saqlash</button></form></Dialog>}
      {ask === 'checkin' && <Dialog title="Tasdiq so'ralsinmi?" close={() => setAsk(null)}><p>Hali tasdiqlamagan ishtirokchilarga botda "Qatnashasizmi?" degan xabar boradi. Boshlaganingizda javob bermaganlar qur'aga tushmaydi.</p><div className="row"><button className="btn primary grow" onClick={() => act(`/tournaments/${id}/checkin`, {}, 'Xabar yuborilmoqda')}>Yuborish</button><button className="btn" onClick={() => setAsk(null)}>Yopish</button></div></Dialog>}
      {(ask === 'start' || ask === 'cancel') && <Dialog title={ask === 'start' ? 'Musobaqa hozir boshlansinmi?' : 'Musobaqa bekor qilinsinmi?'} close={() => setAsk(null)}><p>{ask === 'start' ? `${t.checkin ? t.yes : t.players.length} ishtirokchi juftlarga ajratiladi. Yangi ishtirokchi qo'shilmaydi.` : "O'yinlar to'xtaydi va ishtirokchilarga xabar boradi. Buni qaytarib bo'lmaydi."}</p>
        {ask === 'start' && !!t.busy && <p className="warn">{t.busy} kishi hozir boshqa musobaqada o'ynayapti. U tugaguncha kutgan yaxshi.</p>}
        {ask === 'start' && !!t.checkin && <label className="chk"><input type="checkbox" ref={every} /> Tasdiqlamaganlar ham qatnashsin (jami {t.players.length})</label>}
        <div className="row"><button className={`btn grow ${ask === 'start' ? 'primary' : 'danger'}`} onClick={() => act(`/tournaments/${id}/${ask}`, { everyone: !!every.current?.checked }, ask === 'start' ? 'Musobaqa boshlandi' : 'Musobaqa bekor qilindi')}>{ask === 'start' ? 'Boshlash' : 'Bekor qilish'}</button><button className="btn" onClick={() => setAsk(null)}>Yopish</button></div></Dialog>}
      {m && <Dialog title="Kim o'tadi?" close={() => setM(null)}><p className="soft">{m.status === 'live' ? "Hozirgi o'yin to'xtatiladi." : 'Natija o\'zgartiriladi.'} {m.third ? '' : "Yutqazgan keyingi bosqichga o'tmaydi."}</p>
        <div className="form">{[m.p1!, m.p2!].map((p) => <button key={p.id} className="btn" disabled={m.winner === p.id} onClick={() => act(`/matches/${m.id}/winner`, { user: p.id }, `O'tdi: ${p.name}`)}>{p.name}{m.winner === p.id ? " (hozirgi g'olib)" : ''}</button>)}</div></Dialog>}
    </>
  );
}
/** Ketayotgan o'yin: kim kirgani va navbat kimda ekani ko'rinadi. */
function Live({ g, children }: { g: any; children?: ReactNode }) {
  const wait = g.status === 'waiting', turn = g.moves.length % 2 ? 'b' : 'w';
  const who = (c: 'w' | 'b', p: any) => <span className="side"><Mark c={c} /><b>{p.name}</b>{wait ? <span className={g.joined[c] ? 'good small' : 'bad small'}>{g.joined[c] ? 'kirdi' : 'hali kirmadi'}</span> : turn === c && <span className="soft small">yuryapti</span>}</span>;
  return <li className="live"><span className="grow">{who('w', g.white)}{who('b', g.black)}<span className="soft small num">{wait ? `Kutish: ${Math.ceil(g.waitMs / 60_000)} daqiqa qoldi` : `${g.moves.length} ta yurish`}{g.armageddon ? ", hal qiluvchi o'yin" : ''}</span></span>{children}</li>;
}
function Games() {
  const { say, fail } = useUi();
  const [d, load] = useLoad<any>('/games', 3000);
  const [stop, setStop] = useState<any>(null);
  const doStop = async () => { try { await api(`/games/${stop.id}/stop`, {}); say("O'yin to'xtatildi"); } catch (e) { fail(e); } setStop(null); void load(); };
  return (
    <>
      <h1>O'yinlar</h1>
      <section className="card"><h2>Hozir o'ynalayotgan <span className="soft num">{d?.live.length ?? ''}</span></h2>{d?.live.length ? <ul className="plain">{d.live.map((g: any) => <Live key={g.id} g={g}>{g.tournament ? <a href={`#tours/${g.tournament.id}`}>{g.tournament.title}</a> : <button className="lnk" onClick={() => setStop(g)}>To'xtatish</button>}</Live>)}</ul> : <p className="soft">Hozir hech kim o'ynamayapti.</p>}</section>
      <section className="card"><h2>So'nggi natijalar</h2>{d?.recent.length ? <ul className="plain">{d.recent.map((g: any) => <li key={g.id}><span className="grow"><span className={g.winner === 'w' ? 'good b' : ''}>{g.white}</span> – <span className={g.winner === 'b' ? 'good b' : ''}>{g.black}</span><br /><span className="soft small">{GAME[g.game]}, {KIND[g.kind]}, {g.winner ? '' : g.reason === 'admin' ? '' : 'natijasiz, '}{WHY[g.reason]}</span></span><span className="soft small num">{date(g.ended_at)}</span></li>)}</ul> : <p className="soft">Hali tugagan o'yin yo'q.</p>}</section>
      {stop && <Dialog title="O'yin to'xtatilsinmi?" close={() => setStop(null)}><p>{stop.white.name} – {stop.black.name}. Natija hisoblanmaydi.</p><div className="row"><button className="btn danger grow" onClick={doStop}>To'xtatish</button><button className="btn" onClick={() => setStop(null)}>Yopish</button></div></Dialog>}
    </>
  );
}
function Msg() {
  const { say, fail } = useUi();
  const [text, setText] = useState('');
  const [ask, setAsk] = useState(false);
  const busy = useRef(false);
  const send = async () => { if (busy.current) return; busy.current = true; try { const r = await api('/broadcast', { text }); say(`Xabar ${r.sent} talabaga yuborilmoqda`); setText(''); } catch (e) { fail(e); } busy.current = false; setAsk(false); };
  return (
    <>
      <h1>Xabar yuborish</h1>
      <div className="card form narrow"><Field label="Barcha talabalarga xabar" hint={`${text.length} / 3500`}><textarea rows={7} maxLength={3500} value={text} onChange={(e) => setText(e.target.value)} /></Field><button className="btn primary" disabled={!text.trim()} onClick={() => setAsk(true)}>Yuborish</button></div>
      {ask && <Dialog title="Hammaga yuborilsinmi?" close={() => setAsk(false)}><p className="pre">{text}</p><div className="row"><button className="btn primary grow" onClick={send}>Yuborish</button><button className="btn" onClick={() => setAsk(false)}>Yopish</button></div></Dialog>}
    </>
  );
}
function Asks() {
  const { say, fail } = useUi();
  const [l, load] = useLoad<any[]>('/questions', 10000);
  const [to, setTo] = useState<any>(null);
  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    try { await api(`/questions/${to.id}`, { text: new FormData(e.currentTarget).get('text') }); setTo(null); say('Javob yuborildi'); void load(); } catch (x) { fail(x); }
  };
  return (
    <>
      <h1>Murojaatlar</h1>
      {l && !l.length && <p className="soft">Hali murojaat yo'q. Talabalar botdagi "Savol berish" tugmasi orqali yozadi.</p>}
      {!!l?.length && <section className="card"><ul className="plain">{l.map((q) => <li key={q.id}><span className="grow"><b>{q.name ?? "Ro'yxatdan o'tmagan"}</b> <span className="soft small">{[q.grp, q.phone, q.username && `@${q.username}`].filter(Boolean).join(', ')}</span><br /><span className="pre">{q.text}</span>{q.answer && <><br /><span className="good small">Javob: {q.answer}</span></>}</span><span className="soft small num">{date(q.created_at)}</span><button className={q.answer ? 'lnk' : 'btn primary'} onClick={() => setTo(q)}>{q.answer ? 'Yana yozish' : 'Javob berish'}</button></li>)}</ul></section>}
      {to && <Dialog title="Javob berish" close={() => setTo(null)}><p className="pre">{to.text}</p><form className="form" onSubmit={save}><Field label="Javobingiz"><textarea name="text" rows={5} maxLength={2000} required autoFocus /></Field><button className="btn primary">Yuborish</button></form></Dialog>}
    </>
  );
}
function Settings() {
  const { say, fail } = useUi();
  const [d] = useLoad<{ faculties: string; notify: boolean; closeAt: number }>('/settings');
  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    try { await api('/settings', { faculties: f.get('faculties'), notify: f.has('notify'), close: f.get('close') }, 'PUT'); say('Saqlandi'); } catch (x) { fail(x); }
  };
  return (
    <>
      <h1>Sozlamalar</h1>
      {d && <form className="card form narrow" onSubmit={save}>
        <Field label="Ro'yxatdan o'tishning oxirgi vaqti (Toshkent)" hint="Shu daqiqa tugagach forma yopiladi, sizga jami son va Excel boradi. Uzaytirish uchun keyinroq vaqt tanlang. Bo'sh qoldirsangiz, muddat bo'lmaydi."><input name="close" type="datetime-local" defaultValue={d.closeAt ? new Date(d.closeAt - 60_000 + 5 * 3600_000).toISOString().slice(0, 16) : ''} /></Field>
        <Field label="Fakultet va yo'nalishlar" hint="Har qatorga bitta fakultet, yo'nalishlar nuqtali vergul (;) bilan ajratiladi. Talaba shu ro'yxatdan tanlaydi. Yo'nalishi yo'q bo'lsa, &quot;Boshqa yo'nalish&quot;ni tanlab o'zi yozadi."><textarea name="faculties" rows={16} defaultValue={d.faculties} placeholder={"Iqtisodiyot: Marketing; Turizm\nTexnika: Arxitektura; Elektr energetikasi"} /></Field>
        <label className="chk"><input type="checkbox" name="notify" defaultChecked={d.notify} /> Adminlarga botda xabar berish (yangi talaba, kim o'tdi)</label>
        <button className="btn primary">Saqlash</button></form>}
    </>
  );
}
