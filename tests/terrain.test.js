const test = require('node:test');
const assert = require('node:assert');
const CC = require('./load');

function arena() {
  const w = new CC.World({ seed: 3, noAI: true, startCrates: 0, homeCrates: 0, startUnits: 0 });
  w.units.length = 0;
  return w;
}
function step(w, seconds) { for (let i = 0; i < Math.round(seconds * 60); i++) w.update(1 / 60); }
const hill = CC.MAP.hills[0];

test('hills rise smoothly from the flat to a flat top', () => {
  assert.strictEqual(CC.heightAt(hill.x, hill.z), hill.h);
  assert.strictEqual(CC.heightAt(hill.x + hill.r2 + 0.1, hill.z), 0);
  const mid = CC.heightAt(hill.x + (hill.r + hill.r2) / 2, hill.z);
  assert.ok(mid > 0 && mid < hill.h);
});

test('bases, pads, spawns and turret spots sit on flat open ground', () => {
  const w = new CC.World({ seed: 1, noAI: true });
  for (const t of w.teams) {
    const spots = [t.hq, t.pad, t.spawn].concat(t.turretSlots);
    for (const p of spots) assert.strictEqual(CC.heightAt(p.x, p.z), 0, t.name + ' spot on a hill');
    for (const s of t.turretSlots) assert.ok(!w.grid.isBlocked(s.x, s.z), t.name + ' turret spot blocked');
  }
});

test('a hill crest blocks a shot between units on either side of it', () => {
  const w = arena();
  const a = { x: hill.x - hill.r2 - 1, z: hill.z }, b = { x: hill.x + hill.r2 + 1, z: hill.z };
  assert.ok(!w.lineOfSight(a.x, a.z, b.x, b.z));
  const me = w.spawnUnit(0, 'trooper', a.x, a.z);
  const foe = w.spawnUnit(1, 'trooper', b.x, b.z);
  w.fireAt(me, foe.x, foe.z);
  step(w, 1);
  assert.strictEqual(foe.hp, foe.maxHp, 'shot should hit the hill');
});

test('from the hilltop you see and hit units below', () => {
  const w = arena();
  const top = { x: hill.x, z: hill.z }, below = { x: hill.x + hill.r2 + 3, z: hill.z };
  assert.ok(w.lineOfSight(top.x, top.z, below.x, below.z));
  const me = w.spawnUnit(0, 'trooper', top.x, top.z);
  const foe = w.spawnUnit(1, 'trooper', below.x, below.z);
  w.fireAt(me, foe.x, foe.z);
  step(w, 1);
  assert.ok(foe.hp < foe.maxHp);
});

test('high ground adds range and damage', () => {
  const w = arena();
  const top = w.spawnUnit(0, 'trooper', hill.x, hill.z);
  const flat = w.spawnUnit(0, 'trooper', 20, 26);
  const base = CC.WEAPONS.blaster.range;
  assert.ok(w.rangeTo(top, hill.x + 15, hill.z) > base * 1.2);
  assert.strictEqual(w.rangeTo(flat, 20, 30), base);
  const p = w.fireAt(top, hill.x + 15, hill.z);
  assert.ok(p.dmg > CC.WEAPONS.blaster.dmg);
});

test('low rocks are cover on the flat but you can shoot over them from a hill', () => {
  const w = arena();
  // rock at (3.5, 9.5) stands on the slope south of the center hill
  const rock = CC.MAP.obstacles.find(o => o.x === 3.5 && o.z === 9.5);
  assert.ok(rock);
  assert.ok(!w.lineOfSight(3.5, 12, 3.5, 7.3), 'flat shot through the rock');
  assert.ok(w.lineOfSight(hill.x + 1, hill.z, 3.5, 14), 'hilltop shot over the rock');
});

test('mountains block movement and sight', () => {
  const w = arena();
  const m = CC.MAP.obstacles.find(o => o.kind === 'mountain');
  assert.ok(w.grid.isBlocked(m.x, m.z));
  assert.ok(!w.lineOfSight(m.x - m.w, m.z, m.x + m.w, m.z));
});

test('climbing is slower than walking on the flat', () => {
  const w = arena();
  const climber = w.spawnUnit(0, 'trooper', hill.x + hill.r2 + 0.5, hill.z);
  const walker = w.spawnUnit(0, 'trooper', 14, 30);
  w.spawnUnit(1, 'trooper', -30, -30);
  w.setMove(climber, hill.x, hill.z);
  w.setMove(walker, 14 - 10, 30);
  const c0 = climber.x, w0 = walker.x;
  step(w, 0.8);
  assert.ok(c0 - climber.x < w0 - walker.x, 'climber ' + (c0 - climber.x) + ' walker ' + (w0 - walker.x));
});

test('tank shells drop on the way and grenades land on hilltops', () => {
  const w = arena();
  const tank = w.spawnUnit(0, 'tank', 14, 30);
  const p = w.fireAt(tank, 14, 16);
  assert.ok(p.shell && p.vy > 0, 'shell starts upward');
  const g = w.spawnUnit(0, 'grenadier', hill.x + 10, hill.z);
  g.weapon = 'grenade';
  const foe = w.spawnUnit(1, 'trooper', hill.x, hill.z);
  w.fireAt(g, foe.x, foe.z);
  step(w, 1.6);
  assert.ok(foe.hp < foe.maxHp, 'grenade hit the hilltop');
});
