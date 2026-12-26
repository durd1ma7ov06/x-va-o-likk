// Dastlabki setka: kim kim bilan o'tirishi. 0-1, 2-3, 4-5... o'rinlar juft; son toq bo'lsa oxirgisi yolg'iz.
import { randomInt } from 'node:crypto';

export function shuffle<T>(a: T[]): T[] {
  const p = a.slice();
  for (let i = p.length - 1; i > 0; i--) { const j = randomInt(i + 1); [p[i], p[j]] = [p[j], p[i]]; }
  return p;
}
/**
 * Ro'yxat to'lib borayotganda: yangi odam tasodifiy o'ringa o'tiradi, u yerdagi odam oxiriga o'tadi.
 * Istalgan paytda natija to'liq tasodifiy qur'aga teng, lekin har safar ko'pi bilan bitta-ikkita juftlik o'zgaradi.
 */
export function grow(seats: (number | null)[], people: number[]): number[] {
  const want = new Set(people), s = seats.slice();
  for (let i = 0; i < s.length;) {
    if (s[i] !== null && want.has(s[i]!)) { i++; continue; }
    const last = s.pop()!;
    if (i < s.length) s[i] = last;
  }
  const have = new Set(s);
  for (const p of shuffle(people.filter((x) => !have.has(x)))) {
    const j = randomInt(s.length + 1);
    if (j === s.length) s.push(p); else { s.push(s[j]); s[j] = p; }
  }
  return s as number[];
}
/** Setka e'lon qilingach: to'liq juftliklarga tegilmaydi, faqat raqibsiz qolganlar va yangilar o'zaro juftlanadi. */
export function keep(seats: (number | null)[], people: number[]): number[] {
  const want = new Set(people), out: number[] = [], alone: number[] = [], spot: number[] = [];
  for (let i = 0; i < seats.length; i += 2) {
    const two = [seats[i], seats[i + 1] ?? null].filter((x): x is number => x !== null && want.has(x));
    if (two.length === 2) out.push(...two); else { alone.push(...two); spot.push(out.length); }
  }
  const have = new Set([...out, ...alone]);
  alone.push(...shuffle(people.filter((x) => !have.has(x))));
  // Yangi juftlik bo'shagan joyga qo'yiladi, qolganlar siljimaydi.
  let shift = 0;
  while (alone.length > 1) { const at = spot.shift(); const pair = alone.splice(0, 2); if (at === undefined) out.push(...pair); else { out.splice(at + shift, 0, ...pair); shift += 2; } }
  return [...out, ...alone];
}
/** O'rinlar ro'yxatidan har kimning raqibi (null: raqibsiz). */
export const partners = (s: number[]) => new Map(s.map((u, i) => [u, s[i ^ 1] ?? null]));
