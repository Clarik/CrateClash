const test = require('node:test');
const assert = require('node:assert');
const CC = require('./load');

test('seeded random numbers repeat for the same seed', () => {
  const a = CC.makeRng(42), b = CC.makeRng(42), c = CC.makeRng(43);
  const sa = [a.next(), a.next(), a.next()];
  assert.deepStrictEqual(sa, [b.next(), b.next(), b.next()]);
  assert.notDeepStrictEqual(sa, [c.next(), c.next(), c.next()]);
  for (let i = 0; i < 1000; i++) { const v = a.next(); assert.ok(v >= 0 && v < 1); }
});

test('weighted pick never returns a zero-weight entry', () => {
  const r = CC.makeRng(1);
  for (let i = 0; i < 500; i++) assert.notStrictEqual(r.weighted([['a', 1], ['b', 0], ['c', 2]]), 'b');
});

test('segment against box', () => {
  const box = { x: 0, z: 0, w: 2, d: 2 };
  assert.ok(CC.segmentHitsBox(-5, 0, 5, 0, box) > 0);
  assert.strictEqual(CC.segmentHitsBox(-5, 3, 5, 3, box), -1);
  assert.strictEqual(CC.segmentHitsBox(-5, 0, -3, 0, box), -1);
  assert.strictEqual(CC.segmentHitsBox(0, 0, 5, 5, box), 0);
});

test('point to box distance', () => {
  const box = { x: 0, z: 0, w: 4, d: 2 };
  assert.strictEqual(CC.pointBoxDist(0, 0, box), 0);
  assert.strictEqual(CC.pointBoxDist(5, 0, box), 3);
  assert.ok(Math.abs(CC.pointBoxDist(5, 4, box) - Math.sqrt(18)) < 1e-9);
});

test('angle difference wraps the short way', () => {
  assert.ok(Math.abs(CC.angleDiff(3, -3) - (2 * Math.PI - 6)) < 1e-9);
  assert.ok(Math.abs(CC.angleDiff(0, 1) - 1) < 1e-9);
});
