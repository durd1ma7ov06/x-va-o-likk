import { LINES, cellName, createEngine } from './engine.ts';

export type Level = 1 | 2 | 3;
type Side = 1 | -1;
const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const won = (b: number[], s: Side) => LINES.some((l) => l.every((i) => b[i] === s));
/** O'yinni oxirigacha hisoblaydi. */
function solve(b: number[], s: Side): number {
  if (won(b, -s as Side)) return -10;
  let best = -99;
  for (let i = 0; i < 9; i++) if (!b[i]) { b[i] = s; best = Math.max(best, -solve(b, -s as Side)); b[i] = 0; }
  // Uzoqroq yo'l arzonroq: tez yutadi, yutqazsa cho'zadi.
  return best === -99 ? 0 : best - Math.sign(best);
}

export function bestMove(history: string[], level: Level): string {
  const e = createEngine(history), s: Side = e.turn() === 'w' ? 1 : -1;
  const b: number[] = e.cells.map((c) => (c === 'w' ? 1 : c === 'b' ? -1 : 0));
  const free = b.flatMap((x, i) => (x ? [] : [i]));
  const wins = (c: Side) => free.filter((i) => { b[i] = c; const w = won(b, c); b[i] = 0; return w; });
  if (level < 3) {
    // Oson: yutuqni ko'radi, to'sishni ko'pincha unutadi. O'rta: ikkalasini ko'radi, lekin tuzoqni oldindan hisoblamaydi.
    const own = wins(s), foe = wins(-s as Side);
    if (own.length) return cellName(pick(own));
    if (foe.length && (level === 2 || Math.random() < 0.35)) return cellName(pick(foe));
    return cellName(level === 2 && !b[4] && Math.random() < 0.5 ? 4 : pick(free));
  }
  const score = free.map((i) => { b[i] = s; const v = -solve(b, -s as Side); b[i] = 0; return v; });
  const top = Math.max(...score);
  return cellName(pick(free.filter((_, k) => score[k] === top)));
}
