// The AI's choices should change with the situation. Each test sets up a scene and checks the decision.
const test = require('node:test');
const assert = require('node:assert');
const CC = require('./load');

function arena(opts) {
  const w = new CC.World(Object.assign({ seed: 4, startCrates: 0, homeCrates: 0, startUnits: 0 }, opts || {}));
  w.units.length = 0;
  w.crates.length = 0;
  w.playerUnitId = null;
  return w;
}
function step(w, seconds) { for (let i = 0; i < Math.round(seconds * 60); i++) w.update(1 / 60); }
function army(w, team, types, x, z) {
  return types.map((t, i) => w.spawnUnit(team, t, x + (i % 4) * 1.5, z + Math.floor(i / 4) * 1.5));
}

test('target choice: smart units finish off the weak one at the same distance', () => {
  const w = arena();
  const me = w.spawnUnit(1, 'trooper', 0, 22);
  const healthy = w.spawnUnit(0, 'trooper', -6, 22);
  const hurt = w.spawnUnit(0, 'trooper', 6, 22);
  hurt.hp = 20;
  assert.strictEqual(w.findTarget(me), hurt);
});

test('target choice: a rocket goes for the tank, a minigun for the trooper', () => {
  const w = arena();
  const tank = w.spawnUnit(0, 'tank', -5, 22);
  const trooper = w.spawnUnit(0, 'trooper', 5, 22);
  const rocketeer = w.spawnUnit(1, 'trooper', 0, 18);
  rocketeer.weapon = 'rocket'; rocketeer.ammo = 5;
  const gunner = w.spawnUnit(1, 'heavy', 0, 18.5);
  assert.strictEqual(w.findTarget(rocketeer), tank);
  assert.strictEqual(w.findTarget(gunner), trooper);
});

test('target choice: teammates focus the enemy someone is already shooting', () => {
  const w = arena();
  const a = w.spawnUnit(0, 'trooper', -4, 22);
  const b = w.spawnUnit(0, 'trooper', 4, 22);
  const me = w.spawnUnit(1, 'trooper', 0, 16);
  const pals = [w.spawnUnit(1, 'trooper', 1, 16), w.spawnUnit(1, 'trooper', -1, 16)];
  pals.forEach(p => { p.target = b; });
  assert.strictEqual(w.findTarget(me), b);
  pals.forEach(p => { p.target = a; });
  assert.strictEqual(w.findTarget(me), a);
});

test('Easy AI just shoots the nearest enemy', () => {
  const w = arena({ difficulty: 'easy' });
  const me = w.spawnUnit(1, 'trooper', 0, 22);
  const near = w.spawnUnit(0, 'trooper', -4, 22);
  const hurt = w.spawnUnit(0, 'trooper', 7, 22);
  hurt.hp = 10;
  assert.strictEqual(w.findTarget(me), near);
});

test('counter-building: tanks on the field make rockets and tanks score highest, swarms of troopers make heavies', () => {
  const w = arena();
  w.time = 200;
  const red = w.teams[1];
  const mine = army(w, 1, ['trooper', 'trooper', 'trooper', 'trooper'], -20, -10);
  army(w, 0, ['tank', 'tank', 'tank'], 0, 22);
  let s = CC.AI.buildScores(w, red, mine);
  const best = k => Object.keys(k).sort((a, b) => k[b] - k[a])[0];
  assert.ok(['1', '6'].includes(best(s)), 'vs tanks best was ' + best(s) + ' ' + JSON.stringify(s));
  w.units = w.units.filter(u => u.team !== 0);
  army(w, 0, ['trooper', 'trooper', 'trooper', 'trooper', 'trooper', 'trooper'], 0, 22);
  s = CC.AI.buildScores(w, red, mine);
  assert.strictEqual(best(s), '4', 'vs troopers ' + JSON.stringify(s));
});

test('counter-building: raids on the base make turrets attractive, more so for the turtling team', () => {
  const w = arena();
  w.time = 200;
  const mine = army(w, 2, ['trooper', 'trooper', 'trooper', 'trooper'], 20, -10);
  const gold = w.teams[2];
  CC.AI.thinkTeam(w, gold);
  const calm = CC.AI.buildScores(w, gold, mine)[5];
  army(w, 0, ['heavy', 'heavy', 'trooper'], gold.hq.x - 6, gold.hq.z + 4);
  CC.AI.thinkTeam(w, gold);
  const raided = CC.AI.buildScores(w, gold, mine)[5];
  assert.ok(raided > calm * 2, 'turret score ' + calm + ' -> ' + raided);
  const red = w.teams[1];
  red.brain.threatPower = gold.brain.threatPower;
  assert.ok(CC.AI.buildScores(w, red, mine)[5] < raided, 'Red (raider) cares less about turrets');
});

test('strategy: a team attacks only when it clearly outguns the target', () => {
  const w = arena();
  w.time = 300;
  const red = w.teams[1];
  army(w, 1, ['trooper', 'trooper', 'trooper', 'trooper', 'trooper'], -18, -8);
  // both enemies dug in: stay home
  army(w, 0, ['heavy', 'heavy', 'heavy', 'heavy', 'tank'], 0, 24);
  army(w, 2, ['heavy', 'heavy', 'heavy', 'heavy', 'tank'], 22, -12);
  CC.AI.thinkTeam(w, red);
  assert.strictEqual(red.brain.mode, 'build');
  // Gold's army leaves home: its base is now the weak spot
  w.teamUnits(2, true).forEach(u => { u.x = 0; u.z = 10; });
  red.brain.lastAttackEnd = -99;
  CC.AI.thinkTeam(w, red);
  assert.strictEqual(red.brain.mode, 'attack');
  assert.strictEqual(red.brain.attackTeam, 2);
});

test('strategy: raiders at home pull the nearest fighters back to defend', () => {
  const w = arena();
  w.time = 300;
  const red = w.teams[1];
  const mine = army(w, 1, ['trooper', 'trooper', 'heavy', 'heavy', 'grenadier', 'trooper'], -10, -4);
  CC.AI.thinkTeam(w, red);
  const before = mine.filter(u => u.role === 'defend').length;
  army(w, 0, ['heavy', 'heavy'], red.hq.x + 6, red.hq.z + 4);
  CC.AI.thinkTeam(w, red);
  const defenders = mine.filter(u => u.role === 'defend');
  assert.ok(red.brain.threatPower > 0);
  assert.ok(defenders.length >= 2, 'defenders ' + defenders.length);
  red.brain.mode = 'attack'; red.brain.wave = 'go'; red.brain.attackTeam = 0;
  w.teamUnits(1, true).forEach(u => { u.role = 'attack'; u.x = 0; u.z = 12; });
  CC.AI.thinkTeam(w, red);
  assert.strictEqual(red.brain.mode, 'build', 'attack called off to save the base (was ' + before + ' defenders)');
});

test('strategy: a wave that is losing the fight falls back', () => {
  const w = arena();
  w.time = 300;
  const red = w.teams[1];
  const wave = army(w, 1, ['trooper', 'trooper', 'trooper', 'trooper'], 0, 14);
  wave.forEach(u => { u.role = 'attack'; });
  red.brain.mode = 'attack'; red.brain.wave = 'go'; red.brain.attackTeam = 0;
  CC.AI.strategy(w, red, wave, CC.AI.sizeUp(w, red));
  assert.strictEqual(red.brain.mode, 'attack', 'nothing in the way yet');
  army(w, 0, ['tank', 'tank', 'heavy', 'heavy'], 0, 20);
  let events = [];
  CC.AI.strategy(w, red, wave, CC.AI.sizeUp(w, red));
  events = w.drainEvents().map(e => e.type);
  assert.strictEqual(red.brain.mode, 'build');
  assert.ok(events.includes('retreatWave'));
});

test('badly hurt units fall back to base to heal; healthy ones keep fighting', () => {
  const w = arena();
  const red = w.teams[1];
  const hurt = w.spawnUnit(1, 'trooper', 0, 12);
  const fine = w.spawnUnit(1, 'trooper', 1.5, 12);
  w.spawnUnit(0, 'trooper', 0, 22);
  hurt.hp = 20;
  hurt.role = fine.role = 'attack';
  red.brain.mode = 'attack'; red.brain.wave = 'go'; red.brain.attackTeam = 0;
  CC.AI.act(w, hurt);
  CC.AI.act(w, fine);
  assert.ok(hurt.retreating && !fine.retreating);
  const d0 = Math.hypot(hurt.x - red.hq.x, hurt.z - red.hq.z);
  w.noAI = true; // keep roles fixed, just walk
  step(w, 2);
  assert.ok(Math.hypot(hurt.x - red.hq.x, hurt.z - red.hq.z) < d0 - 5, 'heading home');
});

test('units step out of the way of a grenade about to land on them', () => {
  const w = arena();
  const u = w.spawnUnit(1, 'trooper', 0, 22);
  const thrower = w.spawnUnit(0, 'grenadier', 0, 32 - 20);
  thrower.x = 0; thrower.z = 12;
  w.fireAt(thrower, u.x, u.z);
  const p = w.projectiles[0];
  p.ttl = 1; // about to land
  u.role = 'defend';
  CC.AI.act(w, u);
  assert.ok(u.dodging);
  assert.ok(Math.hypot(u.moveTo.x - p.tx, u.moveTo.z - p.tz) > p.splash, 'moves clear of the blast');
});

test('a fighter near a hill climbs it to shoot from high ground', () => {
  const w = arena();
  const hill = CC.MAP.hills[0];
  const u = w.spawnUnit(1, 'trooper', hill.x + hill.r2 + 0.5, hill.z);
  w.spawnUnit(0, 'trooper', hill.x + 14, hill.z + 1);
  const spot = CC.AI.firingSpot(w, u, hill.x + 14, hill.z + 1);
  assert.ok(spot, 'found a better spot');
  assert.ok(CC.heightAt(spot.x, spot.z) > CC.heightAt(u.x, u.z) + 0.5, 'spot is higher');
});

test('a hurt grenadier lobs from behind a rock instead of standing in the open', () => {
  const w = arena();
  // rock at (12, 6): stand east of it with the enemy farther east, cover is to the west
  const u = w.spawnUnit(1, 'grenadier', 14.5, 6);
  u.hp = u.maxHp * 0.4;
  const spot = CC.AI.firingSpot(w, u, 22, 6);
  assert.ok(spot, 'found cover');
  assert.ok(!w.lineOfSight(22, 6, spot.x, spot.z), 'enemy cannot see the spot');
  assert.ok(CC.dist(spot.x, spot.z, 22, 6) <= CC.WEAPONS.grenade.range, 'still in throwing range');
  u.hp = u.maxHp;
  const calm = CC.AI.firingSpot(w, u, 22, 6);
  assert.ok(!calm || w.lineOfSight(22, 6, calm.x, calm.z), 'a healthy one does not bother hiding');
});

test('gatherers grab a repair kit when the base is damaged and ignore it when it is fine', () => {
  const w = arena();
  w.time = 50;
  const red = w.teams[1];
  const u = w.spawnUnit(1, 'trooper', red.pad.x + 2, red.pad.z + 2);
  const kit = { id: w.nextId++, kind: 'repair', x: red.pad.x + 6, z: red.pad.z + 5, y: 0.45, state: 'ground', vy: 0, carrier: null, padTeam: null };
  const crate = { id: w.nextId++, kind: 'normal', x: red.pad.x + 8, z: red.pad.z + 8, y: 0.45, state: 'ground', vy: 0, carrier: null, padTeam: null };
  w.crates.push(kit, crate);
  u.role = 'gather';
  CC.AI.act(w, u);
  assert.strictEqual(u.crateTarget, crate, 'base is fine: plain crate');
  red.hq.hp = red.hq.maxHp * 0.4;
  u.crateTarget = null;
  CC.AI.act(w, u);
  assert.strictEqual(u.crateTarget, kit, 'base hurt: repair kit');
});

test('long-range units keep their distance from shorter-ranged enemies', () => {
  const w = arena();
  const sniper = w.spawnUnit(1, 'trooper', -20, 24);
  sniper.weapon = 'sniper'; sniper.ammo = 8;
  sniper.role = 'defend';
  sniper.spotT = 1e9; // judge only the range keeping
  w.spawnUnit(0, 'trooper', -10, 24);
  CC.AI.act(w, sniper);
  assert.ok(sniper.moveTo && sniper.moveTo.x < sniper.x, 'backs away');
});
