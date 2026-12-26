import { useEffect, useRef, useState } from 'react';
import type { GameKind } from '../../../shared/engine.ts';
import type { Level } from '../../../shared/ai.ts';
import type { TournamentView } from '../../../server/tournaments.ts';
import { Rounds, Winners } from '../Bracket.tsx';
import { api, call, socket, tg } from './net.ts';
import { Mark } from '../Mark.tsx';
import { firstName } from '../../../shared/left.ts';
import { Back } from './Back.tsx';
import { Hero, Sheet } from '../notebook.tsx';
import { date, greeting, lang, left, roundLabel, setLang, t, type Lang } from './i18n.ts';
import { newLocal, savedGame } from './Local.tsx';
import { Art } from './Register.tsx';
import type { Ctx } from './App.tsx';

function Seg<T extends string | number>({ items, value, set, label }: { items: [T, string][]; value: T; set: (v: T) => void; label: string }) {
  return <div className="seg" role="group" aria-label={label}>{items.map(([v, s]) => <button key={v} aria-pressed={v === value} onClick={() => set(v)}>{s}</button>)}</div>;
}
/** Musobaqa o'zgarganda va aloqa tiklanganda yangilaydi. Yuzlab telefon bir lahzada so'ramasligi uchun har biri biroz kutadi. */
function useLive(load: () => void, match: (d: { id: number }) => boolean = () => true) {
  const f = useRef(load); f.current = load;
  useEffect(() => {
    let id: ReturnType<typeof setTimeout> | undefined;
    const soon = (d?: { id: number }) => { if (d && !match(d)) return; id ??= setTimeout(() => { id = undefined; f.current(); }, 200 + Math.random() * 1200); };
    const back = () => soon();
    f.current(); socket.on('tour:changed', soon); socket.on('connect', back);
    return () => { clearTimeout(id); socket.off('tour:changed', soon); socket.off('connect', back); };
  }, []);
}
const remember = (k: string, v: unknown) => localStorage.setItem(k, String(v));

/** Qatnashishni tasdiqlash so'rovi. */
function Confirm({ x, ctx, done }: { x: { id: number; title: string; game: GameKind; starts_at: number }; ctx: Ctx; done: () => void }) {
  const [busy, setBusy] = useState(false);
  const act = (a: string) => { setBusy(true); api(`/tournaments/${x.id}/${a}`, {}).then(done).catch(ctx.fail).finally(() => setBusy(false)); };
  return (
    <section className="ask"><Art /><div className="grow"><h2>{t('confirmT')}</h2><p className="small num">{x.title}, {date(x.starts_at)}</p><p className="small">{t('confirmS')}</p></div>
      <div className="row"><button className="btn primary grow" disabled={busy} onClick={() => act('confirm')}>{t('willPlay')}</button><button className="btn" disabled={busy} onClick={() => act('leave')}>{t('wontPlay')}</button></div></section>
  );
}
/** Bosh sahifadagi musobaqa: qachon, nechta odam, men qaysi holatdaman. */
function Cup({ x, ctx }: { x: any; ctx: Ctx }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(id); }, []);
  const open = x.status === 'open', run = x.status === 'running', wait = x.starts_at - now;
  return (
    <button className="cup" onClick={() => ctx.go({ p: 'tour', id: x.id })}>
      <Art />
      <span className="grow">
        <b>{x.title}</b>
        <span className="small num">{x.status === 'finished' ? `${t(x.game)}. ${t('winner')}: ${x.winner}` : `${x.title.toLowerCase().includes(t(x.game).toLowerCase()) ? '' : `${t(x.game)}, `}${date(x.starts_at)}. ${x.players} ${t('people')}`}</span>
        {open && <span className="when num">{wait > 0 ? `${t('startsIn')} ${left(wait)}` : t('soon')}</span>}
        {run && <span className="when num">{x.round}-{t('stage')}, {x.still} {t('stillN')}</span>}
        <span className="small">{open ? (x.joined ? <span className="good">✓ {t(x.confirmed ? 'confirmed' : 'joined')}</span> : null) : run && x.joined ? <span className={x.my === 'in' ? 'good' : 'soft'}>{t(x.my === 'in' ? 'youIn' : 'youOut')}</span> : null}</span>
      </span>
      {(!(open && x.joined) || (!!x.published && x.confirmed)) && <span className="tag hot">{open && !x.joined ? t('join') : open || run ? t('bracket') : t('winners')}</span>}
    </button>
  );
}
export function Play({ ctx }: { ctx: Ctx }) {
  const [min, setMin] = useState(() => Number(localStorage.getItem('min')) || 3);
  const [level, setLevel] = useState<Level>(1);
  const [mode, setMode] = useState<'' | 'search' | 'bot' | 'online'>('');
  const [all, setAll] = useState<any[]>([]);
  const load = () => { api('/tournaments').then(setAll).catch(ctx.fail); };
  useLive(load);
  const cups = all.filter((x) => x.status === 'open' || x.status === 'running' || (x.status === 'finished' && x.winner && Date.now() - x.ended_at < 7 * 86400_000)).slice(0, 4);
  useEffect(() => {
    if (mode !== 'search') return;
    // Aloqa uzilsa server navbatdan chiqaradi, qayta ulanganda yana turamiz.
    const again = () => { call('queue:join', { game: 'classic', minutes: min }).catch(() => setMode('')); };
    socket.on('connect', again);
    return () => { socket.off('connect', again); call('queue:leave').catch(() => {}); };
  }, [mode]);
  const search = () => { call('queue:join', { game: 'classic', minutes: min }).then(() => setMode('search')).catch(ctx.fail); };
  if (mode === 'search') return (
    <div className="panel wait"><div className="hang"><Mark c="w" /><Mark c="b" /></div><h1>{t('searching')}</h1><p className="soft">{t('classic')}, {min} {t('min')}. {t('searchHint')}</p><button className="btn" onClick={() => setMode('')}>{t('cancel')}</button></div>
  );
  const local = savedGame();
  const waits = (m?: number) => ctx.me.waiting.filter((x) => x.uid !== ctx.me.user.id && (!m || x.minutes === m)).length;
  return (
    <>
      <Hero title={`${t('hello')}, ${firstName(ctx.me.user.name)}`} greet={greeting()} />
      {ctx.me.active.map((a) => (
        <button key={a.id} className="panel row active" onClick={() => ctx.go({ p: 'game', id: a.id })}>
          <span className="grow"><b>{a.kind === 'tournament' ? t('yourMatch') : t('continue')}</b><br /><span className="small">{t('vs')}: {a.opponent}</span></span><span className="tag hot">{t('enter')}</span>
        </button>
      ))}
      {cups.filter((x) => x.status === 'open' && x.joined && x.checkin && !x.confirmed).map((x) => <Confirm key={x.id} x={x} ctx={ctx} done={load} />)}
      {cups.map((x) => <Cup key={x.id} x={x} ctx={ctx} />)}
      <div className="prac"><h2>{t('practice')}</h2><p className="soft small">{t('practiceSub')}</p></div>
      <p className="soft small how">{t('classicHow')}</p>
      <div className="two">
        <button className="btn big" aria-expanded={mode === 'bot'} onClick={() => setMode(mode === 'bot' ? '' : 'bot')}><b>{t('bot')}</b><span className="small soft">{t('botSub')}</span></button>
        <button className="btn big" aria-expanded={mode === 'online'} onClick={() => setMode(mode === 'online' ? '' : 'online')}><b>{t('online2')}{waits() > 0 && <span className="good"> ●</span>}</b><span className="small soft">{waits() ? t('someone') : t('onlineSub')}</span></button>
      </div>
      {mode === 'bot' && (
        <div className="panel stack">
          <Seg label={t('level')} items={[[1, t('l1')], [2, t('l2')], [3, t('l3')]]} value={level} set={setLevel} />
          <button className="btn primary" onClick={() => { newLocal(level); ctx.go({ p: 'local' }); }}>{t('start')}</button>
          {!!local?.moves.length && !local.quit && <button className="btn" onClick={() => ctx.go({ p: 'local' })}>{t('continue')}</button>}
        </div>
      )}
      {mode === 'online' && (
        <div className="panel stack">
          <Seg label={t('time')} items={[1, 3, 5].map((m) => [m, `${m} ${t('min')}${waits(m) ? ' ●' : ''}`])} value={min} set={(m) => { setMin(m); remember('min', m); }} />
          <button className="btn primary" onClick={search}>{t('find')}</button>
        </div>
      )}
    </>
  );
}

const TTag = ({ s }: { s: 'open' | 'running' | 'finished' | 'cancelled' }) => <span className={`tag ${s === 'running' ? 'hot' : s === 'open' ? '' : 'off'}`}>{t(s)}</span>;
export function Tours({ ctx }: { ctx: Ctx }) {
  const [l, setL] = useState<any[] | null>(null);
  useLive(() => { api('/tournaments').then(setL).catch(ctx.fail); });
  return (
    <>
      <h1>{t('tours')}</h1>
      {l && !l.length && <p className="soft">{t('noTours')}</p>}
      {l?.map((x) => (
        <button key={x.id} className="panel tour" onClick={() => ctx.go({ p: 'tour', id: x.id })}>
          <span className="row"><b className="grow">{x.title}</b><TTag s={x.status} /></span>
          <span className="soft small num">{t(x.game)}, {x.minutes} {t('min')}. {date(x.starts_at)}</span>
          <span className="small num">{x.winner ? `${t('winner')}: ${x.winner}` : `${t('players')}: ${x.players}${x.max_players < 2048 ? ` / ${x.max_players}` : ''}`}{x.joined && x.status === 'open' ? `. ${t('joined')}` : ''}</span>
        </button>
      ))}
    </>
  );
}
export function Tour({ id, ctx }: { id: number; ctx: Ctx }) {
  const [v, setV] = useState<TournamentView | null>(null);
  const [tab, setTab] = useState<'b' | 'p'>('b');
  const [busy, setBusy] = useState(false);
  const load = () => api<TournamentView>(`/tournaments/${id}`).then(setV).catch(ctx.fail);
  useLive(() => void load(), (d) => d.id === id);
  if (!v) return <p className="center soft">{t('loading')}</p>;
  const act = (a: string) => { setBusy(true); api(`/tournaments/${id}/${a}`, {}).then(load).catch(ctx.fail).finally(() => setBusy(false)); };
  const my = ctx.me.active.find((a) => v.matches.some((m) => m.game === a.id));
  const uid = ctx.me.user.id, path = v.matches.filter((m) => m.p1?.id === uid || m.p2?.id === uid);
  return (
    <>
      <div className="row head"><Back go={() => ctx.go({ p: 'tours' })} /><span className="grow" /><TTag s={v.status} /></div>
      <div><h1>{v.title}</h1><p className="soft num">{t(v.game)}, {v.minutes} {t('min')}. {t('starts')}: {date(v.starts_at)}</p></div>
      {!!v.winner && <Sheet className="won"><h2>{t('winners')}</h2><Winners players={v.players} /></Sheet>}
      {my && <button className="btn primary big" onClick={() => ctx.go({ p: 'game', id: my.id })}><b>{t('yourMatch')}</b><span className="small">{t('vs')}: {my.opponent}</span></button>}
      {!!path.length && <section><h2>{t('myPath')}</h2><ol className="list path">{path.map((m) => { const o = m.p1?.id === uid ? m.p2 : m.p1; return (
        <li key={m.id}><span className="grow"><span className="soft small">{m.third ? t('third') : roundLabel(m.round, v.matches.filter((x) => x.round === m.round && !x.third).length)}</span><br /><b>{o?.name ?? t(m.status === 'pending' ? 'aloneNow' : 'bye')}</b></span>
          <span className={m.status === 'pending' ? 'soft' : m.status !== 'done' ? '' : m.winner === uid ? 'good' : 'bad'}>{m.status === 'pending' ? t('ready') : m.status !== 'done' ? t('live') : m.note === 'bye' ? '🍀' : m.winner === uid ? t('wonR') : t('lostR')}</span></li>); })}</ol></section>}
      <p className="small soft">{t('rules')}</p>
      {v.status === 'open' && !!v.checkin && v.joined && !v.confirmed ? <Confirm x={v} ctx={ctx} done={load} /> : v.status === 'open' && (v.joined
        ? <div className="row"><b className="grow good">✓ {t(v.confirmed ? 'confirmed' : 'joined')}</b><button className="btn" disabled={busy} onClick={() => act('leave')}>{t('leave')}</button></div>
        : v.canJoin ? <button className="btn primary" disabled={busy} onClick={() => act('join')}>{t('join')}</button> : <p className="soft">{t('e_reg_closed')}</p>)}
      <Seg label={t('tours')} items={[['b', t('bracket')], ['p', `${t('players')} (${v.players.length})`]]} value={tab} set={setTab} />
      {tab === 'b' ? (v.matches.length
        ? <Rounds alone={t('aloneNow')} whole={t('whole')} me={uid} matches={v.matches} names={roundLabel} live={t('live')} bye={t('bye')} third={t('third')} noshow={t('noshow')} canOpen={(m) => !!m.game} onMatch={(m) => ctx.go({ p: 'game', id: m.game! })} />
        : v.status === 'open' ? <p className="later">🔒 <span>{t('bracketAt')} <b className="num">{date(v.opensAt)}</b></span></p> : <p className="soft">{t('noBracket')}</p>)
        : !v.players.length ? <p className="soft">{t('nobody')}</p>
        : <ol className="list">{v.players.map((p) => <li key={p.id}><span className="grow"><b>{p.name}</b><br /><span className="soft small">{p.faculty}, {p.grp}</span></span>
          {v.status !== 'open' && <span className={`small ${p.status === 'out' ? 'soft' : 'good'}`}>{p.place ? ['🥇', '🥈', '🥉'][p.place - 1] : p.status === 'out' ? t('out') : t('stillIn')}</span>}</li>)}</ol>}
    </>
  );
}

/** Shu musobaqada men qayerdaman: o'rin, davom etyapti, chiqdi yoki yozilgan. */
const standing = (x: any): [string, string] => x.place ? [`${['🥇', '🥈', '🥉'][x.place - 1]} ${x.place}-${t('place')}`, 'good']
  : x.status === 'open' ? [t(x.confirmed ? 'confirmed' : 'joined'), 'good'] : x.status === 'running' ? (x.my === 'in' ? [t('youIn'), 'good'] : [t('youOut'), 'soft']) : [t(x.status), 'soft'];
export function Profile({ ctx }: { ctx: Ctx }) {
  const [h, setH] = useState<any[] | null>(null);
  const [cups, setCups] = useState<any[] | null>(null);
  useEffect(() => { api('/history').then(setH).catch(ctx.fail); }, []);
  useLive(() => { api('/tournaments').then(setCups).catch(ctx.fail); });
  const { user: u, stats: s } = ctx.me;
  const change = (l: Lang) => { setLang(l); ctx.reload(); api('/lang', { lang: l }).catch(ctx.fail); };
  const mine = cups?.filter((x) => x.joined) ?? [], best = Math.min(...mine.map((x) => x.place ?? 9));
  const ask = () => { const url = `https://t.me/${ctx.bot}?start=savol`; if (tg?.initData) { tg.openTelegramLink(url); tg.close(); } else window.open(url, '_blank'); };
  const head = (
    <div className="who"><span className="medal">{best < 9 ? <b>{['🥇', '🥈', '🥉'][best - 1]}</b> : <Mark c="w" />}</span>
      <div><h1>{u.name}</h1><p>{u.faculty}</p><p className="num">{u.course}-{t('course')}, {u.grp}</p></div></div>
  );
  return (
    <>
      <Sheet className="hero prof">{head}</Sheet>
      <h2>{t('myCups')}</h2>
      {cups && !mine.length && <p className="soft">{t('noCups')}</p>}
      {!!mine.length && <ul className="list cups">{mine.map((x) => { const [text, cls] = standing(x); return (
        <li key={x.id}><button className="row grow" onClick={() => ctx.go({ p: 'tour', id: x.id })}><Art /><span className="grow"><b>{x.title}</b><br /><span className="soft small num">{date(x.starts_at)}</span><br /><span className={`small ${cls}`}>{text}</span></span><span aria-hidden="true" className="soft">›</span></button></li>); })}</ul>}
      {s.n > 0 && <><h2>{t('cupStats')}</h2><dl className="stats num"><div><dt>{t('games')}</dt><dd>{s.n}</dd></div><div><dt>{t('wins')}</dt><dd>{s.w}</dd></div><div><dt>{t('draws')}</dt><dd>{s.d}</dd></div></dl></>}
      <h2>{t('myData')}</h2>
      <dl className="list facts">{([['fFaculty', u.faculty], ['fDirection', u.direction], ['fGroup', u.grp], ['fCourse', u.course], ['fPhone', u.phone], ['since', date(u.since)]] as const).map(([k, v]) => <div key={k}><dt>{t(k)}</dt><dd className="num">{v}</dd></div>)}</dl>
      {ctx.bot && <button className="btn" onClick={ask}>{t('wrongData')}</button>}
      {ctx.me.admin && <a className="btn primary center" href="/admin">🛠 Admin panel</a>}
      <h2>{t('language')}</h2>
      <Seg<Lang> label={t('language')} items={[['uz', "O'zbek"], ['ru', 'Русский'], ['en', 'English']]} value={lang()} set={change} />
      <h2>{t('history')}</h2>
      {h && !h.length && <p className="soft">{t('noHistory')}</p>}
      <ul className="list">{h?.map((g) => <li key={g.id}><button className="row grow" onClick={() => ctx.go({ p: 'game', id: g.id })}><span className="grow"><b>{g.opponent}</b><br /><span className="soft small num">{t(g.game)}{g.kind !== 'tournament' && ` (${t('practiceTag')})`}, {date(g.at)}</span></span>
        <span className={g.result === 'w' ? 'good' : g.result === 'l' ? 'bad' : 'soft'}>{g.result === 'w' ? t('won') : g.result === 'l' ? t('lost') : t('drawn')}</span></button></li>)}</ul>
    </>
  );
}
