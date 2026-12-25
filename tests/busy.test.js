// Units with nothing to shoot keep busy: they guard crate carriers or walk around the base,
// and following you still leaves someone fetching crates.
const test = require('node:test');
const assert = require('node:assert');
const CC = require('./load');
const AI = CC.AI;

function duel(seed, extra) {
  const rng = CC.makeRng(seed * 7919);
  const setup = { mode: 'watch', map: 'hills', aiTeams: 1, difficulty: 'normal' };
  const mk = CC.resolveMap(setup, () => rng.next());
  const teams = CC.makeTeams(setup, mk, () => rng.next());
  return new CC.World(Object.assign({ seed, spectator: true, map: mk, teams, difficulty: 'normal' }, extra || {}));
}

test('AI units seldom stand still with nothing to do', () => {
  let samples = 0, idle = 0;
  for (const seed of [1, 2]) {
    const w = duel(seed);
    const last = {}, act = {};
    for (let tick = 1; tick <= 60 * 150 && !w.result; tick++) {
      w.update(1 / 60);
      for (const e of w.drainEvents()) if (e.type === 'shot' || e.type === 'melee') act[e.unit] = w.time;
      if (tick % 60) continue;
      for (const u of w.units) {
        if (!u.alive || u.static || u.team === CC.BOSS_TEAM) continue;
        const p = last[u.id]; last[u.id] = { x: u.x, z: u.z };
        if (!p || CC.dist(p.x, p.z, u.x, u.z) > 0.4 || act[u.id] == null) act[u.id] = act[u.id] == null ? w.time : (p && CC.dist(p.x, p.z, u.x, u.z) > 0.4 ? w.time : act[u.id]);
        samples++;
        if (w.time - act[u.id] >= 4) idle++;
      }
    }
  }
  // v4.7 stood about a fifth of the time
  assert.ok(idle / samples < 0.1, 'idle share ' + (idle / samples).toFixed(3));
});

test('a tank with no fight near guards a squadmate carrying crates', () => {
  const w = duel(3);
  const team = w.teams[0];
  w.teams[1].brain.thinkT = 1e9;
  const tank = w.spawnAtBase(team, 'tank');
  const carrier = w.teamUnits(0, true).find(u => u.canCarry);
  // the carrier is out on our side of the field
  carrier.x = team.pad.x * 0.45; carrier.z = team.pad.z * 0.45;
  carrier.role = 'gather';
  carrier.crateTarget = w.crates[0];
  tank.role = 'defend';
  team.brain.threat = null;
  const r = CC.AI.guardDuty(w, tank);
  assert.strictEqual(r, 'escort');
  assert.strictEqual(tank.escorting, carrier.id);
  assert.ok(tank.moveTo && CC.dist(tank.moveTo.x, tank.moveTo.z, carrier.x, carrier.z) < 5);
});

test('with no carrier to guard, a guard walks a beat around the base instead of standing', () => {
  const w = duel(4);
  const team = w.teams[0];
  const g = w.spawnAtBase(team, 'grenadier');
  w.teamUnits(0, true).forEach(u => { if (u !== g) u.role = 'defend'; });
  g.role = 'defend';
  const spots = new Set();
  for (let t = 0; t < 30; t += 5) {
    w.time = t;
    assert.strictEqual(CC.AI.guardDuty(w, g), 'patrol');
    spots.add(Math.round(g.moveTo ? g.moveTo.x * 10 + g.moveTo.z : -1));
  }
  assert.ok(spots.size >= 3, 'walks between several points');
});

test('Follow keeps about a fifth of your squad fetching crates', () => {
  const w = new CC.World({ seed: 5, startUnits: 6, map: 'hills', aiTeams: 1 });
  const team = w.teams[0];
  while (w.teamUnits(0, true).length < 6) w.spawnAtBase(team, 'trooper');
  w.setSquadOrder('follow');
  CC.AI.thinkTeam(w, team);
  const mates = w.teamUnits(0, true).filter(u => !w.isPlayerControlled(u));
  const gather = mates.filter(u => u.role === 'gather').length;
  const follow = mates.filter(u => u.role === 'follow').length;
  assert.strictEqual(gather, 1, '5 squadmates: one keeps fetching');
  assert.strictEqual(follow, 4);
  for (let i = 0; i < 5; i++) w.spawnAtBase(team, 'trooper');
  CC.AI.thinkTeam(w, team);
  const g2 = w.teamUnits(0, true).filter(u => u.role === 'gather').length;
  assert.strictEqual(g2, 2, '9-10 squadmates: two keep fetching');
});

test('carrying a crate slows you by 20%', () => {
  assert.strictEqual(CC.CARRY_SLOW, 0.8);
});

test('an attack wave does not wait for members that went home to heal', () => {
  const w = duel(3);
  const team = w.teams[0], foe = w.teams[1].hq;
  w.units = w.units.filter((u) => u.team !== 1);
  while (w.teamUnits(0, true).length < 6) w.spawnUnit(0, 'trooper', 0, 0);
  const all = w.teamUnits(0, true).slice(0, 6), front = all.slice(0, 3), home = all.slice(3);
  w.units = all;
  const b = team.brain;
  b.mode = 'attack'; b.wave = 'go'; b.attackTeam = 1; b.rallyT = 5;
  all.forEach((u) => { u.role = 'attack'; });
  // three push on past the middle of the field, three badly hurt ones rest behind their base
  front.forEach((u, i) => { u.x = team.hq.x * -0.2 + i * 1.5; u.z = team.hq.z * -0.2; });
  home.forEach((u, i) => { u.x = team.hq.x + i * 1.5; u.z = team.hq.z - team.dir.z * 4; u.hp = u.maxHp * 0.2; u.retreating = true; });
  AI.strategy(w, team, all, AI.sizeUp(w, team));
  assert.strictEqual(b.mode, 'attack');
  assert.ok(CC.dist(b.waveCenter.x, b.waveCenter.z, front[1].x, front[1].z) < 1, 'the wave is where its fit members are');
  front.forEach((u) => { u.moveTo = null; AI.act(w, u); assert.ok(u.moveTo && CC.dist(u.moveTo.x, u.moveTo.z, foe.x, foe.z) < 1, 'and they walk on to the enemy base'); });
});

test('a guard does not stand beside a squadmate who has no crate to fetch', () => {
  const w = duel(3);
  const team = w.teams[0];
  w.crates = [];
  const guard = w.spawnUnit(0, 'tank', team.pad.x + 8, team.pad.z), mate = w.spawnUnit(0, 'trooper', team.pad.x + 10, team.pad.z - team.dir.z * 2);
  w.units = [guard, mate];
  mate.role = 'gather'; guard.role = 'defend';
  assert.strictEqual(AI.guardDuty(w, guard), 'patrol', 'nothing to guard: walk the base');
  mate.crateTarget = { id: 999, kind: 'normal', state: 'ground', x: 0, z: 0 };
  assert.strictEqual(AI.guardDuty(w, guard), 'escort', 'off to fetch one: go along');
});

test('hurt foot soldiers walk a round of their base while they heal, close enough to keep healing', () => {
  CC.MAP_KEYS.forEach((map) => {
    const s = CC.normalizeSetup({ mode: 'watch', map, aiTeams: 3 });
    const w = new CC.World({ seed: 3, spectator: true, map, teams: CC.makeTeams(s, map, () => 0.5) });
    w.teams.forEach((t) => {
      const u = w.spawnAtBase(t, 'trooper'), spots = new Set();
      t.brain.threat = null;
      for (w.time = 0; w.time < 18; w.time += 3) {
        const p = AI.healSpot(w, u);
        assert.ok(CC.dist(p.x, p.z, t.hq.x, t.hq.z) < CC.BASE_HEAL_RADIUS - 1, map + ': inside the healing ring');
        assert.ok(!w.grid.isBlocked(p.x, p.z), map + ': somewhere it can stand');
        assert.ok(CC.dist(p.x, p.z, t.pad.x, t.pad.z) > t.pad.r, map + ': off the pad');
        spots.add(p.x.toFixed(1) + ',' + p.z.toFixed(1));
      }
      assert.ok(spots.size >= 4, map + ', ' + t.name + ': only ' + spots.size + ' spots');
      // raiders near: behind the base, in one place; tanks park there anyway
      const behind = (p) => (p.x - t.hq.x) * t.dir.x + (p.z - t.hq.z) * t.dir.z < -2;
      assert.ok(behind(AI.healSpot(w, w.spawnAtBase(t, 'tank'))), 'a tank parks behind the base');
      t.brain.threat = w.teamUnits((t.id + 1) % 4)[0];
      assert.ok(behind(AI.healSpot(w, u)), 'with raiders near it keeps behind the base');
    });
  });
});

test('walking around does not slow healing down', () => {
  const w = duel(3);
  w.units = []; w.crates = []; w.spawnCrate = () => null;
  w.teams[1].brain.thinkT = 1e9;
  const u = w.spawnAtBase(w.teams[0], 'trooper');
  u.hp = u.maxHp * 0.2; u.retreating = true;
  let secs = 0, walked = 0;
  while (u.retreating && secs < 60) { const x = u.x, z = u.z; w.update(1 / 60); secs += 1 / 60; walked += CC.dist(x, z, u.x, u.z); }
  assert.ok(Math.abs(secs - u.maxHp * 0.6 / CC.BASE_HEAL) < 1, 'took ' + secs.toFixed(1) + ' s');
  assert.ok(walked > 10, 'walked ' + walked.toFixed(1) + ' m');
});
