// Your build list (number keys) and squadmates building a full pad so nobody stands idle.
const test = require('node:test');
const assert = require('node:assert');
const CC = require('./load');

function world(extra) {
  const w = new CC.World(Object.assign({ seed: 4, startUnits: 3, startCrates: 0, homeCrates: 0, map: 'hills', aiTeams: 1 }, extra || {}));
  w.crateTimer = 1e9;
  // keep the rival AI at home so the test is only about your squad
  w.teams.slice(1).forEach(t => { w.teamUnits(t.id).forEach(u => { u.alive = false; }); });
  w.units = w.units.filter(u => u.alive);
  return w;
}
function stack(w, n) {
  const pad = w.teams[0].pad;
  for (let i = 0; i < n; i++) {
    const c = { id: 5000 + pad.crates.length + i * 7, kind: 'normal', carrier: null, state: 'pad', padTeam: 0, x: pad.x, z: pad.z, y: 0 };
    w.crates.push(c); pad.crates.push(c);
  }
}
function run(w, s, until) { for (let i = 0; i < s * 60; i++) { w.update(1 / 60); if (until && until()) return true; } return false; }

test('a full pad gets built by a squadmate instead of everyone waiting', () => {
  const w = world();
  const team = w.teams[0];
  const before = w.teamUnits(0, true).length;
  stack(w, CC.MAX_STACK);
  const built = run(w, 25, () => team.pad.crates.length === 0);
  assert.ok(built, 'the full pad was built');
  assert.ok(w.units.some(u => u.team === 0 && u.type === 'tank'), 'six crates made a tank');
  assert.ok(w.teamUnits(0, true).length === before + 1);
});

test('number keys queue builds; a squadmate builds the first one when the pad has enough', () => {
  const w = world();
  const team = w.teams[0];
  assert.ok(w.queueBuild(2) && w.queueBuild(3));
  assert.deepStrictEqual(team.buildQueue, [2, 3]);
  stack(w, 1);
  run(w, 6);
  assert.strictEqual(team.pad.crates.length, 1, 'nothing is built before the pad has 2 crates');
  stack(w, 1);
  assert.ok(run(w, 25, () => team.buildQueue.length === 1), 'the first item was built');
  assert.deepStrictEqual(team.buildQueue, [3]);
  assert.strictEqual(team.pad.crates.length, 0);
  assert.strictEqual(w.units.filter(u => u.team === 0 && u.type === 'trooper').length, 4, 'a new trooper joined');
});

test('a shorter build uses the top of a taller stack and leaves the rest', () => {
  const w = world();
  const team = w.teams[0];
  w.queueBuild(3);
  stack(w, 5);
  assert.ok(run(w, 25, () => team.buildQueue.length === 0));
  assert.strictEqual(team.pad.crates.length, 2);
  assert.ok(w.units.some(u => u.team === 0 && u.type === 'grenadier'));
});

test('~ removes the first item, the list holds six, and watching has no list', () => {
  const w = world();
  const team = w.teams[0];
  [1, 4, 6].forEach(n => w.queueBuild(n));
  assert.ok(w.unqueueBuild());
  assert.deepStrictEqual(team.buildQueue, [4, 6]);
  for (let i = 0; i < 10; i++) w.queueBuild(2);
  assert.strictEqual(team.buildQueue.length, CC.QUEUE_MAX);
  assert.ok(!w.queueBuild(8), 'there is no build 8');
  const ev = w.drainEvents();
  assert.ok(ev.some(e => e.type === 'queue'));
  assert.ok(ev.some(e => e.type === 'notice' && /full/.test(e.text)));
  const spec = new CC.World({ seed: 2, spectator: true, startCrates: 0, homeCrates: 0 });
  assert.ok(!spec.queueBuild(2));
});

test('a build that cannot happen yet is skipped by the squad until it can', () => {
  const w = world();
  const team = w.teams[0];
  team.turretSlots.forEach(sl => { sl.used = { alive: true }; });
  w.queueBuild(5);
  stack(w, 5);
  run(w, 8);
  assert.strictEqual(team.pad.crates.length, 5, 'no turret room, so the crates wait');
  assert.match(w.buildBlocked(team, 5), /turret/);
  stack(w, 1);
  assert.ok(run(w, 25, () => team.pad.crates.length === 0), 'a full pad is still built (a tank)');
  assert.deepStrictEqual(team.buildQueue, [5], 'the turret stays on the list');
});

test('a full pad builds itself at once, even with the squad far away', () => {
  const w = world();
  const team = w.teams[0];
  // send everyone to the far corner first
  w.teamUnits(0, true).forEach(u => { u.x = -team.pad.x || 30; u.z = -team.pad.z; });
  stack(w, CC.MAX_STACK);
  w.update(1 / 60);
  assert.strictEqual(team.pad.crates.length, 0, 'built on the very next tick');
  const ev = w.drainEvents().filter(e => e.type === 'built');
  assert.ok(ev.length === 1 && ev[0].popped && ev[0].name === 'Tank');
});

test('a full pad with a full squad makes the biggest thing that fits, never sitting full', () => {
  const w = world();
  const team = w.teams[0];
  while (w.teamUnits(0, true).length < CC.MOBILE_CAP) w.spawnAtBase(team, 'trooper');
  // room for a turret: six crates make a turret from the top and leave one
  stack(w, CC.MAX_STACK);
  w.update(1 / 60);
  assert.strictEqual(team.pad.crates.length, 1);
  assert.ok(w.units.some(u => u.team === 0 && u.type === 'turret'));
  // no turret room: the top crate becomes a Rocket Launcher for the nearest free squadmate
  team.turretSlots.forEach(sl => { sl.used = { alive: true }; });
  stack(w, CC.MAX_STACK - 1);
  team.buildCd = 0;
  w.update(1 / 60);
  assert.strictEqual(team.pad.crates.length, CC.MAX_STACK - 1);
  assert.ok(w.teamUnits(0, true).some(u => u.weapon === 'rocket' && !w.isPlayerControlled(u)));
});

test('your build list still decides what a full pad makes', () => {
  const w = world();
  const team = w.teams[0];
  w.queueBuild(3);
  stack(w, CC.MAX_STACK);
  w.update(1 / 60);
  assert.strictEqual(team.pad.crates.length, 3, 'a grenadier from the top, three left');
  assert.deepStrictEqual(team.buildQueue, []);
});

test('any item can be taken off the list, and the others keep their order', () => {
  const w = world();
  const team = w.teams[0];
  [2, 7, 6, 3].forEach(n => w.queueBuild(n));
  w.drainEvents();
  assert.ok(w.unqueueBuild(2));
  assert.deepStrictEqual(team.buildQueue, [2, 7, 3]);
  assert.strictEqual(w.drainEvents().filter(e => e.type === 'queue')[0].removed, 6);
  assert.ok(w.unqueueBuild(2) && !w.unqueueBuild(2), 'an empty place does nothing');
  assert.ok(!w.unqueueBuild(-1));
  assert.deepStrictEqual(team.buildQueue, [2, 7]);
});
