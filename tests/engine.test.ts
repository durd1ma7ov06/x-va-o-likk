import test from 'node:test';
import assert from 'node:assert/strict';
import { LINES, cellIndex, cellName, createEngine, other } from '../shared/engine.ts';
import { bestMove } from '../shared/ai.ts';

test('katak nomlari', () => {
  for (let i = 0; i < 9; i++) assert.equal(cellIndex(cellName(i)), i);
  for (const bad of ['', 'd1', 'a4', 'a0', 'a11', 'A1', 'a1 ']) assert.equal(cellIndex(bad), -1);
});
test("har bir chiziqda yutadi, band katak va tugagan o'yinda yurib bo'lmaydi", () => {
  assert.equal(new Set(LINES.map(String)).size, 8);
  for (const l of LINES) {
    const e = createEngine(), rest = [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((i) => !l.includes(i));
    e.play(cellName(l[0]));
    assert.equal(e.play(cellName(l[0])), false);
    for (const i of [rest[0], l[1], rest[1], l[2]]) assert.ok(e.play(cellName(i)));
    assert.deepEqual(e.result(), { winner: 'w', reason: 'line' });
    assert.deepEqual([...e.line()!].sort(), [...l].sort());
    assert.equal(e.play(cellName(rest[2])), false);
  }
});
test("doska to'lsa durang, oxirgi katakda yutsa g'alaba", () => {
  assert.deepEqual(createEngine(['a1', 'b1', 'c1', 'b2', 'a2', 'c2', 'b3', 'a3', 'c3']).result(), { winner: null, reason: 'full' });
  assert.equal(createEngine(['a1', 'b1', 'b2', 'c1', 'a2', 'a3', 'b3', 'c2', 'c3']).result()?.winner, 'w');
});
test("hal qiluvchi o'yin: to'rtinchi belgi eng eskisini o'chiradi", () => {
  const e = createEngine(['a1', 'b1', 'b2', 'c3', 'c2'], true);
  assert.equal(e.fading(), null); e.play('a2');
  assert.equal(e.fading(), 0);
  assert.equal(e.play('a1'), false); // o'chadigan katak yurish paytida hali band
  assert.ok(e.play('a3'));
  assert.equal(e.cells[0], null);
  assert.equal(e.cells.filter((c) => c === 'w').length, 3);
  // a1 o'chgani uchun a1-b2-c3 chizig'i yig'ilmaydi.
  const f = createEngine(['a1', 'b1', 'b2', 'c1', 'a2', 'a3', 'c3'], true);
  assert.equal(f.result(), null);
  for (let n = 0; n < 200 && !f.result(); n++) { const free = f.cells.flatMap((c, i) => (c ? [] : [i])); f.play(cellName(free[n % free.length])); assert.notEqual(f.result()?.reason, 'full'); }
});
test("qiyin daraja hech qachon yutqazmaydi, hamma daraja yutuqni oladi, o'rta va qiyin to'sadi", () => {
  // Raqibning barcha mumkin bo'lgan yurishlari
  const walk = (h: string[], me: 'w' | 'b'): void => {
    const e = createEngine(h), r = e.result();
    if (r) return assert.notEqual(r.winner, other(me));
    if (e.turn() === me) return walk([...h, bestMove(h, 3)], me);
    e.cells.forEach((c, i) => { if (!c) walk([...h, cellName(i)], me); });
  };
  walk([], 'w'); walk([], 'b');
  for (const l of [1, 2, 3] as const) assert.equal(bestMove(['a1', 'a2', 'b1', 'b2'], l), 'c1');
  for (const l of [2, 3] as const) assert.equal(bestMove(['a1', 'b2', 'b1'], l), 'c1');
});
