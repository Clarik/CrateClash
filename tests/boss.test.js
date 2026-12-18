// Boss Raid: the Junk Titan, friendly fire between allies, and how the AI copes with both.
const test = require('node:test');
const assert = require('node:assert');
const CC = require('./load');

function bare(extra) {
  return new CC.World(Object.assign({ seed: 4, raid: true, noAI: true, startUnits: 0, startCrates: 0, homeCrates: 0, map: 'hills' }, extra || {}));
}

function raidWorld(seed, aiTeams, opts) {
  const s = CC.normalizeSetup({ mode: 'watch', map: 'hills', aiTeams: aiTeams });
  return new CC.World(Object.assign({ seed: seed, spectator: true, raid: true, map: 'hills', teams: CC.makeTeams(s, 'hills', () => 0.4) }, opts || {}));
}

test('boss: health grows faster than the team count and follows the difficulty', () => {
  const hp = [1, 2, 3, 4].map(n => CC.Boss.maxHp(n));
  for (let i = 1; i < hp.length; i++) assert.ok(hp[i] > hp[i - 1], 'more teams, more health');
  assert.ok(hp[3] - hp[2] > hp[2] - hp[1], 'each extra team adds more than the last');
  const easy = bare({ difficulty: 'easy' }), hard = bare({ difficulty: 'hard' });
  const e = CC.Boss.spawn(easy), h = CC.Boss.spawn(hard);
  assert.ok(e.maxHp < h.maxHp, 'harder raids have a tougher boss');
  assert.strictEqual(easy.difficulty, CC.DIFFICULTY.normal, 'allies play at normal strength in a raid');
});

test('boss: arrives in the middle of the map at the set time', () => {
  const w = raidWorld(2, 2);
  const events = [];
  while (w.time < CC.BOSS.arriveAt + 0.5) { w.update(1 / 60); events.push(...w.drainEvents()); }
  assert.ok(w.boss && w.boss.alive, 'the boss is here');
  assert.ok(events.some(e => e.type === 'bossArrive'));
  assert.strictEqual(w.boss.maxHp, CC.Boss.maxHp(3));
  assert.ok(Math.abs(w.boss.x) < 13 && Math.abs(w.boss.z) < 13, 'near the middle');
  assert.strictEqual(w.teamOf(w.boss.team), w.bossTeam);
});

test('boss: only the boss side is hostile; allies are not', () => {
  const w = bare();
  assert.strictEqual(w.hostile(0, 1), false);
  assert.strictEqual(w.hostile(0, CC.BOSS_TEAM), true);
  assert.strictEqual(w.hostile(CC.BOSS_TEAM, 2), true);
  const v = new CC.World({ seed: 1, noAI: true, startUnits: 0 });
  assert.strictEqual(v.hostile(0, 1), true, 'in versus every other team is an enemy');
});

test('boss: phases at two thirds and one third bring rockets and drones', () => {
  const w = bare();
  const boss = CC.Boss.spawn(w);
  w.drainEvents();
  boss.hp = boss.maxHp * 0.6;
  CC.Boss.update(w, 1 / 60);
  let ev = w.drainEvents();
  assert.ok(ev.some(e => e.type === 'bossPhase' && e.phase === 2));
  const drones = CC.Boss.drones(w).length;
  assert.strictEqual(drones, CC.Boss.droneWave(w));
  boss.hp = boss.maxHp * 0.2;
  CC.Boss.update(w, 1 / 60);
  ev = w.drainEvents();
  assert.ok(ev.some(e => e.type === 'bossPhase' && e.phase === 3));
  assert.ok(CC.Boss.drones(w).length <= CC.BOSS.droneCap, 'drone count is capped');
  assert.ok(CC.Boss.tempo(w.bossBrain).speed > 1, 'faster in the last phase');
});

test('boss: the stomp winds up first, then hits and throws back units close by', () => {
  const w = bare();
  const boss = CC.Boss.spawn(w);
  const near = w.spawnUnit(0, 'trooper', boss.x + 3, boss.z);
  const far = w.spawnUnit(1, 'trooper', boss.x + 15, boss.z);
  w.bossBrain.stompT = 0;
  w.drainEvents();
  CC.Boss.update(w, 1 / 60);
  assert.ok(w.bossBrain.windup, 'winding up');
  assert.ok(w.drainEvents().some(e => e.type === 'bossWindup'));
  assert.strictEqual(near.hp, near.maxHp, 'nothing hits during the wind-up');
  for (let t = 0; t < CC.BOSS.stompWindup + 0.1; t += 1 / 60) CC.Boss.update(w, 1 / 60);
  assert.ok(!near.alive || near.hp < near.maxHp, 'the close unit is hit');
  assert.strictEqual(far.hp, far.maxHp, 'the far unit is not');
  if (near.alive) assert.ok(CC.dist(near.x, near.z, boss.x, boss.z) > 4.5, 'thrown back');
});

test('boss: AI units step out of a stomp that is winding up', () => {
  const w = bare();
  w.noAI = false;
  CC.AI.init(w);
  const boss = CC.Boss.spawn(w);
  const u = w.spawnUnit(0, 'trooper', boss.x + 3, boss.z);
  w.bossBrain.windup = { t: 1 };
  assert.strictEqual(CC.AI.survive(w, u), true);
  assert.ok(CC.dist(u.moveTo.x, u.moveTo.z, boss.x, boss.z) > CC.BOSS.stompRange, 'heads out of reach');
});

test('friendly fire: an ally\'s grenade hurts your units and base, but never its own team', () => {
  const w = bare();
  const thrower = w.spawnUnit(1, 'grenadier', 0, 0);
  const mine = w.spawnUnit(1, 'trooper', 6, 0.3);
  const ally = w.spawnUnit(0, 'trooper', 6, 0);
  w.explode({ team: 1, splash: 2, dmg: 40, weapon: 'grenade' }, 6, 0);
  assert.ok(ally.hp < ally.maxHp, 'ally hurt');
  assert.strictEqual(mine.hp, mine.maxHp, 'own team safe');
  assert.ok(w.ff.dmg > 0 && w.teams[1].stats.allyHurt > 0);
  const hq = w.teams[0].hq;
  const before = hq.hp;
  w.damageHq(w.teams[0], 50, 1, 'rifle');
  assert.ok(hq.hp < before, 'allied base hurt too');
  ally.hp = 1;
  w.explode({ team: 1, splash: 2, dmg: 40, weapon: 'grenade' }, 6, 0);
  assert.strictEqual(w.teams[1].stats.allyKills, 1);
  assert.strictEqual(w.teams[1].stats.kills, 0, 'killing an ally is not a kill');
  assert.ok(w.drainEvents().some(e => e.type === 'allyKill'));
  void thrower;
});

test('friendly fire: allies do not aim at each other, and hold fire when an ally is in the line', () => {
  const w = bare();
  const boss = CC.Boss.spawn(w);
  boss.x = 0; boss.z = 0;
  const shooter = w.spawnUnit(1, 'trooper', 10, 0);
  assert.strictEqual(w.findTarget(shooter) === boss || w.findTarget(shooter) == null, true);
  w.spawnUnit(0, 'trooper', 11, 0.5); // an ally right next to the shooter, not between
  const target = w.findTarget(shooter);
  assert.ok(!target || target.team === CC.BOSS_TEAM, 'never targets an ally');
  const between = w.spawnUnit(0, 'trooper', 5, 0);
  assert.ok(w.allyInLine(shooter, boss.x, boss.z), 'ally standing in the line of fire');
  between.x = 5; between.z = 4;
  assert.strictEqual(w.allyInLine(shooter, boss.x, boss.z), null, 'clear once the ally moves');
  const g = w.spawnUnit(1, 'grenadier', 12, 0);
  const huddled = w.spawnUnit(2, 'trooper', boss.x + 2.6, boss.z);
  assert.ok(w.allyInLine(g, boss.x, boss.z), 'a grenade would splash the ally next to the target');
  huddled.alive = false;
  // in versus nothing counts as an ally
  const v = new CC.World({ seed: 1, noAI: true, startUnits: 0 });
  const s2 = v.spawnUnit(1, 'trooper', 10, 0);
  assert.strictEqual(v.allyInLine(s2, 0, 0), null);
});

test('raid: no taking crates from an allied pad', () => {
  const w = bare();
  const pad = w.teams[1].pad;
  const owner = w.spawnUnit(1, 'trooper', pad.x, pad.z);
  const c = w.spawnCrate(0, 'normal');
  c.state = 'ground'; c.x = pad.x; c.z = pad.z; c.y = 0;
  assert.ok(w.tryPickup(owner) !== false && owner.carrying, 'owner picked up a crate');
  w.tryDrop(owner);
  const had = pad.crates.length;
  assert.ok(had > 0, 'crate on the pad');
  const u = w.spawnUnit(0, 'trooper', pad.x, pad.z);
  w.tryPickup(u);
  assert.strictEqual(pad.crates.length, had, 'allied pad untouched');
  assert.strictEqual(u.carrying, null);
});

test('raid: beating the boss wins, only losing every base loses, and watched raids end too', () => {
  const w = bare();
  const boss = CC.Boss.spawn(w);
  w.damageUnit(boss, boss.maxHp + 10, 0, null);
  w.checkTeams();
  assert.strictEqual(w.result, 'win');
  assert.strictEqual(w.raidResult, 'win');
  const l = bare();
  CC.Boss.spawn(l);
  l.damageHq(l.teams[0], CC.HQ_HP * 3, CC.BOSS_TEAM, null);
  l.checkTeams();
  assert.strictEqual(l.result, null, 'your base fell but an ally base stands: the raid goes on');
  l.teams.forEach(t => l.damageHq(t, CC.HQ_HP * 3, CC.BOSS_TEAM, null));
  l.checkTeams();
  assert.strictEqual(l.result, 'lose', 'every base fell');
  const s = raidWorld(3, 1);
  CC.Boss.spawn(s);
  s.teams.forEach(t => s.damageHq(t, CC.HQ_HP * 3, CC.BOSS_TEAM, null));
  s.checkTeams();
  assert.strictEqual(s.result, 'over');
  assert.strictEqual(s.raidResult, 'lose');
});

test('raid: watched raids play out to a result, with friendly fire rare', () => {
  let ff = 0, deaths = 0, ended = 0;
  const results = [];
  for (const seed of [1, 2, 3]) {
    const w = raidWorld(seed, 2);
    while (!w.result && w.time < 900) {
      w.update(1 / 30);
      for (const e of w.drainEvents()) if (e.type === 'death' && e.team !== CC.BOSS_TEAM) deaths++;
    }
    if (w.result) ended++;
    results.push(w.raidResult);
    ff += w.ff.kills;
    assert.ok(w.teams.some(t => t.stats.bossDmg > 1000), 'teams fought the boss');
    assert.strictEqual(w.overtime, false, 'no overtime in a raid');
  }
  assert.strictEqual(ended, 3, 'every raid ends');
  assert.ok(ff <= deaths * 0.15, 'allies cause only a small share of the deaths (' + ff + ' of ' + deaths + ')');
});

test('raid: after your base falls your squad fights on beside the allies', () => {
  const w = bare({ startUnits: 3 });
  const boss = CC.Boss.spawn(w);
  boss.x = 0; boss.z = 0;
  const mine = w.teamUnits(0, true);
  assert.ok(mine.length > 0, 'you start with a squad');
  w.damageHq(w.teams[0], CC.HQ_HP * 3, CC.BOSS_TEAM, null);
  w.checkTeams();
  assert.strictEqual(w.teams[0].alive, false, 'your base is gone');
  assert.ok(mine.every(u => u.alive), 'your units survive the base');
  assert.ok(w.playerUnit(), 'you still control a unit');
  assert.strictEqual(w.padAt(w.teams[0].pad.x, w.teams[0].pad.z), null, 'your pad is gone');
  // AI teams that lose their base send everyone at the boss
  const red = w.teams[1];
  w.damageHq(red, CC.HQ_HP * 3, CC.BOSS_TEAM, null);
  w.checkTeams();
  assert.strictEqual(w.result, null, 'one base still stands');
  const reds = w.teamUnits(1, true).filter(u => !u.static);
  assert.ok(reds.length > 0 && reds.every(u => u.alive && u.role === 'attack'), 'their squad goes after the boss');
  // no backup troopers for a fallen base
  w.teamUnits(0, true).forEach(u => w.killUnit(u, CC.BOSS_TEAM));
  for (let i = 0; i < 60 * 30; i++) { w.update(1 / 60); if (w.result) break; }
  assert.strictEqual(w.teamUnits(0, true).length, 0, 'no backup for a fallen base');
});

test('boss: walks around rocks, walls and bases on every map, and wades through water', () => {
  function overlap(w, u) {
    let worst = 0;
    for (const b of w.solids) {
      if (b.kind === 'water') continue;
      const cx = Math.max(b.x - b.w / 2, Math.min(u.x, b.x + b.w / 2)), cz = Math.max(b.z - b.d / 2, Math.min(u.z, b.z + b.d / 2));
      worst = Math.max(worst, u.radius - Math.hypot(u.x - cx, u.z - cz));
    }
    return worst;
  }
  for (const map of CC.MAP_KEYS) {
    const s = CC.normalizeSetup({ mode: 'watch', map: map, aiTeams: 3 });
    const w = new CC.World({ seed: 5, spectator: true, raid: true, map: map, teams: CC.makeTeams(s, map, () => 0.4) });
    let worst = 0, reached = false;
    while (!w.result && w.time < 360) {
      w.update(1 / 30);
      const b = w.boss;
      if (!b || !b.alive) continue;
      // in the middle of a leap it is up in the air, over whatever is below
      if (!(b.jumpY > 0)) worst = Math.max(worst, overlap(w, b));
      const tt = w.bossBrain.targetTeam;
      if (tt != null && CC.dist(b.x, b.z, w.teams[tt].hq.x, w.teams[tt].hq.z) < 12) reached = true;
    }
    assert.ok(worst < 0.05, map + ': the boss never walks into a wall (' + worst.toFixed(2) + ')');
    assert.ok(reached, map + ': the boss still reaches the base it goes after');
  }
  // the boss's own path from the middle to every base exists on every map, and the river does not stop it
  const r = raidWorld(1, 3, { map: 'river', teams: CC.makeTeams(CC.normalizeSetup({ mode: 'watch', map: 'river', aiTeams: 3 }), 'river', () => 0.4) });
  const boss = CC.Boss.spawn(r);
  r.teams.forEach(t => assert.ok(CC.Boss.findPath(r, boss, t.hq.x, t.hq.z), 'a path to ' + t.name));
  assert.ok(CC.Boss.inWater(r, -8, -2), 'the river is water the boss can wade');
});

// v4.8: the boss hunts units as well as bases, and moves around with surprise moves that warn first.
function stepBoss(w, secs) {
  for (let t = 0; t < secs; t += 1 / 60) { CC.Boss.update(w, 1 / 60); CC.Boss.move(w, w.boss, 1 / 60); w.time += 1 / 60; }
}

test('boss: goes after a unit that hurt it, not only a base', () => {
  const w = bare();
  const boss = CC.Boss.spawn(w);
  const u = w.spawnUnit(1, 'trooper', boss.x + 10, boss.z);
  CC.Boss.noteHurt(w, 1, 400, u);
  let picks = 0;
  for (let i = 0; i < 20; i++) { CC.Boss.pickTarget(w, boss); if (w.bossBrain.targetUnit === u.id) picks++; }
  assert.ok(picks >= 18, 'it hunts the trooper that shot it (' + picks + '/20)');
  const spot = CC.Boss.targetSpot(w);
  assert.strictEqual(spot.unit, u, 'the marker spot is the trooper');
  w.drainEvents();
  u.alive = false;
  CC.Boss.pickTarget(w, boss);
  assert.notStrictEqual(w.bossBrain.targetUnit, u.id, 'a fallen target is dropped');
});

test('boss: a charge shows its lane for a second before anyone is hit', () => {
  const w = bare();
  const boss = CC.Boss.spawn(w);
  boss.x = 0; boss.z = 0;
  const u = w.spawnUnit(1, 'heavy', 12, 0);
  w.bossBrain.targetUnit = u.id; w.bossBrain.targetTeam = 1;
  w.bossBrain.moveT = 99; w.bossBrain.stompT = 99; w.bossBrain.retargetT = 99;
  w.drainEvents();
  assert.ok(CC.Boss.startMove(w, boss, 'charge'));
  const tell = w.drainEvents().find(e => e.type === 'bossTell');
  assert.ok(tell && tell.kind === 'charge' && tell.t >= 1, 'a warning lane of at least a second');
  assert.ok(CC.AI.bossDangerAt(w, u, 0), 'the heavy stands in the marked lane');
  stepBoss(w, CC.BOSS.tell - 0.05);
  assert.strictEqual(u.hp, u.maxHp, 'nothing hits during the warning');
  stepBoss(w, 1.5);
  assert.ok(!u.alive || u.hp < u.maxHp, 'the charge runs over whoever stayed in the lane');
  assert.strictEqual(w.bossBrain.act, null, 'the charge ends');
});

test('boss: a leap marks where it lands, then hits there', () => {
  const w = bare();
  const boss = CC.Boss.spawn(w);
  boss.x = 0; boss.z = 0;
  const u = w.spawnUnit(1, 'heavy', 18, 2);
  w.bossBrain.targetUnit = u.id; w.bossBrain.targetTeam = 1;
  w.bossBrain.moveT = 99; w.bossBrain.stompT = 99; w.bossBrain.retargetT = 99;
  assert.ok(CC.Boss.startMove(w, boss, 'leap'));
  const zone = w.bossBrain.dangers.find(z => z.kind === 'circle');
  assert.ok(zone, 'a landing circle is marked');
  stepBoss(w, CC.BOSS.tell * 0.9);
  assert.strictEqual(u.hp, u.maxHp, 'nothing hits before it lands');
  stepBoss(w, CC.BOSS.tell + CC.BOSS.leapTime);
  assert.ok(CC.dist(boss.x, boss.z, zone.x, zone.z) < 2, 'it lands in the marked circle');
  assert.ok(!u.alive || u.hp < u.maxHp, 'the landing hurts the unit under it');
});

test('boss: AI units step out of a charge lane once they notice it', () => {
  const w = bare();
  w.noAI = false;
  CC.AI.init(w);
  const boss = CC.Boss.spawn(w);
  boss.x = 0; boss.z = 0;
  const u = w.spawnUnit(1, 'trooper', 10, 0);
  w.bossBrain.targetUnit = u.id; w.bossBrain.targetTeam = 1;
  CC.Boss.startMove(w, boss, 'charge');
  assert.strictEqual(CC.AI.bossDangerAt(w, u), null, 'not noticed at once');
  w.time += CC.AI.BOLT_REACT + 0.05;
  assert.strictEqual(CC.AI.survive(w, u), true);
  const lane = w.bossBrain.dangers[0];
  const off = Math.abs((u.moveTo.x - lane.x) * lane.dz - (u.moveTo.z - lane.z) * lane.dx);
  assert.ok(off > lane.w + u.radius, 'heads sideways out of the lane');
});

test('boss: in a raid it mixes its moves in no set order and roams the map', () => {
  const w = raidWorld(7, 2);
  const moves = [];
  let maxFromMid = 0, unitTargets = 0;
  while (w.time < CC.BOSS.arriveAt + 120 && !w.result) {
    w.update(1 / 60);
    for (const e of w.drainEvents()) {
      if (e.type === 'bossMove') moves.push(e.kind);
      if (e.type === 'bossTarget' && e.unit != null) unitTargets++;
    }
    if (w.boss && w.boss.alive) maxFromMid = Math.max(maxFromMid, Math.hypot(w.boss.x, w.boss.z));
  }
  assert.ok(moves.length >= 8, 'it keeps moving (' + moves.length + ' moves)');
  assert.ok(new Set(moves).size >= 3, 'at least three kinds of move: ' + moves.join(','));
  for (let i = 2; i < moves.length; i++) assert.ok(!(moves[i] === moves[i - 1] && moves[i] === moves[i - 2]), 'never the same move three times running');
  assert.ok(unitTargets >= 2, 'it hunts units, not just bases');
  assert.ok(maxFromMid > 15, 'it gets around the map');
});

// v4.9: left alone, the boss turns on a base, and it can leap onto one (a warned base smash).
test('boss: when nobody hurts it for a while it goes after a base', () => {
  const w = bare();
  const boss = CC.Boss.spawn(w);
  const u = w.spawnUnit(1, 'trooper', boss.x + 8, boss.z);
  CC.Boss.noteHurt(w, 1, 300, u);
  CC.Boss.pickTarget(w, boss);
  assert.strictEqual(w.bossBrain.targetUnit, u.id, 'it hunts the trooper that just shot it');
  w.time += CC.BOSS.boredAfter + 1;
  assert.ok(CC.Boss.bored(w));
  CC.Boss.pickTarget(w, boss);
  assert.strictEqual(w.bossBrain.targetUnit, null, 'bored: no unit target');
  assert.ok(w.bossBrain.targetTeam != null && w.teams[w.bossBrain.targetTeam], 'a base is the target');
});

test('boss: a base smash is warned, then lands against the base and hits it hard', () => {
  const w = bare();
  const boss = CC.Boss.spawn(w);
  const t = w.teams[1];
  boss.x = t.hq.x + 18; boss.z = t.hq.z;
  w.bossBrain.targetUnit = null; w.bossBrain.targetTeam = 1;
  w.bossBrain.moveT = 99; w.bossBrain.stompT = 99; w.bossBrain.retargetT = 99;
  w.drainEvents();
  assert.ok(CC.Boss.startMove(w, boss, 'smash'));
  const tell = w.drainEvents().find(e => e.type === 'bossTell');
  assert.ok(tell && tell.kind === 'smash' && tell.team === 1 && tell.t >= 1, 'a warning circle by the base, a second ahead');
  const hp0 = t.hq.hp;
  stepBoss(w, CC.BOSS.tell * 0.9);
  assert.strictEqual(t.hq.hp, hp0, 'nothing before it lands');
  stepBoss(w, CC.BOSS.tell + CC.BOSS.leapTime);
  assert.ok(hp0 - t.hq.hp >= CC.BOSS.smashBaseDmg * 0.9, 'the base takes the smash');
  assert.ok(CC.pointBoxDist(boss.x, boss.z, t.hq) < boss.radius + 3, 'it lands right by the base');
});

test('raid: no repair kits fall before the boss arrives, they can after', () => {
  const w = bare();
  const chance = CC.REPAIR_CHANCE;
  CC.REPAIR_CHANCE = 1; // every crate would be a kit if kits were allowed
  try {
    const before = w.spawnCrate(1);
    assert.ok(before && before.kind !== 'repair', 'before the boss: no repair kit');
    CC.Boss.spawn(w);
    const after = w.spawnCrate(1);
    assert.strictEqual(after && after.kind, 'repair', 'with the boss in: repair kits drop');
  } finally { CC.REPAIR_CHANCE = chance; }
});
