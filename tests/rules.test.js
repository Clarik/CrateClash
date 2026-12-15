const test = require('node:test');
const assert = require('node:assert');
const CC = require('./load');

function arena() {
  const w = new CC.World({ seed: 3, noAI: true, startCrates: 0, homeCrates: 0, startUnits: 0 });
  w.units.length = 0;
  return w;
}
function step(w, seconds) { for (let i = 0; i < Math.round(seconds * 60); i++) w.update(1 / 60); }

test('weapons counter armor: rockets crack heavies, guns shred infantry', () => {
  assert.ok(CC.damageMult('rocket', 'heavy') > CC.damageMult('blaster', 'heavy'));
  assert.ok(CC.damageMult('minigun', 'light') > CC.damageMult('minigun', 'heavy'));
  assert.ok(CC.damageMult('grenade', 'structure') > CC.damageMult('blaster', 'structure'));
  const w = arena();
  const tank = w.spawnUnit(1, 'tank', 0, 20);
  const trooper = w.spawnUnit(1, 'trooper', 10, 20);
  w.damageUnit(tank, 50, 0, 'rocket');
  w.damageUnit(trooper, 50, 0, 'rocket');
  assert.strictEqual(tank.maxHp - tank.hp, 80);
  assert.strictEqual(trooper.maxHp - trooper.hp, 30);
});

test('a repair kit on your own pad fixes the base and heals units nearby', () => {
  const w = arena();
  const team = w.teams[0];
  team.hq.hp = 400;
  const u = w.spawnUnit(0, 'trooper', team.pad.x, team.pad.z);
  u.hp = 20;
  const kit = { id: w.nextId++, kind: 'repair', x: u.x, z: u.z, y: 0, state: 'ground', vy: 0, carrier: null, padTeam: null };
  w.crates.push(kit);
  assert.ok(w.tryPickup(u));
  assert.ok(w.tryDrop(u));
  assert.strictEqual(team.hq.hp, 400 + CC.REPAIR_HQ);
  assert.ok(u.hp > 60, 'unit healed to ' + u.hp);
  assert.strictEqual(team.pad.crates.length, 0, 'a kit never stacks');
  assert.ok(w.crates.indexOf(kit) < 0, 'kit used up');
});

test('a repair kit dropped on an enemy pad just lands on the ground', () => {
  const w = arena();
  const enemyPad = w.teams[1].pad;
  const u = w.spawnUnit(0, 'trooper', enemyPad.x, enemyPad.z);
  const kit = { id: w.nextId++, kind: 'repair', x: u.x, z: u.z, y: 0, state: 'ground', vy: 0, carrier: null, padTeam: null };
  w.crates.push(kit);
  w.tryPickup(u); w.tryDrop(u);
  assert.strictEqual(kit.state, 'ground');
  assert.strictEqual(w.teams[1].hq.hp, CC.HQ_HP);
});

test('an armory crate hands its finder a special gun with limited ammo', () => {
  const w = arena();
  const u = w.spawnUnit(0, 'trooper', 0, 20);
  w.crates.push({ id: w.nextId++, kind: 'armory', x: 0.5, z: 20, y: 0, state: 'ground', vy: 0, carrier: null, padTeam: null });
  assert.ok(w.tryPickup(u));
  assert.ok(CC.ARMORY_GUNS.indexOf(u.weapon) >= 0, 'got ' + u.weapon);
  assert.ok(u.ammo > 0);
  assert.strictEqual(u.carrying, null);
});

test('the scattergun fires a spread of pellets', () => {
  const w = arena();
  const u = w.spawnUnit(0, 'trooper', 0, 20);
  u.weapon = 'scatter'; u.ammo = 5;
  w.fireAt(u, 5, 20);
  assert.strictEqual(w.projectiles.length, CC.WEAPONS.scatter.pellets);
  assert.strictEqual(u.ammo, 4);
});

test('units resting near their own base heal, but not right after being hit', () => {
  const w = arena();
  const hq = w.teams[0].hq;
  const u = w.spawnUnit(0, 'trooper', hq.x + 4, hq.z - 4);
  w.spawnUnit(1, 'trooper', -30, -30);
  u.hp = 40;
  u.hurtT = w.time;
  step(w, 1);
  assert.strictEqual(u.hp, 40);
  step(w, 4);
  assert.ok(u.hp > 45, 'healed to ' + u.hp);
});

test('drops include repair kits and armory crates now and then', () => {
  const w = new CC.World({ seed: 9, noAI: true });
  const kinds = {};
  for (let i = 0; i < 300; i++) {
    const c = w.spawnCrate();
    if (c) { kinds[c.kind] = (kinds[c.kind] || 0) + 1; w.crates.splice(w.crates.indexOf(c), 1); }
  }
  assert.ok(kinds.normal > 200 && kinds.repair > 10 && kinds.armory > 5, JSON.stringify(kinds));
});
