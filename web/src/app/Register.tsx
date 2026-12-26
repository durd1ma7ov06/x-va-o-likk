import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { GameKind } from '../../../shared/engine.ts';
import { Mark } from '../Mark.tsx';
import { firstName } from '../../../shared/left.ts';
import { ApiError, api, haptic, tg } from './net.ts';
import { Doodle } from '../Hash.tsx';
import { Sheet, Steps } from '../notebook.tsx';
import { date, errText, setLang, t, untilText, type Lang } from './i18n.ts';

interface Draft { name?: string; faculty?: string; direction?: string; grp?: string; course?: number; phone?: string }
interface Reg { lang: Lang | null; draft: Draft; next: string; faculties: { name: string; directions: string[] }[]; contact: boolean; done: boolean; closeAt: number; closed: boolean; now: number; tours: { title: string; game: GameKind; starts_at: number }[] }
const STEPS = ['lang', 'name', 'study', 'phone', 'check'] as const;
type Step = (typeof STEPS)[number] | 'done';
const STEP_OF: Record<string, Step> = { name: 'name', faculty: 'study', direction: 'study', grp: 'study', course: 'study', phone: 'phone', confirm: 'check' };
const LANGS: [Lang, string, string][] = [['uz', "O'zbekcha", 'Davom etish'], ['ru', 'Русский', 'Продолжить'], ['en', 'English', 'Continue']];

export const Art = () => <span className="art"><Mark c="w" /><Mark c="b" /></span>;
const pretty = (s: string) => { const d = s.replace(/\D/g, '').replace(/^998/, '').slice(0, 9); return [d.slice(0, 2), d.slice(2, 5), d.slice(5, 7), d.slice(7)].filter(Boolean).join(' '); };

export function Register({ onDone }: { onDone: () => void }) {
  const [reg, setReg] = useState<Reg | null>(null);
  const [d, setD] = useState<Draft>({});
  const [step, setStep] = useState<Step>('lang');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(false);
  const [now, setNow] = useState(() => Date.now()); // server vaqti: telefon soati noto'g'ri bo'lsa ham to'g'ri hisoblaydi
  const [own, setOwn] = useState(false); // ro'yxatda yo'q yo'nalishni o'zi yozadi
  const back = useRef<Step | null>(null); // "O'zgartirish"dan kirilgan bo'lsa, tekshirish oynasiga qaytadi
  const head = useRef<HTMLHeadingElement>(null);
  const go = (s: Step) => { setErr(''); setStep(s); window.scrollTo(0, 0); };
  const fail = (e: unknown) => setErr(errText(e instanceof ApiError ? e.code : 'other'));

  useEffect(() => { api<Reg>('/reg').then((r) => {
    if (r.done) return onDone();
    if (r.lang) setLang(r.lang);
    setReg(r); setD(r.draft); setNow(r.now);
    if (r.lang && Object.keys(r.draft).length) setStep(STEP_OF[r.next]);
  }).catch(fail); }, []);
  useEffect(() => {
    if (!reg?.closeAt || reg.closed) return;
    const gap = reg.now - Date.now(), id = setInterval(() => { const n = Date.now() + gap; setNow(n); if (n >= reg.closeAt) setReg({ ...reg, closed: true }); }, 10_000);
    return () => clearInterval(id);
  }, [reg]);
  useEffect(() => { if (step !== 'lang') head.current?.focus({ preventScroll: true }); }, [step]);
  // Raqam bot orqali keladi: kelguncha so'rab turamiz.
  useEffect(() => {
    if (!wait) return;
    let n = 0;
    const id = setInterval(() => {
      if (++n > 25) { setWait(false); setErr(t('phoneSlow')); return; }
      api<Reg>('/reg').then((r) => { if (r.draft.phone) { setD((x) => ({ ...x, phone: r.draft.phone })); setWait(false); next('phone'); } }).catch(() => {});
    }, 900);
    return () => clearInterval(id);
  }, [wait]);

  const next = (from: Step) => { haptic(); const to = back.current ?? STEPS[STEPS.indexOf(from as 'lang') + 1]; back.current = null; go(to); };
  const save = async (part: object, then: () => void) => {
    if (busy) return;
    setBusy(true); setErr('');
    try { await api('/reg', part); then(); } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const form = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const { own: typed, ...v } = Object.fromEntries(new FormData(e.currentTarget)) as Draft & { own?: string; last?: string; first?: string };
    if (v.last !== undefined) { v.name = `${v.last} ${v.first}`.trim().replace(/\s+/g, ' '); delete v.last; delete v.first; }
    if (typed !== undefined) v.direction = typed;
    if (step === 'study' && !d.course) return setErr(errText('bad_course'));
    const part = step === 'study' ? { ...v, course: d.course } : v;
    void save(part, () => { setD({ ...d, ...part }); next(step); });
  };
  const contact = () => {
    if (!tg?.requestContact || !tg.isVersionAtLeast?.('6.9')) return setErr(t('oldTg'));
    setErr('');
    tg.requestContact((ok: boolean) => { if (ok) setWait(true); else setErr(errText('bad_phone')); });
  };

  const at = step === 'done' ? 4 : STEPS.indexOf(step);
  const error = err && <p className="reg-err" role="alert">{err}</p>;
  const shell = (title: string, sub: string, body: ReactNode, tall = false) => (
    <div className={`reg${tall ? ' tall' : ''}`}>
      <Sheet className="reg-top">{!!at && !tall && <Steps at={at} total={4} />}{tall && <Doodle />}<h1 ref={head} tabIndex={-1}>{title}</h1><p>{sub}</p></Sheet>
      <div className="reg-body">{!!reg?.closeAt && !reg.closed && !['lang', 'done'].includes(step) && <p className="until num">{untilText(reg.closeAt, now)}</p>}{body}{tall && error}</div>
    </div>
  );
  const nav = (label = t('next'), off = false) => <div className="reg-foot">{error}<div className="reg-nav"><button type="button" className="btn" onClick={() => { back.current ? next(step) : go(STEPS[at - 1]); }}>{t('back')}</button><button className="btn primary grow" disabled={off || busy}>{label}</button></div></div>;
  if (!reg) return <main className="wait full">{err ? <><p>{err}</p><button className="btn primary" onClick={() => location.reload()}>{t('retry')}</button></> : <div className="spin" />}</main>;

  if (reg.closed && step !== 'done') return shell(t('closedT'), `${t('closedS')} ${date(reg.closeAt - 60_000)}`, (
    <div className="stack"><p>{t('closedAsk')}</p>{reg.tours.map((x) => <div key={x.title + x.game} className="in"><Art /><span className="grow"><b>{x.title}</b><br /><span className="small num">{t(x.game)}, {date(x.starts_at)}</span></span></div>)}
      {!!tg?.initData && <button className="btn primary tallbtn" onClick={() => tg.close()}>{t('closeApp')}</button>}</div>
  ), true);
  if (step === 'lang') return shell('X va O', 'Tilni tanlang. Выберите язык. Choose a language.', (
    <div className="stack">{LANGS.map(([l, name, sub]) => (
      <button key={l} className="lang" lang={l} disabled={busy} onClick={() => void save({ lang: l }, () => { setLang(l); next('lang'); })}><b>{name}</b><span className="soft small">{sub}</span></button>
    ))}</div>
  ), true);
  if (step === 'name') return shell(t('regName'), t('regNameSub'), (
    <form className="reg-form" onSubmit={form}><label className="fld"><span>{t('fLast')}</span><input name="last" defaultValue={d.name?.split(' ')[0]} autoComplete="family-name" autoCapitalize="words" placeholder="Karimov" maxLength={40} required /></label>
      <label className="fld"><span>{t('fFirst')}</span><input name="first" defaultValue={d.name?.split(' ').slice(1).join(' ')} autoComplete="given-name" autoCapitalize="words" placeholder="Aziz" maxLength={39} required /></label>{nav()}</form>
  ));
  if (step === 'study') {
    const dirs = reg.faculties.find((f) => f.name === d.faculty)?.directions ?? [];
    const custom = own || (!!d.direction && !!dirs.length && !dirs.includes(d.direction));
    return shell(t('regStudy'), t('regStudySub'), (
      <form className="reg-form" onSubmit={form}>
        <label className="fld"><span>{t('fFaculty')}</span>{reg.faculties.length
          ? <select name="faculty" value={d.faculty ?? ''} onChange={(e) => { setOwn(false); setD({ ...d, faculty: e.target.value, direction: undefined }); }} required><option value="" disabled>{t('choose')}</option>{reg.faculties.map((f) => <option key={f.name}>{f.name}</option>)}</select>
          : <input name="faculty" defaultValue={d.faculty} minLength={2} maxLength={80} required />}</label>
        <label className="fld"><span>{t('fDirection')}</span>{dirs.length
          ? <select key={d.faculty} name="direction" value={custom ? '*' : d.direction ?? ''} onChange={(e) => { const o = e.target.value === '*'; setOwn(o); setD({ ...d, direction: o ? undefined : e.target.value }); }} required><option value="" disabled>{t('choose')}</option>{dirs.map((x) => <option key={x}>{x}</option>)}<option value="*">{t('otherDir')}</option></select>
          : reg.faculties.length && !d.faculty ? <select disabled><option>{t('choose')}</option></select> : <input name="direction" defaultValue={d.direction} minLength={2} maxLength={80} required />}</label>
        {custom && <label className="fld"><span>{t('ownDir')}</span><input name="own" defaultValue={d.direction} minLength={3} maxLength={80} required autoFocus={own} /></label>}
        <label className="fld"><span>{t('fGroup')}</span><input name="grp" defaultValue={d.grp} placeholder="941-24" minLength={2} maxLength={80} autoComplete="off" required /></label>
        <div className="fld" role="group" aria-label={t('fCourse')}><span>{t('fCourse')}</span><div className="courses">{[1, 2, 3, 4, 5, 6].map((c) => <button key={c} type="button" aria-pressed={d.course === c} onClick={() => setD({ ...d, course: c })}>{c}</button>)}</div></div>
        {nav()}</form>
    ));
  }
  if (step === 'phone') return shell(t('regPhone'), reg.contact ? t('regPhoneTg') : t('regPhoneSub'), reg.contact ? (
    <form className="reg-form" onSubmit={(e) => { e.preventDefault(); d.phone ? next('phone') : contact(); }}>
      {d.phone && <p className="phone num">+998 {pretty(d.phone)}</p>}
      {wait ? <div className="row mid"><div className="spin" /></div> : nav(d.phone ? t('next') : t('sharePhone'))}</form>
  ) : (
    <form className="reg-form" onSubmit={(e) => { e.preventDefault(); const p = String(new FormData(e.currentTarget).get('phone')).replace(/\D/g, ''); if (p.length !== 9) return setErr(errText('bad_phone')); void save({ phone: `998${p}` }, () => { setD({ ...d, phone: `+998${p}` }); next('phone'); }); }}>
      <label className="fld"><span>{t('fPhone')}</span><span className="tel num"><span>+998</span><input name="phone" type="tel" inputMode="numeric" autoComplete="tel-national" placeholder="90 123 45 67" defaultValue={pretty(d.phone ?? '')} onInput={(e) => { e.currentTarget.value = pretty(e.currentTarget.value); }} required /></span></label>{nav()}</form>
  ));
  if (step === 'check') {
    const edit = (s: Step) => <button type="button" className="lnk" onClick={() => { back.current = 'check'; go(s); }}>{t('edit')}</button>;
    return shell(t('regCheck'), t('regCheckSub'), (
      <form className="reg-form" onSubmit={(e) => { e.preventDefault(); void save({ finish: true }, () => { try { tg?.HapticFeedback?.notificationOccurred('success'); } catch { /* eski versiya */ } go('done'); }); }}>
        <ul className="list sum">
          <li><span className="grow"><b>{d.name}</b></span>{edit('name')}</li>
          <li><span className="grow">{d.faculty}<br />{d.direction}<br /><span className="num">{d.course}-{t('course')}, {d.grp}</span></span>{edit('study')}</li>
          <li><span className="grow num">+998 {pretty(d.phone ?? '')}</span>{edit('phone')}</li>
        </ul>{nav(t('regFinish'))}</form>
    ));
  }
  const mine = reg.tours;
  return shell(`${t('regDone')}, ${firstName(d.name)}!`, mine.length ? t('regIn') : t('regLater'), (
    <div className="stack">{mine.map((x) => <div key={x.title + x.game} className="in"><Art /><span className="grow"><b>{x.title}</b><br /><span className="small num">{t(x.game)}, {date(x.starts_at)}</span></span></div>)}
      <button className="btn primary tallbtn" onClick={onDone}>{t('regGo')}</button></div>
  ), true);
}
