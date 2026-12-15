// Every environment has to work with 2, 3 and 4 teams: flat open bases, and every base can reach every other.
const test = require('node:test');
const assert = require('node:assert');
const CC = require('./load');

function teamsFor(map, ai) { return CC.makeTeams({ map, aiTeams: ai }, map); }

for (const key of CC.MAP_KEYS) {
  for (const ai of [1, 2, 3]) {
    test(CC.MAPS[key].name + ' with ' + (ai + 1) + ' teams: bases flat, open and connected', () => {
      const w = new CC.World({ seed: 1, noAI: true, map: key, teams: teamsFor(key, ai) });
      assert.strictEqual(w.teams.length, ai + 1);
      assert.strictEqual(CC.MAP.key, key);
      for (const t of w.teams) {
        for (const p of [t.hq, t.pad, t.spawn].concat(t.turretSlots)) {
          assert.ok(CC.heightAt(p.x, p.z) < 0.05, t.name + ' spot on a hill at ' + p.x + ',' + p.z);
        }
        for (const p of [t.pad, t.spawn].concat(t.turretSlots)) {
          assert.ok(!w.grid.isBlocked(p.x, p.z), t.name + ' blocked spot at ' + p.x.toFixed(1) + ',' + p.z.toFixed(1));
        }
        for (const o of w.obstacles) {
          const gap = Math.max(Math.abs(o.x - t.hq.x) - (o.w + t.hq.w) / 2, Math.abs(o.z - t.hq.z) - (o.d + t.hq.d) / 2);
          assert.ok(gap > 1.5, t.name + ' base touches ' + o.kind + ' at ' + o.x + ',' + o.z);
          assert.ok(CC.pointBoxDist(t.pad.x, t.pad.z, o) > CC.PAD_RADIUS + 0.5, t.name + ' pad crowded by ' + o.kind + ' at ' + o.x + ',' + o.z);
        }
      }
      for (const a of w.teams) {
        assert.ok(w.grid.findPath(a.pad.x, a.pad.z, 0, 0), a.name + ' cannot reach the middle');
        for (const b of w.teams) {
          if (a !== b) assert.ok(w.grid.findPath(a.spawn.x, a.spawn.z, b.pad.x, b.pad.z), a.name + ' cannot reach ' + b.name);
        }
      }
    });
  }
}

test('random map picks each environment', () => {
  const seen = new Set();
  for (let i = 0; i < 40; i++) seen.add(CC.resolveMap({ map: 'random' }, () => (i % 4) / 4 + 0.1));
  assert.deepStrictEqual([...seen].sort(), CC.MAP_KEYS.slice().sort());
  assert.strictEqual(CC.resolveMap({ map: 'snow' }), 'snow');
});

test('deep snow and the ford slow units down, the frozen pond speeds them up', () => {
  function walk(map, x, z) {
    const w = new CC.World({ seed: 1, noAI: true, map, startUnits: 0, startCrates: 0, homeCrates: 0 });
    w.units.length = 0;
    const u = w.spawnUnit(1, 'trooper', x, z);
    w.setMove(u, x + 3, z, 0.1);
    for (let i = 0; i < 30; i++) w.update(1 / 60);
    return u.x - x;
  }
  const open = walk('hills', -24, 6);
  assert.ok(walk('snow', 7, 8.5) < open * 0.75, 'deep snow');
  assert.ok(walk('snow', -2, 0) > open * 1.1, 'ice');
  assert.ok(walk('river', -1.5, -2) < open * 0.6, 'ford');
});

test('river: deep water blocks walking but not shots', () => {
  const w = new CC.World({ seed: 1, noAI: true, map: 'river', startUnits: 0, startCrates: 0, homeCrates: 0 });
  w.units.length = 0;
  assert.ok(w.grid.isBlocked(-8, -2), 'water is not walkable');
  assert.ok(!w.grid.isBlocked(16, -2), 'bridge is walkable');
  assert.ok(w.lineOfSight(-11, 4, -11, -8), 'you can shoot across');
  const a = w.spawnUnit(0, 'trooper', -11, 2.5);
  const b = w.spawnUnit(1, 'trooper', -11, -6.5);
  for (let i = 0; i < 3; i++) { w.fireAt(a, b.x, b.z); a.cooldown = 0; for (let k = 0; k < 40; k++) w.update(1 / 60); }
  assert.ok(b.hp < b.maxHp, 'shots cross the river');
});

test('canyon walls block sight between lanes', () => {
  const w = new CC.World({ seed: 1, noAI: true, map: 'canyon' });
  // either side of the wall at 45 degrees, radius 20
  assert.ok(!w.lineOfSight(10, 18, 18, 10));
});
