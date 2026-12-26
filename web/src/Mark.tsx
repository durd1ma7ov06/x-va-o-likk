import type { CSSProperties } from 'react';
import type { Color } from '../../shared/engine.ts';

/** Ruchkada chizilgan X va flomasterda chizilgan O. Yangi qo'yilgani chizilib chiqadi (pathLength = 1). */
const INK: Record<Color, string[]> = {
  w: ['M23 21C38 37 59 61 78 79', 'M79 22C63 37 40 60 21 78'],
  b: ['M57 19C34 14 16 31 17 52C18 73 36 84 55 82C74 80 85 64 83 47C81 29 66 18 45 22'],
};
export function Mark({ c, className = '', style }: { c: Color; className?: string; style?: CSSProperties }) {
  return (
    <svg className={`mark ${c} ${className}`} style={style} viewBox="0 0 100 100" aria-hidden="true">
      {INK[c].map((d) => <path key={d} d={d} pathLength={1} />)}
    </svg>
  );
}
