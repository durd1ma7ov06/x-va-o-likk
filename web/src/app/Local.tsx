import { useEffect, useRef, useState } from 'react';
import { other, type Color } from '../../../shared/engine.ts';
import type { Level } from '../../../shared/ai.ts';
import { Back } from './Back.tsx';
import { Board } from './Board.tsx';
import { sound } from './sound.ts';
import { PlayerBar, SoundButton, useEngine } from './Game.tsx';
import { reason, t } from './i18n.ts';
import type { Ctx } from './App.tsx';

interface Saved { level: Level; me: Color; moves: string[]; quit?: boolean }
const KEY = 'local-game';
export const savedGame = (): Saved | null => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; } };
export function newLocal(level: Level) {
  localStorage.setItem(KEY, JSON.stringify({ level, me: Math.random() < 0.5 ? 'w' : 'b', moves: [] }));
}
export function Local({ ctx }: { ctx: Ctx }) {
  const [s, setS] = useState<Saved>(() => savedGame() ?? { level: 1, me: 'w', moves: [] });
  const engine = useEngine(s.moves);
  const worker = useRef<Worker | null>(null);
  const res = s.quit ? { winner: other(s.me), reason: 'resign' } : engine.result();
  const save = (n: Saved) => { localStorage.setItem(KEY, JSON.stringify(n)); setS(n); };

  useEffect(() => {
    if (res || engine.turn() === s.me) return;
    const w = worker.current ??= new Worker(new URL('./ai.worker.ts', import.meta.url), { type: 'module' });
    const t0 = performance.now();
    let timer = 0;
    w.onmessage = (e) => {
      if (e.data.n !== s.moves.length) return;
      timer = window.setTimeout(() => save({ ...s, moves: [...s.moves, e.data.move] }), Math.max(0, 450 - (performance.now() - t0)));
    };
    w.postMessage({ history: s.moves, level: s.level });
    return () => { clearTimeout(timer); w.onmessage = null; };
  }, [s]);
  const n = useRef(s.moves.length);
  const ended = useRef(!!res);
  useEffect(() => {
    if (res && !ended.current) sound(!res.winner ? 'draw' : res.winner === s.me ? 'win' : 'lose');
    else if (s.moves.length > n.current) sound((s.moves.length % 2 ? 'w' : 'b') === s.me ? 'move' : 'opp');
    n.current = s.moves.length; ended.current = !!res;
  }, [s]);
  useEffect(() => () => { worker.current?.terminate(); worker.current = null; }, []);

  const again = () => { newLocal(s.level); setS(savedGame()!); };
  const turn = engine.turn();
  return (
    <section className="game">
      <div className="row head"><Back go={() => ctx.go({ p: 'play' })} /><span className="soft small grow right">{t('classic')}, {t(`l${s.level}`)}</span><SoundButton /></div>
      <PlayerBar name={t('computer')} color={other(s.me)} on={!res && turn !== s.me} />
      <Board engine={engine} me={res ? null : s.me} onMove={(m) => save({ ...s, moves: [...s.moves, m] })} />
      <PlayerBar name={ctx.me.user.name ?? t('you')} color={s.me} on={!res && turn === s.me} />
      {res ? (
        <div className="panel result" role="status">
          <h1>{!res.winner ? t('drawn') : res.winner === s.me ? t('won') : t('lost')}</h1><p className="soft">{reason(res.reason)}</p>
          <button className="btn primary" onClick={again}>{t('again')}</button>
        </div>
      ) : (
        <>
          <p className="status">{turn === s.me ? t('yourTurn') : t('oppTurn')}</p>
          <button className="btn danger" onClick={() => save({ ...s, quit: true })}>{t('resign')}</button>
        </>
      )}
    </section>
  );
}
