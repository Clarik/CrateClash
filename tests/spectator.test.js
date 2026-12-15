// The watch-mode camera and speeds (js/ui/spectator.js has no DOM, so it runs here).
const test = require('node:test');
const assert = require('node:assert');
const CC = require('./load');
require('../js/ui/spectator.js');

function watched() {
  const s = CC.normalizeSetup({ mode: 'watch', map: 'hills', aiTeams: 3 });
  return new CC.World({ seed: 5, spectator: true, map: 'hills', teams: CC.makeTeams(s, 'hills', () => 0.3) });
}

test('spectator: nobody is the player, and squad orders do nothing', () => {
  const w = watched();
  assert.strictEqual(w.teams.length, 4);
  assert.ok(w.teams.every(t => !t.isPlayer));
  assert.strictEqual(w.playerUnit(), null);
  assert.strictEqual(w.setSquadOrder('attack'), false);
});

test('spectator: the action camera finds the fight', () => {
  const w = watched();
  for (let i = 0; i < 60 * 60 * 5 && !CC.actionPoint(w).fight; i++) w.update(1 / 60);
  const p = CC.actionPoint(w);
  assert.ok(p.fight, 'some fighting within five minutes');
  const near = w.units.filter(u => CC.dist(u.x, u.z, p.x, p.z) < 10);
  assert.ok(new Set(near.map(u => u.team)).size >= 2, 'at least two teams near the action point');
});

test('spectator: camera modes, team following skips teams that are out, speeds and hold', () => {
  const w = watched();
  const sp = new CC.Spectator();
  assert.strictEqual(sp.mode, 'action');
  sp.nextTeam(w);
  assert.strictEqual(sp.mode, 'team');
  assert.strictEqual(sp.team, 0);
  w.teams[1].alive = false;
  sp.nextTeam(w);
  assert.strictEqual(sp.team, 2, 'team 1 is out, so the camera moves on to team 2');
  for (let i = 0; i < 200; i++) sp.update(w, 1 / 60, null);
  const tp = CC.teamPoint(w, 2);
  assert.ok(CC.dist(sp.x, sp.z, tp.x, tp.z) < 1, 'camera reached team 2');
  const before = sp.x;
  sp.update(w, 0.5, { x: 1, z: 0 });
  assert.strictEqual(sp.mode, 'free');
  assert.ok(sp.x > before + 10, 'free camera moved right');
  for (let i = 0; i < 100; i++) sp.update(w, 0.5, { x: 1, z: 0 });
  assert.ok(sp.x <= CC.WORLD.half, 'free camera stays over the arena');
  sp.followAction();
  assert.strictEqual(sp.label(w), 'Following the action');
  assert.deepStrictEqual(CC.WATCH_SPEEDS.map((v, i) => (sp.setSpeed(i), sp.speed())), [1, 2, 4, 8]);
  sp.toggleHold();
  assert.strictEqual(sp.speed(), 0);
  sp.setSpeed(1);
  assert.strictEqual(sp.speed(), 2, 'picking a speed carries on');
});
