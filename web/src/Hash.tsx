import { LINES, type Color } from '../../shared/engine.ts';
import { Mark } from './Mark.tsx';

const RULES = ['M100.500 5C98 72 103 158 99 296', 'M200 3C203 96 197 190 201.500 297', 'M4 101C88 97 190 104 297 99', 'M3 199.500C104 203 208 196 296 201'];
/** Qo'lda tortilgan # panjara. */
export const Rules = () => <svg className="rules" viewBox="0 0 300 300" aria-hidden="true">{RULES.map((d) => <path key={d} d={d} />)}</svg>;
/** Yutgan chiziq(lar) ustidan ruchka bilan tortiladi. */
export function Strike({ cells }: { cells: number[] }) {
  const at = (i: number) => [(i % 3) * 100 + 50, Math.floor(i / 3) * 100 + 50];
  return (
    <svg className="strike" viewBox="0 0 300 300" aria-hidden="true">{LINES.filter((l) => l.every((i) => cells.includes(i))).map((l) => {
      const [x0, y0] = at(l[0]), [x1, y1] = at(l[2]), k = 0.19, dx = (x1 - x0) * k, dy = (y1 - y0) * k;
      return <path key={l.join()} pathLength={1} d={`M${x0 - dx} ${y0 - dy}Q${(x0 + x1) / 2 + 5} ${(y0 + y1) / 2 - 6} ${x1 + dx} ${y1 + dy}`} />;
    })}</svg>
  );
}
/** Bezak uchun o'ynalgan kichik o'yin: "x", "o" yoki "." */
export function Doodle({ cells = 'xo.oxo..x', className = '' }: { cells?: string; className?: string }) {
  const c = [...cells].map((x): Color | null => (x === 'x' ? 'w' : x === 'o' ? 'b' : null));
  const win = LINES.filter((l) => c[l[0]] && l.every((i) => c[i] === c[l[0]])).flat();
  return <div className={`doodle ${className}`} aria-hidden="true"><Rules />{c.map((x, i) => <span key={i}>{x && <Mark c={x} />}</span>)}{!!win.length && <Strike cells={win} />}</div>;
}
