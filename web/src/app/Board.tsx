import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { N, cellName, sign, type Color, type Engine } from '../../../shared/engine.ts';
import { Rules, Strike } from '../Hash.tsx';
import { Mark } from '../Mark.tsx';
import { t } from './i18n.ts';

interface Props { engine: Engine; me: Color | null; onMove: (id: string) => void }
/** Barmoq bosilganda belgi soyasi ko'rinadi, surib to'g'rilash mumkin, qo'yib yuborilganda yuriladi. Doskadan tashqarida qo'yib yuborilsa, bekor bo'ladi. */
export function Board({ engine, me, onMove }: Props) {
  const [aim, setAim] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const down = useRef(false);
  useEffect(() => { setAim(null); }, [engine.history.length]);

  const active = me !== null && engine.turn() === me && !engine.result();
  const line = engine.line(), last = engine.last(), fade = engine.fading();
  const at = (e: PointerEvent) => {
    const b = box.current!.getBoundingClientRect();
    const x = Math.floor(((e.clientX - b.left) / b.width) * N), y = Math.floor(((e.clientY - b.top) / b.height) * N);
    return x < 0 || y < 0 || x >= N || y >= N ? null : y * N + x;
  };
  const target = (e: PointerEvent) => { const i = at(e); return i !== null && engine.canPlay(i) ? i : null; };
  const play = (i: number) => { if (active && engine.canPlay(i)) onMove(cellName(i)); };
  const start = (e: PointerEvent) => {
    if (!active || e.button) return;
    down.current = true;
    setAim(target(e));
    try { box.current!.setPointerCapture(e.pointerId); } catch { /* sinov hodisasi */ }
  };
  const end = (e: PointerEvent) => {
    if (!down.current) return;
    down.current = false;
    const i = target(e);
    setAim(null);
    if (i !== null) play(i);
  };

  return (
    <div className={`board${active ? ' live' : ''}${line ? ' done' : ''}`} ref={box} role="group" aria-label={t('classic')}
      onPointerDown={start} onPointerMove={(e) => { if (down.current || (active && e.pointerType === 'mouse')) setAim(target(e)); }} onPointerUp={end}
      onPointerLeave={() => { if (!down.current) setAim(null); }} onPointerCancel={() => { down.current = false; setAim(null); }}>
      <Rules />
      {engine.cells.map((c, i) => {
        const cls = ['cell'];
        if (i === last && !line) cls.push('last');
        if (line?.includes(i)) cls.push('win');
        if (i === fade) cls.push('fade');
        return (
          // Sichqoncha va barmoq yuqorida ishlanadi; click faqat klaviaturadan (detail = 0) olinadi.
          <button key={i} type="button" className={cls.join(' ')} aria-disabled={!active || !!c} aria-label={`${cellName(i)}${c ? `, ${sign(c)}` : ''}`} onClick={(e) => { if (!e.detail) play(i); }}>
            {c ? <Mark key={c} c={c} className={i === last ? 'new' : ''} /> : aim === i && me && <Mark c={me} className="ghost" />}
          </button>
        );
      })}
      {line && <Strike cells={line} />}
    </div>
  );
}
