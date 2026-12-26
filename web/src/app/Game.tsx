import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createEngine, other, type Color, type Engine } from '../../../shared/engine.ts';
import type { GameView } from '../../../server/games.ts';
import { Back } from './Back.tsx';
import { Board } from './Board.tsx';
import { Mark } from '../Mark.tsx';
import { call, haptic, socket, tg } from './net.ts';
import { reason, t } from './i18n.ts';
import { sound, useSound } from './sound.ts';
import type { Ctx } from './App.tsx';

/** Yurishlar ro'yxatidan doskani tiklaydi; imkon bo'lsa faqat yangi yurishni qo'shadi. */
export function useEngine(moves: string[], vanish = false): Engine {
  const ref = useRef<Engine | null>(null);
  return useMemo(() => {
    const c = ref.current;
    if (c && c.vanish === vanish && c.history.length <= moves.length && c.history.every((m, i) => m === moves[i])) {
      moves.slice(c.history.length).forEach((m) => c.play(m));
      return c;
    }
    const e = createEngine(moves, vanish);
    ref.current = e;
    return e;
  }, [vanish, moves.join()]);
}
export const clock = (ms: number) => {
  if (ms < 10_000) return (Math.max(0, ms) / 1000).toFixed(1);
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
export function PlayerBar({ name, sub, color, ms, on, right }: { name: string; sub?: ReactNode; color: Color; ms?: number; on: boolean; right?: ReactNode }) {
  return (
    <div className={`player${on ? ' on' : ''}`}>
      <Mark c={color} />
      <div className="grow"><b>{name}</b>{sub && <span className="soft small num"> {sub}</span>}</div>
      {right}
      {ms !== undefined && <span className={`clock num${on && ms < 20_000 ? ' low' : ''}`}>{clock(ms)}</span>}
    </div>
  );
}

export function SoundButton() {
  const [on, toggle] = useSound();
  return <button className="snd" aria-pressed={on} aria-label={t('sound')} title={t('sound')} onClick={toggle}>{on ? '🔊' : '🔇'}</button>;
}

export function Game({ id, ctx }: { id: number; ctx: Ctx }) {
  const [g, setG] = useState<GameView | null>(null);
  const [got, setGot] = useState(0);
  const [mine, setMine] = useState<string | null>(null);
  const [ask, setAsk] = useState(false);
  const [, force] = useState(0);
  const seen = useRef(-1);
  const status = useRef('');

  useEffect(() => {
    const put = (v: GameView) => {
      if (v.id !== id) return;
      const my = v.white.id === ctx.me.user.id ? 'w' : v.black.id === ctx.me.user.id ? 'b' : null;
      if (seen.current >= 0 && v.moves.length > seen.current) { haptic(); sound((v.moves.length % 2 ? 'w' : 'b') === my ? 'move' : 'opp'); }
      if (status.current && status.current !== 'finished' && v.status === 'finished') sound(!v.winner ? 'draw' : !my || v.winner === my ? 'win' : 'lose');
      status.current = v.status;
      seen.current = v.moves.length;
      setG(v); setGot(performance.now()); setMine(null);
    };
    const join = () => { call<GameView>('game:join', { id }).then(put).catch(ctx.fail); };
    socket.on('game:state', put);
    socket.on('connect', join);
    if (socket.connected) join();
    const tick = setInterval(() => force((x) => x + 1), 100);
    return () => { socket.off('game:state', put); socket.off('connect', join); clearInterval(tick); if (socket.connected) call('game:leave', { id }).catch(() => {}); };
  }, [id]);

  // O'yin ketayotganda Telegram oynani yopishdan oldin so'raydi.
  const playing = g?.status === 'active' && [g.white.id, g.black.id].includes(ctx.me.user.id);
  useEffect(() => {
    if (!playing) return;
    try { tg?.enableClosingConfirmation?.(); } catch { /* eski versiya */ }
    return () => { try { tg?.disableClosingConfirmation?.(); } catch { /* eski versiya */ } };
  }, [playing]);

  const moves = g ? (mine ? [...g.moves, mine] : g.moves) : [];
  const engine = useEngine(moves, !!g?.armageddon);
  if (!g) return <p className="center soft">{t('loading')}</p>;

  const me: Color | null = g.white.id === ctx.me.user.id ? 'w' : g.black.id === ctx.me.user.id ? 'b' : null;
  const low = me ?? 'w', up = other(low);
  const since = performance.now() - got;
  const serverTurn = g.moves.length % 2 ? 'b' : 'w';
  const ms = (c: Color) => g.ms[c] - (g.status === 'active' && serverTurn === c ? since : 0);
  const over = g.status === 'finished';
  const turn = engine.turn();
  const send = (move: string) => { setMine(move); call('game:move', { id, move }).catch((e) => { setMine(null); ctx.fail(e); }); };
  const act = (action: string) => call('game:draw', { id, action }).catch(ctx.fail);
  const next = over && ctx.me.active.find((a) => a.kind === 'tournament' && a.id !== id);
  const bar = (c: Color) => {
    const p = c === 'w' ? g.white : g.black;
    return <PlayerBar name={p.name} color={c} ms={ms(c)} on={g.status === 'active' && turn === c} />;
  };
  const title = !over ? '' : g.reason === 'aborted' || g.reason === 'admin' ? t('aborted') : !g.winner ? t('drawn') : me ? (g.winner === me ? t('won') : t('lost')) : g.winner === 'w' ? t('xWon') : t('oWon');

  return (
    <section className="game">
      <div className="row head">
        <Back go={() => ctx.go(g.tournament ? { p: 'tour', id: g.tournament.id } : { p: 'play' })} />
        <span className="soft small grow right">{g.tournament?.title ?? `${t(g.game)}, ${g.minutes} ${t('min')}`}</span><SoundButton />
      </div>
      {g.armageddon && !over && <p className="note">{t('vanish')}</p>}
      {bar(up)}
      <Board engine={engine} me={g.status === 'active' && !mine ? me : null} onMove={send} />
      {bar(low)}
      {over ? (
        <div className="panel result" role="status">
          <h1>{title}</h1>
          <p className="soft">{reason(g.reason)}</p>
          <div className="row wrap">
            {next ? <button className="btn primary grow" onClick={() => ctx.go({ p: 'game', id: next.id })}>{t('nextGame')}</button>
              : g.tournament ? <button className="btn primary grow" onClick={() => ctx.go({ p: 'tour', id: g.tournament!.id })}>{t('bracket')}</button>
              : <button className="btn primary grow" onClick={() => ctx.go({ p: 'play' })}>{t('again')}</button>}
          </div>
        </div>
      ) : (
        <>
          <p className="status" aria-live="polite">
            {g.status === 'waiting' ? `${t('waiting')}: ${clock(Math.max(0, g.waitMs - since))}` : !me ? t('watching')
              : turn === me ? t('yourTurn') : t('oppTurn')}
          </p>
          {me && g.status === 'active' && (g.offer === other(me) ? (
            <div className="panel row wrap"><span className="grow">{t('drawAsk')}</span><button className="btn primary" onClick={() => act('accept')}>{t('yes')}</button><button className="btn" onClick={() => act('decline')}>{t('no')}</button></div>
          ) : ask ? (
            <div className="panel row wrap"><span className="grow">{t('sureResign')}</span><button className="btn danger" onClick={() => { setAsk(false); call('game:resign', { id }).catch(ctx.fail); }}>{t('resignYes')}</button><button className="btn" onClick={() => setAsk(false)}>{t('stay')}</button></div>
          ) : (
            <div className="row">{!engine.vanish && <button className="btn grow" disabled={g.offer === me} onClick={() => act('offer')}>{g.offer === me ? t('drawSent') : t('draw')}</button>}<button className="btn danger grow" onClick={() => setAsk(true)}>{t('resign')}</button></div>
          ))}
        </>
      )}
    </section>
  );
}
