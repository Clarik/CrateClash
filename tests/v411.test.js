// v4.11: auto aim, 2 vs 2 and crate stealing.
const test = require('node:test');
const assert = require('node:assert');
const CC = require('./load');

function duel(extra) {
  return new CC.World(Object.assign({ seed: 2, startUnits: 0, startCrates: 0, homeCrates: 0, map: 'hills', noAI: true }, extra || {}));
}

test('auto aim: picks the closest enemy it can reach, turns to it and fires by itself', () => {
  const w = duel({ autoAim: true });
  const me = w.spawnUnit(0, 'trooper', 0, 0);
  w.playerUnitId = me.id;
  const far = w.spawnUnit(1, 'trooper', 9, 0);
  const near = w.spawnUnit(1, 'trooper', 0, 6);
  assert.strictEqual(w.autoAimTarget(me), near, 'the closest one');
  let shots = 0;
  for (let i = 0; i < 90; i++) { w.update(1 / 60); shots += w.drainEvents().filter(e => e.type === 'shot' && e.unit === me.id).length; }
  assert.ok(shots >= 1, 'it fired without a click');
  assert.ok(me.autoTarget && me.autoTarget.unit === near.id, 'the target is shown');
  assert.ok(Math.abs(CC.angleDiff(me.facing, Math.atan2(near.x - me.x, near.z - me.z))) < 0.3, 'facing the target');
});

test('auto aim: off, or while you hold the mouse button, you aim yourself', () => {
  const w = duel({ autoAim: false });
  const me = w.spawnUnit(0, 'trooper', 0, 0);
  w.playerUnitId = me.id;
  w.spawnUnit(1, 'trooper', 0, 6);
  let shots = 0;
  for (let i = 0; i < 90; i++) { w.update(1 / 60); shots += w.drainEvents().filter(e => e.type === 'shot' && e.unit === me.id).length; }
  assert.strictEqual(shots, 0, 'no auto fire when it is off');
  w.autoAim = true;
  w.setInput({ fire: true, aimX: -10, aimZ: 0 });
  w.update(1 / 60);
  assert.ok(Math.abs(CC.angleDiff(me.facing, Math.atan2(-10, 0))) < 0.05, 'a held click aims where you point');
});

test('auto aim: nothing in reach, no target', () => {
  const w = duel({ autoAim: true });
  const me = w.spawnUnit(0, 'trooper', 0, 0);
  w.playerUnitId = me.id;
  w.spawnUnit(1, 'trooper', 40, 0);
  assert.strictEqual(w.autoAimTarget(me), null);
});

function pairsWorld(seed, mode) {
  const s = CC.normalizeSetup({ mode: mode || 'watch', map: 'hills', aiTeams: 3, pairs: true });
  return new CC.World({ seed, spectator: (mode || 'watch') === 'watch', map: 'hills', teams: CC.makeTeams(s, 'hills', () => 0.4), startUnits: 0, noAI: true });
}

test('2 vs 2: the setup keeps four teams in two sides, allies are not hostile', () => {
  const s = CC.normalizeSetup({ pairs: true, aiTeams: 1 });
  assert.strictEqual(s.pairs, true); assert.strictEqual(s.aiTeams, 3);
  assert.strictEqual(CC.normalizeSetup({ pairs: true, game: 'raid' }).pairs, false, 'versus only');
  const w = pairsWorld(1);
  assert.deepStrictEqual(w.sides, [0, 0, 1, 1]);
  assert.strictEqual(w.hostile(0, 1), false);
  assert.strictEqual(w.hostile(2, 3), false);
  assert.strictEqual(w.hostile(0, 2), true);
  assert.ok(CC.dist(w.teams[0].hq.x, w.teams[0].hq.z, w.teams[1].hq.x, w.teams[1].hq.z) < CC.dist(w.teams[0].hq.x, w.teams[0].hq.z, w.teams[2].hq.x, w.teams[2].hq.z) + 1, 'allies are neighbours');
});

test('2 vs 2: an ally\'s shot passes through your unit; an enemy\'s does not', () => {
  const w = pairsWorld(2);
  const mine = w.spawnUnit(0, 'trooper', 0, 0);
  const allyGun = w.spawnUnit(1, 'trooper', -6, 0);
  w.fireAt(allyGun, 6, 0);
  for (let i = 0; i < 60; i++) w.updateProjectiles ? w.updateProjectiles(1 / 60) : w.update(1 / 60);
  assert.strictEqual(mine.hp, mine.maxHp, 'no friendly fire between allies');
  allyGun.alive = false; // out of the way, so the enemy's shot has a clear line to your unit
  const foe = w.spawnUnit(2, 'trooper', -6, 0);
  w.fireAt(foe, 0, 0);
  for (let i = 0; i < 60; i++) w.updateProjectiles ? w.updateProjectiles(1 / 60) : w.update(1 / 60);
  assert.ok(mine.hp < mine.maxHp, 'the enemy shot hits');
});

test('2 vs 2: a fallen team\'s squad joins its ally; a side wins when both enemy bases fall', () => {
  const w = pairsWorld(3);
  const u = w.spawnUnit(1, 'heavy', 5, 5);
  w.damageHq(w.teams[1], 1e6, 2);
  w.update(1 / 60);
  assert.strictEqual(w.teams[1].alive, false);
  assert.strictEqual(u.team, 0, 'its heavy now fights for the ally');
  assert.strictEqual(w.result, null, 'the side still has a base');
  w.damageHq(w.teams[2], 1e6, 0); w.damageHq(w.teams[3], 1e6, 0);
  w.update(1 / 60);
  assert.strictEqual(w.result, 'over');
  assert.strictEqual(w.winnerSide, 0);
});

test('2 vs 2: nobody takes crates from an ally\'s pad', () => {
  const w = pairsWorld(4);
  const pad = w.teams[1].pad;
  const c = { id: w.nextId++, kind: 'normal', x: pad.x, y: 0, z: pad.z, state: 'pad', carrier: null, padTeam: 1 };
  w.crates.push(c); pad.crates.push(c);
  const u = w.spawnUnit(0, 'trooper', pad.x, pad.z);
  assert.strictEqual(w.tryPickup(u), false);
  const thief = w.spawnUnit(2, 'trooper', pad.x, pad.z);
  assert.strictEqual(w.tryPickup(thief), true, 'an enemy can');
  assert.strictEqual(thief.carrying.stolenFrom, 1, 'the crate is marked as stolen');
});

test('stealing: the robbed team sends its two closest units after the thief, and drops the chase once it is home', () => {
  const w = new CC.World({ seed: 6, startUnits: 0, startCrates: 0, homeCrates: 0, map: 'hills' });
  CC.AI.init(w);
  const red = w.teams[1];
  const guards = [0, 1, 2].map(k => w.spawnUnit(1, 'trooper', red.hq.x + 4 + k * 2, red.hq.z + 3));
  const pad = red.pad;
  const c = { id: w.nextId++, kind: 'normal', x: pad.x, y: 0, z: pad.z, state: 'pad', carrier: null, padTeam: 1 };
  w.crates.push(c); pad.crates.push(c);
  const thief = w.spawnUnit(2, 'trooper', pad.x, pad.z);
  assert.ok(w.tryPickup(thief));
  CC.AI.assignChasers(w, red, w.teamUnits(1, true));
  assert.strictEqual(guards.filter(g => g.chase === thief.id).length, CC.THIEF_CHASE.chasers);
  w.tryDrop(thief);
  assert.strictEqual(c.stolenFrom, null, 'dropped: no longer a stolen crate in hand');
  CC.AI.assignChasers(w, red, w.teamUnits(1, true));
  assert.ok(guards.every(g => g.chase == null), 'the chase ends');
});
