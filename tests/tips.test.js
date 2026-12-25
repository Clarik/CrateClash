// The shortcut bar and the tip for what you can do right now (js/ui/tips.js has no DOM, so it runs here).
const test = require('node:test');
const assert = require('node:assert');
const CC = require('./load');
require('../js/ui/tips.js');

function bare(extra) {
  return new CC.World(Object.assign({ seed: 3, noAI: true, startUnits: 1, startCrates: 0, homeCrates: 0, map: 'hills' }, extra || {}));
}

test('key bar: the most-used keys on one short line, for playing and for watching', () => {
  const play = CC.keyBar(false, true).map(k => k[0]);
  for (const k of ['WASD', 'Click', 'F', 'E', 'B', 'Tab', '1-7 ~', '⇧1-4', 'H']) assert.ok(play.includes(k), 'play bar has ' + k);
  const watch = CC.keyBar(true, true).map(k => k[0]);
  for (const k of ['1-4', 'Space', 'F', 'H', 'K']) assert.ok(watch.includes(k), 'watch bar has ' + k);
  const len = bar => bar.reduce((n, k) => n + k[0].length + k[1].length + 3, 0);
  assert.ok(len(CC.keyBar(false, true)) < 110, 'short enough for one line (' + len(CC.keyBar(false, true)) + ' characters)');
  // the simple screen: only the keys you need all the time, much shorter, and H still opens the full list
  const simple = CC.keyBar(false).map(k => k[0]);
  assert.deepStrictEqual(simple, ['WASD', 'Click', 'E', 'B', '1-7', 'H']);
  assert.ok(len(CC.keyBar(false)) < 70, 'simple bar is short (' + len(CC.keyBar(false)) + ' characters)');
  const simpleWatch = CC.keyBar(true).map(k => k[0]);
  assert.ok(simpleWatch.includes('Tab') && simpleWatch.includes('H') && !simpleWatch.includes('1-4'), 'speeds are on the watch bar buttons, not repeated');
});

test('tip: tells you the key for what you can do right now', () => {
  const w = bare();
  const me = w.playerUnit();
  const team = w.teams[0];
  // nothing around
  me.x = 0; me.z = 0;
  assert.strictEqual(CC.contextTip(w), null);
  // a crate at your feet
  const c = { id: 999, kind: 'normal', carrier: null, padTeam: null };
  w.crates.push(c);
  w.placeOnGround(c, 0.5, 0);
  assert.strictEqual(CC.contextTip(w).key, 'E');
  // carrying it, then standing on the pad
  w.tryPickup(me);
  assert.match(CC.contextTip(w).text, /pad/);
  me.x = team.pad.x; me.z = team.pad.z;
  assert.deepStrictEqual(CC.contextTip(w).key, 'E');
  w.tryDrop(me);
  const t = CC.contextTip(w);
  assert.strictEqual(t.key, 'B');
  assert.match(t.text, /Rocket Launcher/);
  // an enemy right next to you
  me.x = 0; me.z = 0;
  w.spawnUnit(1, 'trooper', 0.8, 0);
  assert.strictEqual(CC.contextTip(w).key, 'F');
});

test('tip: melee swings, the boss stomp, and fighting on after your base falls', () => {
  const w = bare({ raid: true });
  const me = w.playerUnit();
  me.x = 0; me.z = 0;
  me.weapon = 'sword'; me.ammo = 12;
  assert.match(CC.contextTip(w).text, /12 left/);
  me.weapon = me.baseWeapon;
  const boss = CC.Boss.spawn(w);
  boss.x = 3; boss.z = 0;
  w.bossBrain.windup = 1;
  assert.match(CC.contextTip(w).text, /Step back/);
  w.bossBrain.windup = 0;
  boss.x = 30; boss.z = 30;
  w.damageHq(w.teams[0], CC.HQ_HP * 3, CC.BOSS_TEAM, null);
  w.checkTeams();
  assert.match(CC.contextTip(w).text, /Fight on/);
  w.killUnit(me, CC.BOSS_TEAM);
  w.update(1 / 60);
  assert.match(CC.contextTip(w).text, /Watching/);
  assert.strictEqual(CC.contextTip(new CC.World({ seed: 1, spectator: true, map: 'hills', teams: CC.makeTeams(CC.normalizeSetup({ mode: 'watch', map: 'hills', aiTeams: 2 }), 'hills', () => 0.3) })), null, 'no tips while watching');
});

test('tip: a medic is told when it can throw at a hurt friend, and B names what the pad really builds', () => {
  const w = bare();
  const team = w.teams[0], medic = w.spawnUnit(0, 'medic', 0, 0), pal = w.spawnUnit(0, 'trooper', 5, 0);
  w.takeControl(medic);
  assert.strictEqual(CC.contextTip(w), null);
  pal.hp = 30;
  assert.match(CC.contextTip(w).text, /healing acid/);
  w.autoAim = true;
  assert.strictEqual(CC.contextTip(w), null, 'auto aim throws by itself');
  w.autoAim = false;
  medic.x = team.pad.x; medic.z = team.pad.z;
  for (let i = 0; i < 3; i++) team.pad.crates.push({ id: 900 + i, kind: 'normal', state: 'pad', padTeam: 0 });
  assert.match(CC.contextTip(w).text, /Grenadier \(3 crates\)/);
  w.queueBuild(CC.MEDIC);
  assert.match(CC.contextTip(w).text, /Medic \(3 crates\)/);
});
