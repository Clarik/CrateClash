const test = require('node:test');
const assert = require('node:assert');
const CC = require('./load');

function arena() {
  const w = new CC.World({ seed: 3, noAI: true, startCrates: 0, homeCrates: 0, startUnits: 0 });
  w.units.length = 0;
  return w;
}
function step(w, seconds) { for (let i = 0; i < Math.round(seconds * 60); i++) w.update(1 / 60); }

// Open ground away from rocks and bases.
const A = { x: -14, z: 24 }, B = { x: -4, z: 24 };

test('a shot travels and damages an enemy', () => {
  const w = arena();
  const me = w.spawnUnit(0, 'trooper', A.x, A.z);
  const foe = w.spawnUnit(1, 'trooper', B.x, B.z);
  w.playerUnitId = me.id;
  w.fireAt(me, foe.x, foe.z);
  assert.strictEqual(w.projectiles.length, 1);
  step(w, 0.6);
  assert.ok(foe.hp < foe.maxHp, 'enemy took damage');
});

test('no friendly fire', () => {
  const w = arena();
  const me = w.spawnUnit(0, 'trooper', A.x, A.z);
  const pal = w.spawnUnit(0, 'trooper', B.x, B.z);
  w.spawnUnit(1, 'trooper', 30, -30);
  w.playerUnitId = me.id;
  w.fireAt(me, pal.x, pal.z);
  step(w, 0.6);
  assert.strictEqual(pal.hp, pal.maxHp);
});

test('rocks stop shots, and units do not shoot what they cannot see', () => {
  const w = arena();
  // rock at (-12, 6) is 2 wide and 7 deep
  const me = w.spawnUnit(0, 'trooper', -16, 6);
  const foe = w.spawnUnit(1, 'trooper', -8, 6);
  w.playerUnitId = -1;
  w.autoPlayer = true;
  assert.ok(!w.lineOfSight(me.x, me.z, foe.x, foe.z));
  assert.strictEqual(w.findTarget(me), null);
  w.fireAt(me, foe.x, foe.z);
  step(w, 0.5);
  assert.strictEqual(foe.hp, foe.maxHp);
});

test('grenades arc over rocks and splash', () => {
  const w = arena();
  const me = w.spawnUnit(0, 'grenadier', -16, 6);
  const f1 = w.spawnUnit(1, 'trooper', -8, 6);
  const f2 = w.spawnUnit(1, 'trooper', -8, 7.2);
  w.playerUnitId = -1; w.autoPlayer = true;
  assert.strictEqual(w.findTarget(me) !== null, true, 'lobbed weapons need no line of sight');
  w.fireAt(me, f1.x, f1.z);
  step(w, 1.5);
  assert.ok(f1.hp < f1.maxHp && f2.hp < f2.maxHp, 'both enemies caught in the blast');
});

test('units fight on their own and a kill drops the carried crate', () => {
  const w = arena();
  const me = w.spawnUnit(0, 'heavy', A.x, A.z);
  const foe = w.spawnUnit(1, 'trooper', B.x, B.z);
  w.playerUnitId = -1; w.autoPlayer = true;
  const c = { id: w.nextId++, x: foe.x, y: 2, z: foe.z, state: 'carried', vy: 0, carrier: foe, padTeam: null };
  w.crates.push(c); foe.carrying = c;
  step(w, 8);
  assert.ok(!foe.alive || !w.units.includes(foe), 'enemy trooper is down');
  assert.strictEqual(c.state, 'ground');
  assert.strictEqual(w.teams[0].stats.kills >= 1, true);
});

test('rocket launcher runs out of ammo and goes back to the blaster', () => {
  const w = arena();
  const me = w.spawnUnit(0, 'trooper', A.x, A.z);
  w.spawnUnit(1, 'trooper', 30, -30);
  me.weapon = 'rocket'; me.ammo = 2;
  w.fireAt(me, B.x, B.z); me.cooldown = 0;
  assert.strictEqual(me.weapon, 'rocket');
  w.fireAt(me, B.x, B.z);
  assert.strictEqual(me.weapon, 'blaster');
});

test('HQ takes damage, its gun shoots back, and a destroyed HQ knocks the team out', () => {
  const w = arena();
  w.spawnUnit(0, 'trooper', 0, 22);
  w.spawnUnit(2, 'trooper', 26, -28);
  const red = w.teams[1];
  const tank = w.spawnUnit(0, 'tank', red.hq.x + 8, red.hq.z + 3);
  w.playerUnitId = -1; w.autoPlayer = true;
  w.spawnUnit(1, 'trooper', -34, 30); // keep Red alive but far away
  step(w, 3);
  assert.ok(red.hq.hp < red.hq.maxHp, 'HQ was hit');
  assert.ok(tank.hp < tank.maxHp, 'HQ gun hit back');
  red.hq.hp = 1;
  step(w, 3);
  assert.strictEqual(red.alive, false);
  assert.strictEqual(w.teamUnits(1).length, 0, "the team's units leave with it");
});

test('you win when both enemy HQs fall, and lose when yours does', () => {
  let w = arena();
  w.spawnUnit(0, 'trooper', 0, 22); w.spawnUnit(1, 'trooper', -20, -10); w.spawnUnit(2, 'trooper', 20, -10);
  w.teams[1].hq.hp = 0; w.teams[2].hq.hp = 0;
  w.update(1 / 60);
  assert.strictEqual(w.result, 'win');
  w = arena();
  w.spawnUnit(0, 'trooper', 0, 22); w.spawnUnit(1, 'trooper', -20, -10); w.spawnUnit(2, 'trooper', 20, -10);
  w.teams[0].hq.hp = 0;
  w.update(1 / 60);
  assert.strictEqual(w.result, 'lose');
});

test('a wiped-out squad gets a backup trooper, and control moves to it', () => {
  const w = arena();
  const me = w.spawnUnit(0, 'trooper', A.x, A.z);
  w.spawnUnit(1, 'trooper', -20, -10); w.spawnUnit(2, 'trooper', 20, -10);
  w.playerUnitId = me.id;
  w.killUnit(me, 1);
  w.update(1 / 60);
  w.update(1 / 60);
  assert.strictEqual(w.teams[0].alive, true);
  assert.ok(w.playerUnit(), 'player controls the backup trooper');
});

test('when you lose your unit you take over the nearest squadmate', () => {
  const w = arena();
  const me = w.spawnUnit(0, 'trooper', A.x, A.z);
  const near = w.spawnUnit(0, 'trooper', A.x + 2, A.z);
  w.spawnUnit(0, 'trooper', 30, 30);
  w.spawnUnit(1, 'trooper', -20, -10); w.spawnUnit(2, 'trooper', 20, -10);
  w.playerUnitId = me.id;
  w.killUnit(me, 1);
  w.update(1 / 60);
  assert.strictEqual(w.playerUnitId, near.id);
});

test('Tab cycles through your squad', () => {
  const w = new CC.World({ seed: 1, noAI: true });
  const seen = new Set([w.playerUnitId]);
  for (let i = 0; i < CC.START_UNITS; i++) seen.add(w.cyclePlayerUnit().id);
  assert.strictEqual(seen.size, CC.START_UNITS);
});

// Shots are slow enough to see and side-step: an AI trooper 11 units away mostly hits a unit
// that stands still, but mostly misses one that steps sideways a quarter second after each shot.
function dodgeRate(mode) {
  let shots = 0, hits = 0;
  for (let seed = 1; seed <= 3; seed++) {
    const w = new CC.World({ seed, noAI: true, startUnits: 0, startCrates: 0, homeCrates: 0, map: 'snow' });
    w.crateTimer = 1e9;
    const me = w.spawnUnit(0, 'trooper', 0, 2); w.takeControl(me);
    const sh = w.spawnUnit(1, 'trooper', 0, -9);
    const orig = w.damageUnit.bind(w);
    w.damageUnit = function (u, a, b, c) { if (u === me) { hits++; return; } return orig(u, a, b, c); };
    let t = 0, stepAt = Infinity, stepEnd = -1, dir = 1;
    for (let i = 0; i < 60 * 15; i++) {
      for (const e of w.drainEvents()) if (e.type === 'shot' && e.unit === sh.id) { shots++; if (mode === 'step' && stepAt === Infinity && t > stepEnd) stepAt = t + 0.25; }
      if (t >= stepAt) { dir = me.x > 0 ? -1 : 1; stepAt = Infinity; stepEnd = t + 0.45; }
      w.setInput({ moveX: t < stepEnd ? dir : 0, moveZ: 0, aimX: 0, aimZ: -20, fire: false });
      w.update(1 / 60); t += 1 / 60;
      sh.hp = sh.maxHp; me.hp = me.maxHp; sh.x = 0; sh.z = -9;
    }
  }
  return hits / shots;
}

test('AI shots can be dodged by stepping aside after seeing them', () => {
  const still = dodgeRate('still'), step = dodgeRate('step');
  assert.ok(still > 0.6, 'standing still gets hit (' + still.toFixed(2) + ')');
  assert.ok(step < 0.45, 'side-stepping mostly dodges (' + step.toFixed(2) + ')');
});

test('the Minigun lands most of its bullets on a target that stands still at mid range', () => {
  let shots = 0, hits = 0;
  for (let seed = 1; seed <= 3; seed++) {
    const w = new CC.World({ seed, noAI: true, startUnits: 0, startCrates: 0, homeCrates: 0, map: 'snow' });
    w.crateTimer = 1e9;
    const me = w.spawnUnit(0, 'trooper', 0, 2); w.takeControl(me);
    const sh = w.spawnUnit(1, 'heavy', 0, 2 - 11);
    const orig = w.damageUnit.bind(w);
    w.damageUnit = function (u, a, b, wp) { if (u === me) { hits++; return; } orig(u, a, b, wp); };
    for (let i = 0; i < 60 * 10; i++) {
      for (const e of w.drainEvents()) if (e.type === 'shot' && e.unit === sh.id) shots++;
      w.setInput({ moveX: 0, moveZ: 0, aimX: 0, aimZ: -20, fire: false });
      w.update(1 / 60); sh.hp = sh.maxHp; me.hp = me.maxHp; sh.x = 0; sh.z = 2 - 11;
    }
  }
  assert.ok(shots > 50, 'shots ' + shots);
  assert.ok(hits / shots > 0.85, 'minigun hit rate ' + Math.round(100 * hits / shots) + '%');
  assert.ok(CC.WEAPONS.minigun.spread < CC.WEAPONS.blaster.spread, 'tighter than the blaster');
});
