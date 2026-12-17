const test = require('node:test');
const assert = require('node:assert');
const CC = require('./load');

function quietWorld(opts) {
  return new CC.World(Object.assign({ seed: 7, noAI: true, startCrates: 0, homeCrates: 0 }, opts || {}));
}
function groundCrate(w, x, z) {
  const c = { id: w.nextId++, x, y: CC.CRATE_SIZE / 2, z, state: 'ground', vy: 0, carrier: null, padTeam: null };
  w.crates.push(c);
  return c;
}
function step(w, seconds) { for (let i = 0; i < Math.round(seconds * 60); i++) w.update(1 / 60); }

test('a new world has three teams with units, HQs and empty pads', () => {
  const w = new CC.World({ seed: 1, noAI: true });
  assert.strictEqual(w.teams.length, 3);
  for (const t of w.teams) {
    assert.strictEqual(w.teamUnits(t.id, true).length, CC.START_UNITS);
    assert.strictEqual(t.hq.hp, CC.HQ_HP);
    assert.strictEqual(t.pad.crates.length, 0);
  }
  assert.ok(w.playerUnit(), 'player controls a unit');
  assert.strictEqual(w.playerUnit().team, 0);
  assert.strictEqual(w.crates.length, CC.START_CRATES + CC.HOME_CRATES * 3);
});

test('crates drop from the sky, land, and never inside walls', () => {
  const w = quietWorld();
  for (let i = 0; i < 40; i++) {
    const c = w.spawnCrate();
    assert.ok(c);
    assert.ok(!w.grid.isBlocked(c.x, c.z));
    assert.ok(Math.hypot(c.x, c.z) <= CC.CRATE_ZONE + 0.01);
  }
  const c = w.crates[0];
  assert.strictEqual(c.state, 'falling');
  step(w, CC.CRATE_DROP_HEIGHT / CC.CRATE_FALL_SPEED + 0.5);
  assert.strictEqual(c.state, 'ground');
});

test('crate drops take turns between the three sides', () => {
  const w = quietWorld();
  const sides = [0, 0, 0];
  for (let i = 0; i < 30; i++) sides[w.sideOf(w.spawnCrate().x, w.crates[w.crates.length - 1].z)]++;
  for (const s of sides) assert.ok(s >= 8, 'uneven crate drops: ' + sides);
});

test('field crates stop dropping at the limit', () => {
  const w = quietWorld();
  step(w, CC.CRATE_INTERVAL * (CC.MAX_FREE_CRATES + 10));
  assert.strictEqual(w.freeCrateCount(), CC.MAX_FREE_CRATES);
});

test('pick up a crate, carry it slower, and stack it on your pad', () => {
  const w = quietWorld();
  const u = w.playerUnit();
  const c = groundCrate(w, u.x + 0.5, u.z);
  assert.ok(w.playerToggleCarry());
  assert.strictEqual(u.carrying, c);
  assert.strictEqual(c.state, 'carried');
  // walk speed while carrying
  w.setInput({ moveX: 1, moveZ: 0 });
  const x0 = u.x;
  step(w, 1);
  assert.ok(u.x - x0 < u.speed * 0.9 && u.x - x0 > u.speed * CC.CARRY_SLOW * 0.7);
  // drop on the pad
  w.setInput({ moveX: 0 });
  const pad = w.teams[0].pad;
  u.x = pad.x; u.z = pad.z;
  assert.ok(w.playerToggleCarry());
  assert.strictEqual(pad.crates.length, 1);
  assert.strictEqual(c.state, 'pad');
  step(w, 0.1);
  assert.ok(Math.abs(c.y - CC.CRATE_SIZE / 2) < 1e-6);
});

test('dropping away from a pad leaves the crate on the ground', () => {
  const w = quietWorld();
  const u = w.playerUnit();
  u.x = 10; u.z = 10;
  groundCrate(w, 10.3, 10);
  w.playerToggleCarry();
  w.playerToggleCarry();
  assert.strictEqual(u.carrying, null);
  assert.strictEqual(w.crates[0].state, 'ground');
});

test('a pad holds at most MAX_STACK crates; the extra one stays on the ground', () => {
  const w = quietWorld();
  const u = w.playerUnit();
  const pad = w.teams[0].pad;
  for (let i = 0; i < CC.MAX_STACK + 1; i++) {
    u.x = pad.x; u.z = pad.z;
    groundCrate(w, u.x, u.z);
    assert.ok(w.tryPickup(u));
    w.tryDrop(u);
  }
  assert.strictEqual(pad.crates.length, CC.MAX_STACK);
  assert.strictEqual(w.crates.filter(c => c.state === 'ground').length, 1);
});

test('anyone can take the top crate off an enemy pad', () => {
  const w = quietWorld();
  const u = w.playerUnit();
  const red = w.teams[1].pad;
  const c1 = groundCrate(w, 0, 0), c2 = groundCrate(w, 0, 0);
  c1.state = 'pad'; c2.state = 'pad'; red.crates.push(c1, c2);
  u.x = red.x; u.z = red.z;
  assert.ok(w.tryPickup(u));
  assert.strictEqual(u.carrying, c2);
  assert.strictEqual(red.crates.length, 1);
});

test('stacking crates and building matches every recipe', () => {
  for (let n = 1; n <= CC.MAX_STACK; n++) {
    const w = quietWorld();
    const u = w.playerUnit();
    const team = w.teams[0];
    u.x = team.pad.x; u.z = team.pad.z;
    for (let i = 0; i < n; i++) { groundCrate(w, u.x, u.z); w.tryPickup(u); w.tryDrop(u); }
    const before = w.teamUnits(0).length;
    const r = w.tryBuild(u);
    assert.ok(r.ok, 'stack of ' + n + ': ' + r.reason);
    const recipe = CC.RECIPES[n];
    assert.strictEqual(r.recipe, recipe);
    assert.strictEqual(team.pad.crates.length, 0);
    assert.strictEqual(w.crates.length, 0, 'crates are used up');
    if (recipe.kind === 'weapon') {
      assert.strictEqual(u.weapon, 'rocket');
      assert.strictEqual(u.ammo, CC.WEAPONS.rocket.ammo);
      assert.strictEqual(w.teamUnits(0).length, before);
    } else {
      assert.strictEqual(w.teamUnits(0).length, before + 1);
      assert.strictEqual(r.unit.type, recipe.unit);
      assert.strictEqual(r.unit.team, 0);
    }
  }
});

test('build needs you on your pad, crates on it, and a short wait between builds', () => {
  const w = quietWorld();
  const u = w.playerUnit();
  const team = w.teams[0];
  assert.ok(!w.tryBuild(u).ok, 'off the pad');
  u.x = team.pad.x; u.z = team.pad.z;
  assert.ok(!w.tryBuild(u).ok, 'empty pad');
  for (let k = 0; k < 4; k++) { groundCrate(w, u.x, u.z); w.tryPickup(u); w.tryDrop(u); }
  assert.ok(w.tryBuild(u).ok);
  for (let k = 0; k < 2; k++) { groundCrate(w, u.x, u.z); w.tryPickup(u); w.tryDrop(u); }
  assert.ok(!w.tryBuild(u).ok, 'cooldown');
  team.buildCd = 0;
  assert.ok(w.tryBuild(u).ok);
});

test('a full squad cannot build more mobile units, and turrets need a free slot', () => {
  const w = quietWorld();
  const u = w.playerUnit();
  const team = w.teams[0];
  while (w.teamUnits(0, true).length < CC.MOBILE_CAP) w.spawnAtBase(team, 'trooper');
  u.x = team.pad.x; u.z = team.pad.z;
  for (let k = 0; k < 2; k++) { groundCrate(w, u.x, u.z); w.tryPickup(u); w.tryDrop(u); }
  const r = w.tryBuild(u);
  assert.ok(!r.ok);
  assert.strictEqual(team.pad.crates.length, 2, 'crates are kept when the build fails');
  // turrets ignore the squad limit but fill slots
  for (let t = 0; t < team.turretSlots.length; t++) {
    team.pad.crates.length = 0; w.crates.length = 0; team.buildCd = 0;
    for (let k = 0; k < 5; k++) { groundCrate(w, u.x, u.z); w.tryPickup(u); w.tryDrop(u); }
    assert.ok(w.tryBuild(u).ok);
  }
  team.pad.crates.length = 0; w.crates.length = 0; team.buildCd = 0;
  for (let k = 0; k < 5; k++) { groundCrate(w, u.x, u.z); w.tryPickup(u); w.tryDrop(u); }
  assert.ok(!w.tryBuild(u).ok, 'no free turret slot');
});

test('bases are weaker in a versus match than in Boss Raid, so 1-on-1 stays short', () => {
  const v = new CC.World({ seed: 2, noAI: true });
  const r = new CC.World({ seed: 2, noAI: true, raid: true, map: 'hills' });
  assert.ok(CC.HQ_HP < CC.RAID_HQ_HP);
  for (const t of v.teams) { assert.strictEqual(t.hq.hp, CC.HQ_HP); assert.strictEqual(t.hq.maxHp, CC.HQ_HP); }
  for (const t of r.teams) { assert.strictEqual(t.hq.hp, CC.RAID_HQ_HP); assert.strictEqual(t.hq.maxHp, CC.RAID_HQ_HP); }
});

test('a base calls 2 backup troopers each time it falls past 75%, 50% and 25% health, once each', () => {
  for (const raid of [false, true]) {
    const w = new CC.World({ seed: 2, noAI: true, startUnits: 0, startCrates: 0, homeCrates: 0, map: 'hills', raid });
    w.crateTimer = 1e9;
    const t = w.teams[1], hq = t.hq, max = hq.maxHp;
    const count = () => w.units.filter(u => u.alive && u.team === t.id && u.type === 'trooper').length;
    const backups = () => w.drainEvents().filter(e => e.type === 'baseBackup');
    w.drainEvents();
    w.damageHq(t, max * 0.2, null, null);
    assert.strictEqual(backups().length, 0, 'no backup at 80%');
    w.damageHq(t, max * 0.06, null, null);
    let b = backups();
    assert.strictEqual(b.length, 1, 'backup at 74%');
    assert.strictEqual(b[0].left, 75);
    assert.strictEqual(count(), 2, 'two troopers came');
    for (const id of b[0].units) { const u = w.units.find(x => x.id === id); assert.ok(CC.dist(u.x, u.z, t.spawn.x, t.spawn.z) < 2, 'at the base'); }
    // repairs do not re-arm a backup that has come
    hq.hp = max;
    w.damageHq(t, max * 0.3, null, null);
    assert.strictEqual(backups().length, 0, 'repaired and hit again: no second 75% backup');
    // one big hit past two marks calls both
    w.damageHq(t, max * 0.5, null, null);
    b = backups();
    assert.deepStrictEqual(b.map(e => e.left), [50, 25], 'raid ' + raid);
    assert.strictEqual(count(), 6);
    w.damageHq(t, max, null, null);
    assert.strictEqual(backups().length, 0, 'nothing more, even when the base falls');
    assert.strictEqual(t.backupsCalled, 3);
  }
});
