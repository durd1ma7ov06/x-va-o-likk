import { useState } from 'react';
import type { TournamentView } from '../../server/tournaments.ts';
type M = TournamentView['matches'][0];
interface Props { matches: M[]; names: (round: number, count: number) => string; live: string; bye: string; third: string; noshow: string; onMatch?: (m: M) => void; canOpen?: (m: M) => boolean; me?: number; alone?: string }
/** 1, 2, 3-o'rin egalari. */
export function Podium({ players }: { players: TournamentView['players'] }) {
  const top = players.filter((p) => p.place);
  if (!top.length) return null;
  return <ol className="podium">{top.map((p) => <li key={p.id} className={`p${p.place}`}><span aria-hidden>{['🥇', '🥈', '🥉'][p.place! - 1]}</span><span><b>{p.place}. {p.name}</b><small className="soft">{p.faculty}, {p.grp}</small></span></li>)}</ol>;
}

/** G'oliblar shohsupasi: 2, 1, 3 tartibida. */
export function Winners({ players }: { players: TournamentView['players'] }) {
  const at = (n: number) => players.find((p) => p.place === n);
  return (
    <ol className="stand">{[2, 1, 3].map((n) => { const p = at(n); return p && (
      <li key={n} className={`s${n}`} style={{ order: n === 1 ? 1 : n === 2 ? 0 : 2 }}><b>{p.name}</b><small>{p.grp}</small><span className="num">{n}</span></li>
    ); })}</ol>
  );
}

const isMine = (m: M, me?: number) => !!me && (m.p1?.id === me || m.p2?.id === me);
function Pair({ m, live, bye, third, noshow, onMatch, canOpen, me, alone }: Omit<Props, 'matches' | 'names'> & { m: M }) {
  const cls = (p: M['p1']) => (m.status !== 'done' || !p ? '' : p.id === m.winner ? 'win' : 'lose');
  return (
    <button className={`match ${m.status}${isMine(m, me) ? ' mine' : ''}`} disabled={!onMatch || !(canOpen?.(m) ?? true)} onClick={() => onMatch?.(m)}>
      {m.third && <small>🥉 {third}</small>}
      <div className={cls(m.p1)}>{m.p1?.name ?? '–'}</div>
      {m.note !== 'bye' && <div className={cls(m.p2)}>{m.p2?.name ?? '–'}</div>}
      {m.note === 'bye' && <small>{m.status === 'pending' && alone ? alone : bye}</small>}
      {m.status === 'live' && <small>{live}</small>}
      {m.note === 'noshow' && <small>{noshow}</small>}
    </button>
  );
}
/** Telefon uchun: bir vaqtda bitta bosqich, o'zining juftligi birinchi. Oxirgi tugma butun setkani ochadi. */
export function Rounds({ whole, ...p }: Props & { whole: string }) {
  const total = Math.max(0, ...p.matches.map((m) => m.round));
  const [pick, setPick] = useState<number | null>(null); // null: doim eng so'nggi bosqich
  const r = pick ?? total, list = p.matches.filter((m) => m.round === r).sort((a, b) => Number(isMine(b, p.me)) - Number(isMine(a, p.me)) || Number(a.third) - Number(b.third) || a.slot - b.slot);
  return (
    <>
      <div className="chips" role="group">{Array.from({ length: total }, (_, i) => total - i).map((n) => <button key={n} aria-pressed={r === n} onClick={() => setPick(n === total ? null : n)}>{p.names(n, p.matches.filter((m) => m.round === n && !m.third).length)}</button>)}
        {total > 1 && <button aria-pressed={r === 0} onClick={() => setPick(0)}>{whole}</button>}</div>
      {r ? <div className="pairs">{list.map((m) => <Pair key={m.id} m={m} {...p} />)}</div> : <Bracket {...p} />}
    </>
  );
}

export function Bracket({ matches, names, live, bye, third, noshow, onMatch, canOpen, me, alone }: Props) {
  const total = Math.max(0, ...matches.map((m) => m.round));
  return (
    <div className={`bracket${matches.every((m) => m.status === 'pending') ? ' draft' : ''}`} tabIndex={0}>
      {Array.from({ length: total }, (_, i) => i + 1).map((r) => (
        <div key={r}>
          <h3>{names(r, matches.filter((m) => m.round === r && !m.third).length)}</h3>
          <div className="col">
            {matches.filter((m) => m.round === r).map((m) => <Pair key={m.id} {...{ m, live, bye, third, noshow, onMatch, canOpen, me, alone }} />)}
          </div>
        </div>
      ))}
    </div>
  );
}
