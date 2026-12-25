// Corner cases found by playing thousands of random moves: each one used to go wrong.
const test = require('node:test');
const assert = require('node:assert');
const CC = require('./load.js');

function step(w, secs) { for (let i = 0; i < secs * 60; i++) w.update(1 / 60); }
/** Put n crates on a team's pad. */
function stack(w, team, n) {
  for (let i = 0; i < n; i++) {
    const c = { id: w.nextId++, kind: 'normal', x: team.pad.x, y: 0, z: team.pad.z, state: 'pad', vy: 0, carrier: null, padTeam: team.id };
    w.crates.push(c);
    team.pad.crates.push(c);
  }
}

test("2 vs 2: AI thieves only go for enemy pads, never their ally's", () => {
  const s = CC.defaultSetup();
  s.mode = 'watch'; s.pairs = true;
  const w = new CC.World({ seed: 2, spectator: true, difficulty: 'hard', teams: CC.makeTeams(s, 'hills', () => 0.5), startCrates: 0, homeCrates: 0 });
  w.spawnCrate = () => null;                 // nothing on the field, so stealing is the only way to get a crate
  w.time = CC.AI_ATTACK_AFTER + 1;
  w.teams.forEach((t) => { t.brain.stealChance = 1; t.brain.targetSize = 6; });
  let picks = 0;
  for (let i = 0; i < 60 * 20; i++) {
    w.teams.forEach((t) => { if (t.pad.crates.length < 2) stack(w, t, 2 - t.pad.crates.length); });
    w.update(1 / 60);
    w.units.forEach((u) => {
      const c = u.crateTarget;
      if (!c || c.state !== 'pad' || c.padTeam === u.team) return;
      picks++;
      assert.ok(w.hostile(u.team, c.padTeam), 'team ' + u.team + ' is after a crate on the pad of its ally ' + c.padTeam);
    });
  }
  assert.ok(picks > 0, 'someone goes stealing');
});

test('versus and 2 vs 2: a crate dropped on the pad of a team that is out stays on the ground', () => {
  for (const pairs of [false, true]) {
    const s = CC.defaultSetup();
    s.aiTeams = 3; s.pairs = pairs;
    const w = new CC.World({ seed: 3, noAI: true, teams: CC.makeTeams(s, 'hills', () => 0.5) });
    const out = w.teams[2];
    stack(w, out, 3);
    w.damageHq(out, 1e6, 0);
    step(w, 0.1);
    assert.strictEqual(out.alive, false);
    assert.strictEqual(w.crates.filter((c) => c.state === 'pad').length, 0, 'its stack spills onto the ground');
    const u = w.playerUnit(), c = w.crates.find((k) => k.state === 'ground');
    c.x = u.x; c.z = u.z;
    assert.ok(w.playerToggleCarry(), 'picked up');
    u.x = out.pad.x; u.z = out.pad.z;
    w.playerToggleCarry();
    assert.strictEqual(c.state, 'ground');
    assert.strictEqual(out.pad.crates.length, 0);
    assert.ok(w.playerToggleCarry(), 'and it can be picked up again');
  }
});

test('Boss Raid: your squad still follows orders after your base has fallen', () => {
  const w = new CC.World({ seed: 5, raid: true });
  w.time = CC.BOSS.arriveAt - 0.5;
  step(w, 1);
  assert.ok(w.boss, 'the boss is here');
  w.boss.hp = w.boss.maxHp = 1e6;
  w.damageHq(w.teams[0], 1e6, CC.BOSS_TEAM);
  w.teamUnits(0, true).forEach((u) => { u.hp = u.maxHp = 1e6; });
  const squad = () => w.teamUnits(0, true).filter((u) => u !== w.playerUnit()).map((u) => u.role);
  step(w, 0.5);
  assert.ok(!w.teams[0].alive && squad().length >= 3);
  assert.ok(squad().every((r) => r === 'attack'), 'they go for the boss: ' + squad());
  w.setSquadOrder('follow');
  step(w, 0.5);
  assert.ok(squad().every((r) => r === 'follow'), 'Follow me: ' + squad());
  w.cyclePlayerUnit();
  step(w, 0.5);
  assert.ok(squad().every((r) => r === 'follow'), 'the unit you leave falls in too: ' + squad());
  w.setSquadOrder('attack');
  step(w, 0.5);
  assert.ok(squad().every((r) => r === 'attack'), 'Attack: ' + squad());
});

test('2 vs 2: after your base falls your squad is your ally\'s, and an order says so', () => {
  const s = CC.defaultSetup();
  s.pairs = true; s.aiTeams = 3;
  const w = new CC.World({ seed: 3, teams: CC.makeTeams(s, 'hills', () => 0.5) });
  w.damageHq(w.teams[0], 1e6, 2);
  step(w, 0.1);
  w.drainEvents();
  const before = w.teams[0].squadOrder;
  assert.strictEqual(w.setSquadOrder('attack'), false);
  assert.strictEqual(w.teams[0].squadOrder, before);
  assert.ok(w.drainEvents().some((e) => e.type === 'notice' && /ally/.test(e.text)));
});

test('auto aim: with nobody to shoot, your unit faces the way it walks and keeps facing there when it stops', () => {
  const w = new CC.World({ seed: 3, noAI: true, autoAim: true, startCrates: 0 });
  const u = w.playerUnit();
  const off = (a) => Math.abs(CC.angleDiff(u.facing, a));
  for (const [x, z] of [[1, 0], [0, -1], [-1, 0], [1, 1]]) {
    w.setInput({ moveX: x, moveZ: z, fire: false });
    step(w, 0.9);
    assert.ok(off(Math.atan2(x, z)) < 0.15, 'walking ' + x + ',' + z + ' but facing ' + u.facing.toFixed(2));
  }
  w.setInput({ moveX: 0, moveZ: 0 });
  step(w, 1);
  assert.ok(off(Math.atan2(1, 1)) < 0.15, 'stays facing that way');
  // an enemy in reach still comes first
  const foe = w.teamUnits(1, true)[0];
  foe.x = u.x - 6; foe.z = u.z;
  w.setInput({ moveX: 1, moveZ: 0 });
  step(w, 0.3);
  assert.ok(off(Math.atan2(foe.x - u.x, foe.z - u.z)) < 0.3, 'turns to the enemy');
});

test('overtime: a base that crumbles away says so once, and two going together is a draw', () => {
  const w = new CC.World({ seed: 5, spectator: true, noAI: true, noTurrets: true, teams: CC.makeTeams(Object.assign(CC.defaultSetup(), { aiTeams: 2, mode: 'watch' }), 'hills') });
  const names = (id) => seen.filter((e) => e.type === 'hqDestroyed' && e.team === id);
  let seen = [];
  w.time = CC.OVERTIME;
  w.units.forEach((u) => { u.role = 'hold'; });
  w.teams[2].hq.hp = 3; w.teams[0].hq.hp = 30; w.teams[1].hq.hp = 30;
  for (let i = 0; i < 60 * 8 && !w.result; i++) { w.update(1 / 60); seen = seen.concat(w.drainEvents()); w.teams[1].hq.hp = Math.min(w.teams[1].hq.hp, w.teams[0].hq.hp); w.teams[0].hq.hp = Math.min(w.teams[1].hq.hp, w.teams[0].hq.hp); }
  w.teams.forEach((t) => { assert.strictEqual(names(t.id).length, 1, t.name + ' says it once'); assert.strictEqual(names(t.id)[0].crumbled, true); assert.strictEqual(t.hq.hp, 0); });
  assert.strictEqual(w.result, 'over');
  assert.strictEqual(w.winner, null, 'the last two fell in the same moment: a draw');
});

test('tanks go around their own turrets instead of wedging between turret and base, on every arena', () => {
  CC.MAP_KEYS.forEach((map) => {
    const w = new CC.World({ seed: 4, noAI: true, map: map, startUnits: 0, startCrates: 0, homeCrates: 0, teams: CC.makeTeams(Object.assign(CC.defaultSetup(), { aiTeams: 3, map: map }), map, () => 0.5) });
    w.checkTeams = () => {}; w.updateReinforcements = () => {}; w.updateHqGun = () => {}; w.units = [];
    w.teams.forEach((t) => t.turretSlots.forEach((s) => { s.used = w.spawnUnit(t.id, 'turret', s.x, s.z); }));
    w.teams.forEach((t) => {
      // from behind the base (where the hurt go to heal) out to the pad
      const tank = w.spawnUnit(t.id, 'tank', t.hq.x - t.dir.x * 3.6, t.hq.z - t.dir.z * 3.6);
      w.setMove(tank, t.pad.x, t.pad.z, 1.5);
      for (let i = 0; i < 60 * 20 && tank.moveTo; i++) { w.moveUnit(tank, 1 / 60); w.separate(); w.resolveSolids(tank); }
      assert.ok(!tank.moveTo, map + ', ' + t.name + ': the tank stopped at ' + tank.x.toFixed(1) + ', ' + tank.z.toFixed(1));
      w.killUnit(tank, null);
      w.units = w.units.filter((u) => u.alive);
    });
  });
});

test('routes open up again when a turret is knocked out', () => {
  const w = new CC.World({ seed: 4, noAI: true, map: 'hills', startUnits: 0, startCrates: 0, homeCrates: 0 });
  const t = w.teams[0], s = t.turretSlots[2], u = w.teamUnits(0, true)[0] || w.spawnUnit(0, 'trooper', t.pad.x, t.pad.z);
  const open = () => !w.gridFor(u).isBlocked(s.x, s.z);
  assert.ok(open());
  const turret = w.spawnUnit(0, 'turret', s.x, s.z);
  assert.ok(!open(), 'a turret stands in the way');
  assert.ok(!w.grid.isBlocked(s.x, s.z), 'the arena itself is unchanged');
  w.killUnit(turret, null);
  assert.ok(open(), 'and is gone again');
});

test('two tanks making for the same turning point from either side do not push against each other for good', () => {
  const w = new CC.World({ seed: 4, noAI: true, map: 'river', startUnits: 0, startCrates: 0, homeCrates: 0 });
  w.checkTeams = () => {}; w.updateReinforcements = () => {}; w.updateHqGun = () => {}; w.units = [];
  // both beside the river, on their way across the bridge
  const tanks = [w.spawnUnit(0, 'tank', 12.45, 4.25), w.spawnUnit(0, 'tank', 12.52, 1.75)];
  tanks.forEach((t) => w.setMove(t, 25, -25, 6));
  for (let i = 0; i < 60 * 30 && tanks.some((t) => t.moveTo); i++) { tanks.forEach((t) => w.moveUnit(t, 1 / 60)); w.separate(); tanks.forEach((t) => w.resolveSolids(t)); }
  tanks.forEach((t) => assert.ok(!t.moveTo, 'a tank is still at ' + t.x.toFixed(1) + ', ' + t.z.toFixed(1)));
});

test('two friendly tanks that meet on a bridge both get across', () => {
  [false, true].forEach((swap) => {
    const w = new CC.World({ seed: 4, noAI: true, map: 'river', startUnits: 0, startCrates: 0, homeCrates: 0 });
    w.checkTeams = () => {}; w.updateReinforcements = () => {}; w.updateHqGun = () => {}; w.units = [];
    const bridge = w.map.decor.filter((d) => d.kind === 'bridge')[0];
    const tanks = [w.spawnUnit(0, 'tank', bridge.x, 9), w.spawnUnit(0, 'tank', bridge.x, -9)];
    if (swap) tanks.reverse();
    w.setMove(tanks[0], bridge.x, swap ? 9 : -9, 2);
    w.setMove(tanks[1], bridge.x, swap ? -9 : 9, 2);
    for (let i = 0; i < 60 * 40 && tanks.some((t) => t.moveTo); i++) { tanks.forEach((t) => w.moveUnit(t, 1 / 60)); w.separate(); tanks.forEach((t) => w.resolveSolids(t)); }
    tanks.forEach((t) => assert.ok(!t.moveTo, 'a tank is still at ' + t.x.toFixed(1) + ', ' + t.z.toFixed(1)));
  });
});

test('a tank healing behind the base makes room for one driving out, and yours never gives way', () => {
  const w = new CC.World({ seed: 4, noAI: true, map: 'hills', startUnits: 0, startCrates: 0, homeCrates: 0 });
  w.units = [];
  const a = w.spawnUnit(0, 'tank', 0, 0), b = w.spawnUnit(0, 'tank', 2, 0);
  const meet = (va, vb) => { a.x = 0; b.x = 2; a.z = b.z = 0; a.vx = va; b.vx = vb; w.separate(); return a.x === 0 ? 'b' : b.x === 2 ? 'a' : 'both'; };
  assert.strictEqual(meet(3, -3), 'a', 'nose to nose the one built first backs off');
  assert.strictEqual(meet(3, 0), 'b', 'one that stands still is moved aside');
  assert.strictEqual(meet(0, 0), 'both', 'nobody drives: both shift a little');
  b.retreating = true;
  assert.strictEqual(meet(3, -3), 'b', 'the one coming home to heal waits');
  assert.strictEqual(meet(0, -3), 'a', 'but one that just stands there makes room for it');
  a.moveTo = { x: 9, z: 9, stop: 1 };
  assert.strictEqual(meet(-1, -3), 'b', 'it also waits while the one driving out is turning');
  a.moveTo = null;
  b.retreating = false;
  w.playerUnitId = a.id;
  assert.strictEqual(meet(3, -3), 'b', 'your tank has right of way');
  b.team = 1;
  assert.strictEqual(meet(3, -3), 'both', 'enemies do not make room');
});
