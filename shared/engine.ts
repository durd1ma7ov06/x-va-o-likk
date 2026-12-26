// X va O qoidalari: 3x3 doska, uchta ketma-ket. Ichkarida 'w' = X (birinchi yuradi), 'b' = O.
export type Color = 'w' | 'b';
export type GameKind = 'classic';
export interface Result { winner: Color | null; reason: 'line' | 'full' }
export const N = 3;
export const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');
export const sign = (c: Color) => (c === 'w' ? 'X' : 'O');
export const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];

/** Yurish yozuvi: ustun harfi va yuqoridan qator raqami, masalan "b2". */
export const cellName = (i: number) => 'abc'[i % N] + (Math.floor(i / N) + 1);
export const cellIndex = (id: string) => (/^[abc][123]$/.test(id) ? (Number(id[1]) - 1) * N + 'abc'.indexOf(id[0]) : -1);

/**
 * vanish: hal qiluvchi o'yin. Har kimning faqat oxirgi 3 ta belgisi qoladi, to'rtinchisi qo'yilganda eng eskisi o'chadi.
 * Shunda doska to'lmaydi va durang bo'lmaydi.
 */
export class Engine {
  vanish: boolean;
  history: string[] = [];
  cells: (Color | null)[] = Array(N * N).fill(null);
  private marks: Record<Color, number[]> = { w: [], b: [] };
  private won: number[] | null = null;
  constructor(vanish = false) { this.vanish = vanish; }
  turn(): Color { return this.history.length % 2 ? 'b' : 'w'; }
  canPlay(i: number) { return !this.won && this.cells[i] === null; }
  play(id: string): boolean {
    const i = cellIndex(id), c = this.turn();
    if (i < 0 || !this.canPlay(i)) return false;
    const old = this.fading();
    if (old !== null) { this.cells[old] = null; this.marks[c].shift(); }
    this.cells[i] = c;
    this.marks[c].push(i);
    this.history.push(id);
    const lines = LINES.filter((l) => l.every((x) => this.cells[x] === c));
    if (lines.length) this.won = [...new Set(lines.flat())];
    return true;
  }
  /** Navbatdagi o'yinchi yursa o'chadigan belgi. */
  fading(): number | null {
    const m = this.marks[this.turn()];
    return this.vanish && !this.won && m.length >= 3 ? m[0] : null;
  }
  /** Yutgan chiziq kataklari. */
  line(): number[] | null { return this.won; }
  last(): number | null { const h = this.history.at(-1); return h ? cellIndex(h) : null; }
  result(): Result | null {
    if (this.won) return { winner: other(this.turn()), reason: 'line' };
    return this.cells.includes(null) ? null : { winner: null, reason: 'full' };
  }
}

export function createEngine(moves: string[] = [], vanish = false): Engine {
  const e = new Engine(vanish);
  for (const m of moves) if (!e.play(m)) throw new Error(`Noto'g'ri yurish: ${m}`);
  return e;
}
