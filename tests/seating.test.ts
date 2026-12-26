import test from 'node:test';
import assert from 'node:assert/strict';
import { grow, keep, partners } from '../server/seating.ts';

const people = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
const same = (a: number[], b: number[]) => assert.deepEqual(a.slice().sort((x, y) => x - y), b.slice().sort((x, y) => x - y));
test("ro'yxat o'sganda va odam ketganda hamma bir martadan o'tiradi, ozgina juftlik o'zgaradi", () => {
  let s: number[] = [], all: number[] = [];
  for (let i = 1; i <= 200; i++) {
    const old = partners(s); all.push(i);
    if (i % 7 === 0) all = all.filter((x) => x !== i - 3);
    s = grow(s, all); same(s, all);
    const now = partners(s); let diff = 0; for (const [u, o] of old) if (now.has(u) && now.get(u) !== o) diff++;
    assert.ok(diff <= 6, `${diff} kishining raqibi o'zgardi`);
  }
});
test("qur'a adolatli: har kim har kimga teng ehtimol bilan tushadi", () => {
  const N = 6, runs = 30000, c = Array.from({ length: N + 1 }, () => Array(N + 1).fill(0)), alone = Array(6).fill(0);
  for (let r = 0; r < runs; r++) { let s: number[] = []; for (let i = 1; i <= N; i++) { s = grow(s, people(i)); if (i === 5) alone[s[4]]++; } for (const [u, o] of partners(s)) c[u][o!]++; }
  for (let a = 1; a <= N; a++) for (let b = 1; b <= N; b++) if (a !== b) assert.ok(Math.abs(c[a][b] / runs - 1 / (N - 1)) < 0.02, `${a}-${b}: ${c[a][b] / runs}`);
  for (let a = 1; a <= 5; a++) assert.ok(Math.abs(alone[a] / runs - 0.2) < 0.02);
});
test("e'lon qilingach to'liq juftliklar o'zgarmaydi", () => {
  assert.deepEqual(keep([1, 2, 3, 4, 5, 6], [1, 2, 4, 5, 6]), [1, 2, 5, 6, 4]);
  assert.deepEqual(keep([1, 2, 3, 4, 5, 6, 7, 8], [1, 3, 4, 5, 7, 8]), [1, 5, 3, 4, 7, 8]);
  assert.deepEqual(keep([1, 2, 3], [1, 2, 3, 4]), [1, 2, 3, 4]);
  assert.deepEqual(keep([null, 2, 3, 4], [2, 3, 4, 9]).slice(0, 4), [2, 9, 3, 4]);
  for (let r = 0; r < 300; r++) {
    const s = people(41), left = s.filter(() => Math.random() > 0.2), next = keep(s, [...left, 90, 91]); same(next, [...left, 90, 91]);
    const a = partners(s), b = partners(next); for (const u of left) if (left.includes(a.get(u)!)) assert.equal(b.get(u), a.get(u));
  }
});
