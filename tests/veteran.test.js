// Squad veterans: units built from 1 to 4 crates rank up by knocking out enemy units; backup arrives ranked.
const test = require('node:test');
const assert = require('node:assert');
const CC = require('./load');

function quiet(opts) {
  return new CC.World(Object.assign({ seed: 7, noAI: true, startCrates: 0, homeCrates: 0 }, opts || {}));
}
function victim(w, team) { return w.spawnUnit(team, 'trooper', 0, 0); }
function kill(w, target, by) { w.damageUnit(target, 9999, by.team, null, by); }

test('veterans: only units built from 4 crates or fewer can rank up, at 2, 5 and 10 knockouts', () => {
  for (const t of ['trooper', 'grenadier', 'heavy']) assert.ok(CC.canRankUp(t), t);
  for (const t of ['turret', 'tank', 'boss', 'drone']) assert.ok(!CC.canRankUp(t), t);
  assert.deepStrictEqual([0, 1, 2, 4, 5, 9, 10, 30].map(CC.rankFor), [0, 0, 1, 1, 2, 2, 3, 3]);
});

test('veterans: knockouts raise the rank, each rank adds 15% health and damage, and a rank-up heals that much', () => {
  const w = quiet();
  const me = w.spawnUnit(0, 'grenadier', 0, 0);
  const base = me.maxHp;
  me.hp = base - 10;
  kill(w, victim(w, 1), me);
  assert.strictEqual(me.rank, 0);
  w.drainEvents();
  kill(w, victim(w, 1), me);
  assert.strictEqual(me.rank, 1);
  assert.ok(Math.abs(me.maxHp - base * 1.15) < 1e-9 && Math.abs(me.hp - (base - 10 + base * 0.15)) < 1e-9);
  assert.ok(Math.abs(me.dmgMult - 1.15) < 1e-9);
  assert.ok(w.drainEvents().some(e => e.type === 'promoted' && e.unit === me.id && e.rank === 1));
  for (let i = 0; i < 3; i++) kill(w, victim(w, 2), me);
  assert.strictEqual(me.rank, 2);
  for (let i = 0; i < 10; i++) kill(w, victim(w, 1), me);
  assert.strictEqual(me.rank, 3, 'three ranks at most');
  assert.ok(Math.abs(me.dmgMult - 1.45) < 1e-9);
});

test('veterans: shots credit the shooter by id, a dead shooter credits nobody, turrets and tanks never rank up', () => {
  const w = quiet();
  const shooter = w.spawnUnit(0, 'trooper', 0, 0);
  w.damageUnit(victim(w, 1), 9999, 0, 'rifle', shooter.id);
  w.damageUnit(victim(w, 1), 9999, 0, 'rifle', shooter.id);
  assert.strictEqual(shooter.rank, 1);
  const gone = w.spawnUnit(0, 'trooper', 2, 0);
  gone.alive = false;
  w.damageUnit(victim(w, 1), 9999, 0, 'rifle', gone.id);
  assert.strictEqual(gone.kills, 0);
  for (const type of ['tank', 'turret']) {
    const big = w.spawnUnit(0, type, 4, 0);
    for (let i = 0; i < 12; i++) kill(w, victim(w, 1), big);
    assert.strictEqual(big.rank, 0, type);
    assert.ok(!big.dmgMult || big.dmgMult === 1, type);
  }
});

test('veterans: knocking out an ally in Boss Raid never counts, but the boss\'s drones do', () => {
  const s = CC.normalizeSetup({ mode: 'watch', map: 'hills', aiTeams: 2 });
  const w = new CC.World({ seed: 3, spectator: true, raid: true, noAI: true, map: 'hills', teams: CC.makeTeams(s, 'hills', () => 0.4) });
  const me = w.spawnUnit(0, 'trooper', 0, 0);
  for (let i = 0; i < 4; i++) kill(w, victim(w, 1), me);
  assert.strictEqual(me.kills, 0, 'allies do not count');
  for (let i = 0; i < 2; i++) kill(w, w.spawnUnit(CC.BOSS_TEAM, 'drone', 3, 3), me);
  assert.strictEqual(me.rank, 1, 'drones count');
});

test('veterans: base backup arrives ranked (1 at 75% and 50%, 2 at 25%) and can rank up further', () => {
  const w = quiet({ teams: CC.makeTeams({ aiTeams: 1 }) });
  const team = w.teams[1];
  const ranks = [];
  for (const frac of [0.7, 0.45, 0.2]) {
    w.drainEvents();
    w.damageHq(team, team.hq.hp - team.hq.maxHp * frac, 0, null);
    const e = w.drainEvents().find(x => x.type === 'baseBackup');
    ranks.push(e.units.map(id => w.unitById(id).rank));
  }
  assert.deepStrictEqual(ranks, [[1, 1], [1, 1], [2, 2]]);
  const b = w.unitById(w.units[w.units.length - 1].id);
  assert.ok(Math.abs(b.maxHp - b.baseHp * 1.3) < 1e-9 && b.hp === b.maxHp, 'rank 2 backup at full health');
  for (let i = 0; i < 5; i++) kill(w, victim(w, 0), b);
  assert.strictEqual(b.rank, 3, 'from 5 knockouts, 5 more reach rank 3');
});

test('veterans: Endless War backup is ranked too, rank 2 once the base is at a quarter or less', () => {
  const w = quiet({ endless: true, teams: CC.makeTeams({ aiTeams: 1 }) });
  const team = w.teams[1];
  w.drainEvents();
  w.damageHq(team, 10, 0, null);
  let e = w.drainEvents().find(x => x.type === 'baseBackup');
  assert.ok(e.units.every(id => w.unitById(id).rank === 1));
  team.backupCd = 0;
  w.damageHq(team, team.hq.hp - team.hq.maxHp * 0.2, 0, null);
  e = w.drainEvents().find(x => x.type === 'baseBackup');
  assert.ok(e && e.units.every(id => w.unitById(id).rank === 2));
});
