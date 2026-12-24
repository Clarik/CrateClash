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
