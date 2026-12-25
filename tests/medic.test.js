// The medic: built from 3 crates off the build list, throws flasks of healing acid.
const test = require('node:test');
const assert = require('node:assert');
const CC = require('./load');

/** An empty field without AI, unless a test wants it. */
function world(extra) {
  const w = new CC.World(Object.assign({ seed: 5, startUnits: 0, startCrates: 0, homeCrates: 0, map: 'hills', noAI: true, spectator: true }, extra || {}));
  w.crateTimer = 1e9;
  w.teams.forEach(t => { t.reinforceCd = 1e9; });
  return w;
}
function stack(w, n) {
  const pad = w.teams[0].pad;
  for (let i = 0; i < n; i++) {
    const c = { id: 5000 + w.crates.length, kind: 'normal', carrier: null, state: 'pad', padTeam: 0, x: pad.x, z: pad.z, y: 0 };
    w.crates.push(c); pad.crates.push(c);
  }
}
function run(w, s, until) { for (let i = 0; i < s * 60; i++) { w.update(1 / 60); if (until && until()) return true; } return false; }
/** A flask bursting at (x, z), thrown by a team. */
function spill(w, team, x, z) { w.explode({ weapon: 'flask', team: team, owner: null, dmg: CC.WEAPONS.flask.dmg, splash: CC.WEAPONS.flask.splash }, x, z); }
const FULL = CC.ACID.splashHeal + CC.ACID.heal * CC.ACID.secs / CC.ACID.pulse;

test('a puddle heals its own side, stings enemies and leaves bases alone', () => {
  const w = world();
  const friend = w.spawnUnit(0, 'heavy', 0, 0), foe = w.spawnUnit(1, 'heavy', 1, 0), far = w.spawnUnit(0, 'heavy', 6, 0);
  [friend, foe, far].forEach(u => { u.hp = 100; u.cooldown = 1e9; u.knife = false; u.static = true; });
  spill(w, 0, 0, 0);
  assert.strictEqual(friend.hp, 100 + CC.ACID.splashHeal);
  assert.strictEqual(foe.hp, 100 - CC.ACID.splashBurn * CC.damageMult('flask', 'heavy'));
  run(w, CC.ACID.secs + 1);
  assert.ok(Math.abs(friend.hp - 100 - FULL) < 0.01, 'healed ' + friend.hp);
  assert.ok(foe.hp < 90 && foe.hp > 70, 'stung ' + foe.hp);
  assert.strictEqual(far.hp, 100, 'nothing outside the puddle');
  assert.strictEqual(w.acid.length, 0, 'it dries up');

  const hq = w.teams[1].hq, before = hq.hp;
  spill(w, 0, hq.x, hq.z + 2);
  run(w, 1);
  assert.strictEqual(hq.hp, before);
});

test('healing stops at full health, and puddles on top of each other do not add up', () => {
  const w = world();
  const a = w.spawnUnit(0, 'tank', 0, 0), b = w.spawnUnit(0, 'trooper', 10, 0);
  [a, b].forEach(u => { u.static = true; u.cooldown = 1e9; });
  a.hp = 100; b.hp = b.maxHp - 5;
  for (let i = 0; i < 3; i++) spill(w, 0, 0, 0);
  spill(w, 0, 10, 0);
  run(w, CC.ACID.secs + 1);
  assert.ok(Math.abs(a.hp - 100 - 3 * CC.ACID.splashHeal - (FULL - CC.ACID.splashHeal)) < 0.01, 'one puddle at a time: ' + a.hp);
  assert.strictEqual(b.hp, b.maxHp);
});

test('the acid heals allies in Boss Raid and 2 vs 2, and never hurts them', () => {
  const setup = CC.defaultSetup();
  const raid = world({ raid: true });
  const ally = raid.spawnUnit(1, 'trooper', 0, 0);
  ally.hp = 40; ally.static = true;
  spill(raid, 0, 0, 0);
  run(raid, 2);
  assert.ok(ally.hp > 60, 'raid ally ' + ally.hp);
  assert.strictEqual(raid.ff.dmg, 0, 'no friendly fire');
  assert.ok(setup.teams.length >= 2);
  const pairs = world();
  pairs.sides = [0, 0, 1];
  const mate = pairs.spawnUnit(1, 'trooper', 0, 0), foe = pairs.spawnUnit(2, 'trooper', 1, 0);
  mate.hp = foe.hp = 40;
  spill(pairs, 0, 0, 0);
  assert.ok(mate.hp > 40 && foe.hp < 40);
});

test('a medic mends the friend who needs it most, over a wall too, and stings enemies when nobody is hurt', () => {
  const w = world();
  const medic = w.spawnUnit(0, 'medic', 0, 0);
  const hurt = w.spawnUnit(0, 'trooper', 7, 0), scratched = w.spawnUnit(0, 'trooper', -7, 0);
  [hurt, scratched].forEach(u => { u.cooldown = 1e9; });
  hurt.hp = 30; scratched.hp = 85;
  assert.strictEqual(w.findTarget(medic), hurt);
  assert.ok(run(w, 3, () => w.acid.length), 'threw a flask');
  assert.ok(CC.dist(w.acid[0].x, w.acid[0].z, hurt.x, hurt.z) < 1.5);
  hurt.hp = hurt.maxHp; scratched.hp = scratched.maxHp;
  assert.strictEqual(w.findTarget(medic), null, 'nobody hurt, nobody to throw at');
  const foe = w.spawnUnit(1, 'trooper', 0, 8);
  assert.strictEqual(w.findTarget(medic), foe);
  medic.siege = 1;
  foe.alive = false;
  medic.x = w.teams[1].hq.x; medic.z = w.teams[1].hq.z + 6;
  assert.strictEqual(w.findTarget(medic), null, 'never wastes a flask on a base');
});

test('a hurt medic with nobody else to mend throws at its own feet', () => {
  const w = world();
  const medic = w.spawnUnit(0, 'medic', 0, 0);
  medic.hp = 40;
  run(w, 8);
  assert.ok(medic.hp > 40 + FULL * 0.9, 'medic at ' + medic.hp);
});

test('you can throw where you click, and auto aim helps hurt friends first', () => {
  const w = world({ spectator: false, noAI: false, startUnits: 1 });
  w.units.forEach(u => { if (u.team) u.alive = false; });
  const medic = w.spawnUnit(0, 'medic', 0, 0), pal = w.spawnUnit(0, 'trooper', 8, 0);
  const foe = w.spawnUnit(1, 'trooper', 0, 5);
  pal.hp = 50;
  assert.strictEqual(w.autoAimTarget(medic), pal);
  pal.hp = pal.maxHp;
  assert.strictEqual(w.autoAimTarget(medic), foe);
  foe.alive = false;
  w.takeControl(medic);
  w.setInput({ aimX: 5, aimZ: 0, fire: true });
  assert.ok(run(w, 2, () => w.acid.length));
  assert.ok(CC.dist(w.acid[0].x, w.acid[0].z, 5, 0) < 1, 'landed at ' + w.acid[0].x + ', ' + w.acid[0].z);
});

test('puddles show as healing but do not stop or speed up resting at the base', () => {
  const w = world();
  const u = w.spawnUnit(0, 'trooper', 0, 0);
  u.hp = 50;
  assert.ok(!w.isHealing(u));
  spill(w, 0, 0, 0);
  assert.ok(w.isHealing(u) && !w.isResting(u));
  u.hp = u.maxHp;
  assert.ok(!w.isHealing(u), 'full health');
});

test('a medic costs 3 crates from the build list, and 3 crates without it still make a grenadier', () => {
  const w = world({ spectator: false, noAI: false, startUnits: 3 });
  w.units = w.units.filter(u => u.team === 0);
  const team = w.teams[0], count = type => w.teamUnits(0).filter(u => u.type === type).length;
  assert.strictEqual(CC.costOf(CC.MEDIC), 3);
  assert.ok(w.queueBuild(CC.MEDIC));
  stack(w, 2);
  run(w, 5);
  assert.strictEqual(count('medic'), 0, 'not with 2 crates');
  stack(w, 3);
  assert.ok(run(w, 25, () => count('medic') === 1), 'a squadmate built it');
  assert.strictEqual(team.pad.crates.length, 2, 'two crates are left');
  assert.deepStrictEqual(team.buildQueue, []);
  stack(w, 1);
  assert.strictEqual(w.padRecipe(team).name, 'Grenadier');
});

test('B builds what the pad shows: the medic only while it is next on your list', () => {
  const w = world({ spectator: false, startUnits: 1 });
  const team = w.teams[0], me = w.playerUnit();
  me.x = team.pad.x; me.z = team.pad.z;
  w.queueBuild(CC.MEDIC);
  stack(w, 3);
  assert.strictEqual(w.padRecipe(team).name, 'Medic');
  const r = w.playerBuild();
  assert.ok(r.ok && r.unit.type === 'medic');
  assert.deepStrictEqual(team.buildQueue, []);
  team.buildCd = 0;
  w.queueBuild(CC.MEDIC);
  stack(w, 4);
  assert.strictEqual(w.playerBuild().unit.type, 'heavy', 'a taller stack makes its own unit');
  assert.deepStrictEqual(team.buildQueue, [CC.MEDIC], 'and the medic stays on the list');
});

test('a full pad with a medic on the list makes the medic and keeps the other crates', () => {
  const w = world({ spectator: false, startUnits: 1 });
  const team = w.teams[0];
  w.queueBuild(CC.MEDIC);
  stack(w, 6);
  w.update(1 / 60);
  assert.ok(w.teamUnits(0).some(u => u.type === 'medic'));
  assert.strictEqual(team.pad.crates.length, 3);
});

test('a medic has a knife, cannot carry crates and can become a veteran', () => {
  const w = world();
  const m = w.spawnUnit(0, 'medic', 0, 0);
  assert.ok(m.knife && !m.canCarry && CC.canRankUp('medic'));
  assert.ok(!CC.canRankUp('turret') && !CC.canRankUp('tank'));
  w.setRank(m, 1);
  const p = w.fireAt(m, 6, 0);
  assert.ok(p.dmg > CC.WEAPONS.flask.dmg, 'a veteran\'s acid is stronger');
});

/** Two sides with AI on an otherwise empty field: teams[0] and teams[1], everyone else out. */
function field(extra) {
  const w = world(Object.assign({ noAI: false }, extra || {}));
  w.checkTeams = () => {};
  w.teams.forEach(t => { t.hq.cooldown = 1e9; t.brain.thinkT = 1e9; });
  return w;
}

test('AI: a medic walks to a hurt friend it cannot reach yet and mends them', () => {
  const w = field();
  const hq = w.teams[0].hq;
  const medic = w.spawnUnit(0, 'medic', hq.x - 8, hq.z - 8), pal = w.spawnUnit(0, 'turret', hq.x + 8, hq.z - 8);
  medic.role = 'defend'; pal.hp = 100; pal.cooldown = 1e9;
  assert.ok(CC.dist(medic.x, medic.z, pal.x, pal.z) > CC.WEAPONS.flask.range);
  assert.ok(run(w, 15, () => pal.hp >= 100 + FULL * 0.9), 'turret at ' + pal.hp);
});

test('AI: a medic on an attack stays behind the fighters and never leads', () => {
  const w = field();
  const hq = w.teams[1].hq;
  const squad = ['trooper', 'heavy', 'medic'].map((t, i) => w.spawnUnit(0, t, (i - 1) * 2, 10));
  const b = w.teams[0].brain;
  b.mode = 'attack'; b.wave = 'go'; b.attackTeam = 1;
  squad.forEach(u => { u.role = 'attack'; });
  let led = 0, ticks = 0;
  for (let i = 0; i < 60 * 8; i++) {
    w.update(1 / 60);
    if (i < 120) continue;
    const front = Math.min(CC.dist(squad[0].x, squad[0].z, hq.x, hq.z), CC.dist(squad[1].x, squad[1].z, hq.x, hq.z));
    ticks++;
    if (CC.dist(squad[2].x, squad[2].z, hq.x, hq.z) < front) led++;
  }
  assert.strictEqual(led, 0, 'led ' + led + ' of ' + ticks);
  squad[0].alive = squad[1].alive = false;
  const before = CC.dist(squad[2].x, squad[2].z, w.teams[0].hq.x, w.teams[0].hq.z);
  run(w, 5);
  assert.ok(CC.dist(squad[2].x, squad[2].z, w.teams[0].hq.x, w.teams[0].hq.z) < Math.max(12, before - 5), 'alone it goes home');
});

test('AI: nobody dodges an ally\'s flask, enemies do', () => {
  const w = field({ raid: true });
  const ally = w.spawnUnit(1, 'trooper', 0, 0);
  const p = { team: 0, weapon: 'flask', splash: 3, tx: 0, tz: 0, ttl: 0.5 };
  w.projectiles.push(p);
  assert.strictEqual(CC.AI.incomingBlast(w, ally), null);
  p.weapon = 'grenade';
  assert.strictEqual(CC.AI.incomingBlast(w, ally), p, 'an ally\'s grenade still hurts in a raid');
  w.projectiles.length = 0;
  const v = field();
  const foe = v.spawnUnit(1, 'trooper', 0, 0);
  const q = Object.assign({}, p, { weapon: 'flask' });
  v.projectiles.push(q);
  assert.strictEqual(CC.AI.incomingBlast(v, foe), q);
});

test('AI: someone hurt and at peace steps into a puddle, but not in the middle of a fight', () => {
  const w = field();
  const hq = w.teams[0].hq;
  const u = w.spawnUnit(0, 'trooper', hq.x + 6, hq.z - 4);
  u.hp = 40; u.retreating = true;
  spill(w, 0, hq.x + 6, hq.z - 7.5);
  assert.strictEqual(CC.AI.healSpot(w, u), w.acid[0]);
  w.spawnUnit(1, 'trooper', hq.x + 6, hq.z - 14);
  assert.notStrictEqual(CC.AI.healSpot(w, u), w.acid[0]);
});

test('AI: teams want a medic for a hurt squad, one at a time, and not at the very start', () => {
  const w = field();
  w.time = 120;
  const team = w.teams[0];
  const squad = [0, 1, 2, 3, 4].map(i => w.spawnUnit(0, 'trooper', i * 2, 20));
  const healthy = CC.AI.buildScores(w, team, squad)[CC.MEDIC];
  squad.forEach(u => { u.hp = 40; });
  const hurt = CC.AI.buildScores(w, team, squad)[CC.MEDIC];
  assert.ok(healthy > 0 && hurt > healthy * 2, healthy + ' then ' + hurt);
  const medic = w.spawnUnit(0, 'medic', 0, 24);
  assert.strictEqual(CC.AI.buildScores(w, team, squad.concat(medic))[CC.MEDIC], 0, 'one is enough for a small squad');
  assert.strictEqual(CC.AI.buildScores(w, team, squad.slice(0, 3))[CC.MEDIC], 0, 'too few to look after');
  w.time = 30;
  assert.strictEqual(CC.AI.buildScores(w, team, squad)[CC.MEDIC], 0);
});

test('AI: a team saving for a medic builds it with 3 crates, then picks something new for the rest', () => {
  const w = world({ spectator: false, noAI: false, startUnits: 4, autoPlayer: true });
  const team = w.teams[0], b = team.brain;
  w.units = w.units.filter(u => u.team === 0);
  b.targetSize = CC.MEDIC; b.builtAtPick = team.stats.built; b.lastCount = 1;
  stack(w, 5);
  assert.ok(run(w, 20, () => w.teamUnits(0).some(u => u.type === 'medic')));
  assert.strictEqual(team.pad.crates.length, 2);
  run(w, 1);
  assert.ok(b.builtAtPick === team.stats.built || team.stats.built > 1, 'picked again');
});

test('AI: medics leave thieves to the fighters', () => {
  const w = field();
  const hq = w.teams[0].hq;
  const medic = w.spawnUnit(0, 'medic', hq.x, hq.z - 9), guard = w.spawnUnit(0, 'trooper', hq.x + 4, hq.z - 9);
  const thief = w.spawnUnit(1, 'trooper', hq.x, hq.z - 14);
  thief.carrying = { kind: 'normal', stolenFrom: 0 };
  CC.AI.assignChasers(w, w.teams[0], [medic, guard]);
  assert.ok(guard.chase === thief.id && medic.chase == null);
});
