const test = require('node:test');
const assert = require('node:assert');
const CC = require('./load');

function quiet(opts) {
  const w = new CC.World(Object.assign({ seed: 6, noAI: true, startUnits: 0, startCrates: 0, homeCrates: 0, map: 'hills', endless: true }, opts || {}));
  w.crateTimer = 1e9;
  return w;
}
function step(w, seconds) { for (let i = 0; i < Math.round(seconds * 60); i++) w.update(1 / 60); }
const troopers = (w, t) => w.teamUnits(t.id, true).length;

test('Endless War is a game choice on the setup screen; Versus stays the default', () => {
  assert.strictEqual(CC.defaultSetup().game, 'versus');
  assert.strictEqual(CC.normalizeSetup({ game: 'endless' }).game, 'endless');
  assert.strictEqual(CC.normalizeSetup({ game: 'forever' }).game, 'versus');
  assert.strictEqual(new CC.World({ seed: 1, raid: true, endless: true }).endless, false, 'a raid is never endless');
});

test('a knocked-out base goes offline, comes back at full health with a shield, and nobody is ever out', () => {
  const w = quiet();
  const t = w.teams[1], hq = t.hq;
  w.drainEvents();
  w.damageHq(t, hq.maxHp * 2, 0, null);
  assert.strictEqual(hq.hp, 0);
  assert.ok(t.alive, 'still in the game');
  assert.strictEqual(w.teams[0].stats.basesDown, 1);
  step(w, 1);
  assert.strictEqual(w.result, null, 'no win, no loss');
  assert.ok(!w.drainEvents().some(e => e.type === 'eliminated' || e.type === 'gameOver'));
  w.damageHq(t, 50, 0, null);
  assert.strictEqual(hq.hp, 0, 'an offline base takes no more damage');
  step(w, CC.ENDLESS.downTime - 1 + 0.1);
  assert.strictEqual(hq.hp, hq.maxHp, 'back at full health after ' + CC.ENDLESS.downTime + ' s');
  const ev = w.drainEvents();
  assert.ok(ev.some(e => e.type === 'hqOnline' && e.team === 1));
  assert.ok(ev.some(e => e.type === 'baseBackup' && e.team === 1), 'it sends out backup as it comes back');
  // shielded for a while: shots do nothing and units do not aim at it
  w.damageHq(t, 100, 0, null);
  assert.strictEqual(hq.hp, hq.maxHp, 'shielded');
  assert.strictEqual(w.targetAlive(hq), false, 'nobody aims at a shielded base');
  step(w, CC.ENDLESS.shield + 0.1);
  assert.ok(w.targetAlive(hq));
  w.damageHq(t, 100, 0, null);
  assert.strictEqual(hq.hp, hq.maxHp - 100, 'the shield is gone');
  // overtime never comes, even in a long watched match
  const v = new CC.World({ seed: 2, spectator: true, endless: true, map: 'hills' });
  for (let i = 0; i < 60 * (CC.OVERTIME + 30); i++) v.update(1 / 60);
  assert.strictEqual(v.overtime, false);
  assert.strictEqual(v.result, null);
});

test('a base under attack calls 2 troopers at most every 20 s, and no team grows past the unit cap', () => {
  const w = quiet();
  const t = w.teams[1];
  const called = () => w.drainEvents().filter(e => e.type === 'baseBackup').reduce((n, e) => n + e.units.length, 0);
  w.drainEvents();
  w.damageHq(t, 10, 0, null);
  assert.strictEqual(called(), 2, 'first hit calls 2 troopers');
  w.damageHq(t, 10, 0, null);
  step(w, CC.ENDLESS.backupCd - 1);
  w.damageHq(t, 10, 0, null);
  assert.strictEqual(called(), 0, 'not again before the cooldown');
  step(w, 1.1);
  w.damageHq(t, 10, 0, null);
  assert.strictEqual(called(), 2, 'again after it');
  // the quarter-health marks of Versus do not apply
  assert.strictEqual(t.backupsCalled, 0);
  // near the cap, backup only fills up to it
  while (troopers(w, t) < CC.ENDLESS.unitCap - 1) w.spawnAtBase(t, 'trooper');
  step(w, CC.ENDLESS.backupCd + 0.1);
  w.drainEvents();
  w.damageHq(t, 10, 0, null);
  assert.strictEqual(called(), 1, 'only one more fits');
  assert.strictEqual(troopers(w, t), CC.ENDLESS.unitCap);
  step(w, CC.ENDLESS.backupCd + 0.1);
  w.damageHq(t, 10, 0, null);
  assert.strictEqual(called(), 0, 'none at the cap');
});

test('a long watched Endless War keeps going with sane unit counts', () => {
  const s = CC.normalizeSetup({ mode: 'watch', game: 'endless', aiTeams: 3, map: 'river' });
  const w = new CC.World({ seed: 14, spectator: true, endless: true, map: 'river', teams: CC.makeTeams(s, 'river', () => 0.3) });
  let downs = 0, backs = 0, most = 0;
  for (let i = 0; i < 60 * 60 * 12; i++) {
    w.update(1 / 60);
    for (const e of w.drainEvents()) { if (e.type === 'hqDestroyed') downs++; if (e.type === 'hqOnline') backs++; }
    if (i % 60 === 0) for (const t of w.teams) most = Math.max(most, w.teamUnits(t.id, true).length);
  }
  assert.strictEqual(w.result, null);
  assert.ok(w.teams.every(t => t.alive));
  assert.ok(downs > 0, 'bases get knocked out');
  assert.ok(backs >= downs - w.teams.length, 'and come back');
  assert.ok(most <= CC.ENDLESS.unitCap, 'most units on one team: ' + most);
  assert.ok(w.units.length < 60 && w.projectiles.length < 80, 'nothing piles up');
});
