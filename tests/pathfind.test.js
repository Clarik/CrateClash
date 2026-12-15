const test = require('node:test');
const assert = require('node:assert');
const CC = require('./load');

const wall = { x: 0, z: 0, w: 2, d: 12 };

test('grid marks walls and arena edges as blocked', () => {
  const g = new CC.Grid(20, 1, [wall], 0.5);
  assert.ok(g.isBlocked(0, 0));
  assert.ok(g.isBlocked(0.9, 3));
  assert.ok(!g.isBlocked(4, 0));
  assert.ok(g.isBlockedCell(-1, 0) && g.isBlockedCell(0, g.n));
});

test('path goes around a wall and every step is walkable', () => {
  const g = new CC.Grid(20, 1, [wall], 0.5);
  const p = g.findPath(-5, 0, 5, 0);
  assert.ok(p && p.length >= 2, 'needs at least one corner');
  const last = p[p.length - 1];
  assert.ok(Math.abs(last.x - 5) < 0.01 && Math.abs(last.z) < 0.01);
  let ax = -5, az = 0;
  for (const pt of p) { assert.ok(g.lineClear(ax, az, pt.x, pt.z), 'segment crosses a wall'); ax = pt.x; az = pt.z; }
});

test('a goal inside a wall ends at the nearest open cell', () => {
  const g = new CC.Grid(20, 1, [wall], 0.5);
  const p = g.findPath(-5, 0, 0, 0);
  const last = p[p.length - 1];
  assert.ok(!g.isBlocked(last.x, last.z));
  assert.ok(Math.abs(last.x) < 3);
});

test('the real arena connects every base to the center', () => {
  const world = new CC.World({ seed: 1, noAI: true });
  for (const t of world.teams) {
    for (const o of world.teams) {
      const p = world.grid.findPath(t.spawn.x, t.spawn.z, o.pad.x, o.pad.z);
      assert.ok(p, t.name + ' cannot reach ' + o.name);
    }
    assert.ok(!world.grid.isBlocked(t.pad.x, t.pad.z), t.name + ' pad is inside a wall');
    assert.ok(!world.grid.isBlocked(t.spawn.x, t.spawn.z), t.name + ' spawn is inside a wall');
  }
});
