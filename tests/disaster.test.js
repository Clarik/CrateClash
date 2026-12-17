const test = require('node:test');
const assert = require('node:assert');
const CC = require('./load');

function quiet(opts) {
  const w = new CC.World(Object.assign({ seed: 9, noAI: true, startUnits: 0, startCrates: 0, homeCrates: 0, map: 'snow' }, opts || {}));
  w.crateTimer = 1e9;
  return w;
}
function step(w, seconds) { for (let i = 0; i < Math.round(seconds * 60); i++) w.update(1 / 60); }
function groundCrate(w, x, z) {
  const c = { id: w.nextId++, kind: 'normal', x, y: 0, z, state: 'ground', vy: 0, carrier: null, padTeam: null };
  w.placeOnGround(c, x, z);
  w.crates.push(c);
  return c;
}
// keep units from shooting or stabbing each other, so only the weather hurts them
function hold(...us) { for (const u of us) { u.cooldown = 1e9; u.knifeCd = 1e9; } }
// start a disaster of this kind right away
function force(w, kind) {
  w.disaster.next = { kind, at: w.time };
  w.disaster.warned = true;
  w.update(1 / 60);
  assert.strictEqual(CC.Disaster.active(w), kind);
}

test('disasters are off unless the setup turns them on', () => {
  assert.strictEqual(CC.defaultSetup().disasters, false);
  assert.strictEqual(CC.normalizeSetup({}).disasters, false);
  assert.strictEqual(CC.normalizeSetup({ disasters: true }).disasters, true);
  assert.strictEqual(CC.normalizeSetup({ disasters: 'yes' }).disasters, false);
  const w = new CC.World({ seed: 3, spectator: true });
  assert.strictEqual(w.disaster, null);
  const seen = [];
  for (let i = 0; i < 60 * 240; i++) { w.update(1 / 60); for (const e of w.drainEvents()) if (/disaster|bolt|quake/.test(e.type)) seen.push(e.type); if (w.result) break; }
  assert.deepStrictEqual(seen, []);
});

test('each disaster is announced a few seconds ahead, lasts about half a minute, and all four kinds come up', () => {
  const w = quiet({ disasters: true });
  const kinds = {}, log = [];
  for (let i = 0; i < 60 * 900; i++) {
    w.update(1 / 60);
    for (const e of w.drainEvents()) if (/^disaster/.test(e.type)) log.push({ type: e.type, kind: e.kind, t: w.time, until: e.until });
  }
  const first = log.find(e => e.type === 'disasterStart');
  assert.ok(first.t >= CC.DISASTER.first[0] - 0.1 && first.t <= CC.DISASTER.first[1] + 0.1, 'first at ' + first.t);
  for (let i = 0; i < log.length; i++) {
    const e = log[i];
    if (e.type !== 'disasterStart') continue;
    kinds[e.kind] = true;
    const warn = log[i - 1];
    assert.strictEqual(warn.type, 'disasterWarn');
    assert.strictEqual(warn.kind, e.kind);
    assert.ok(Math.abs(e.t - warn.t - CC.DISASTER.warn) < 0.1, 'warned ' + (e.t - warn.t) + ' s ahead');
    const len = e.until - e.t;
    assert.ok(len >= CC.DISASTER.last[0] - 0.01 && len <= CC.DISASTER.last[1] + 0.01, 'lasts ' + len);
    const end = log[i + 1];
    if (end) { assert.strictEqual(end.type, 'disasterEnd'); assert.strictEqual(end.kind, e.kind); }
  }
  assert.deepStrictEqual(Object.keys(kinds).sort(), ['fog', 'lightning', 'quake', 'rain']);
});

test('rain slows everyone, your own unit too, and spreads their shots', () => {
  // the same walk with and without rain
  function walk(rain) {
    const w = quiet({ disasters: true });
    const me = w.spawnUnit(0, 'trooper', -12, 3); w.takeControl(me);
    const foe = w.spawnUnit(1, 'trooper', 2, -4);
    hold(me, foe);
    if (rain) force(w, 'rain');
    w.disaster.next = null;
    const x0 = me.x, f0 = foe.x;
    w.setInput({ moveX: 1, moveZ: 0, aimX: 20, aimZ: 0, fire: false });
    w.setMove(foe, 30, -4, 0.1);
    step(w, 1);
    if (rain) {
      assert.strictEqual(w.weatherSpread(), CC.DISASTER.rain.spread);
      assert.strictEqual(w.sight(), CC.DISASTER.rain.sight);
    }
    return [me.x - x0, foe.x - f0];
  }
  const dry = walk(false), wet = walk(true);
  assert.ok(Math.abs(wet[0] / dry[0] - CC.DISASTER.rain.speed) < 0.05, 'player slowed to ' + wet[0] / dry[0]);
  assert.ok(Math.abs(wet[1] / dry[1] - CC.DISASTER.rain.speed) < 0.05, 'AI slowed to ' + wet[1] / dry[1]);
});

test('in fog nobody picks a target beyond a short distance, base guns included', () => {
  const w = quiet({ disasters: true });
  const a = w.spawnUnit(1, 'trooper', -4, 3);
  const b = w.spawnUnit(2, 'trooper', 7, 3);
  assert.strictEqual(w.findTarget(a), b, 'clear weather: sees it at 11');
  force(w, 'fog');
  assert.strictEqual(w.findTarget(a), null, 'fog: no target at 11');
  b.x = 2; b.z = 3;
  assert.strictEqual(w.findTarget(a), b, 'fog: sees it at 6');
  // a base gun holds fire at a raider 12 units off in fog, and fires once it comes close
  const team = w.teams[0], hq = team.hq;
  const r = w.spawnUnit(1, 'trooper', hq.x + team.dir.x * 12, hq.z + team.dir.z * 12);
  const gunShots = () => w.projectiles.filter(p => p.fromHq).length;
  hq.cooldown = 0;
  w.updateHqGun(team, 1 / 60);
  assert.strictEqual(gunShots(), 0, 'base gun quiet in fog');
  r.x = hq.x + team.dir.x * 6; r.z = hq.z + team.dir.z * 6;
  hq.cooldown = 0;
  w.updateHqGun(team, 1 / 60);
  assert.strictEqual(gunShots(), 1, 'base gun fires up close');
});

test('lightning marks its spot first, then hurts every unit there (yours too) and smashes crates', () => {
  const w = quiet({ disasters: true });
  const me = w.spawnUnit(0, 'trooper', 0, 0); w.takeControl(me);
  const foe = w.spawnUnit(1, 'trooper', 1, 0);
  const far = w.spawnUnit(2, 'trooper', 12, 0);
  hold(me, foe, far);
  const crate = groundCrate(w, 0.5, 1);
  const farCrate = groundCrate(w, 12, 4);
  w.drainEvents();
  w.disaster.bolts.push({ x: 0.3, z: 0.2, r: CC.DISASTER.lightning.r, t: CC.DISASTER.lightning.warn });
  w.update(1 / 60);
  assert.strictEqual(me.hp, me.maxHp, 'no damage before it strikes');
  step(w, CC.DISASTER.lightning.warn + 0.1);
  assert.ok(me.hp < me.maxHp - 30, 'your unit hit: ' + me.hp);
  assert.ok(foe.hp < foe.maxHp - 30, 'enemy hit: ' + foe.hp);
  assert.strictEqual(far.hp, far.maxHp, 'far unit untouched');
  assert.strictEqual(w.crates.indexOf(crate), -1, 'crate in the circle smashed');
  assert.ok(w.crates.indexOf(farCrate) >= 0, 'far crate untouched');
  assert.strictEqual(w.disaster.stats.crates, 1);
});

test('lightning on a pad smashes the top crate of the stack, and on a carried crate frees its carrier', () => {
  const w = quiet({ disasters: true });
  const pad = w.teams[1].pad;
  for (let i = 0; i < 3; i++) { const c = groundCrate(w, pad.x, pad.z); c.state = 'pad'; c.padTeam = 1; pad.crates.push(c); }
  const top = pad.crates[2];
  CC.Disaster.strike(w, pad.x, pad.z, 2);
  assert.strictEqual(pad.crates.length, 2);
  assert.strictEqual(w.crates.indexOf(top), -1);
  const u = w.spawnUnit(2, 'trooper', 20, 20);
  const c = groundCrate(w, 20, 20);
  assert.ok(w.tryPickup(u));
  CC.Disaster.strike(w, 20, 20, 2);
  assert.strictEqual(u.carrying, null);
  assert.strictEqual(w.crates.indexOf(c), -1);
});

test('an earthquake shakes everyone a little, slides crates and can topple a pad stack', () => {
  const w = quiet({ disasters: true });
  const me = w.spawnUnit(0, 'trooper', -6, -6); w.takeControl(me);
  const foe = w.spawnUnit(1, 'heavy', 6, 6);
  hold(me, foe);
  const pad = w.teams[1].pad;
  for (let i = 0; i < 4; i++) { const c = groundCrate(w, pad.x, pad.z); c.state = 'pad'; c.padTeam = 1; pad.crates.push(c); }
  const loose = [];
  for (let i = 0; i < 8; i++) loose.push(groundCrate(w, -12 + i * 3, 10));
  const at = loose.map(c => [c.x, c.z]);
  const hq0 = w.teams.map(t => t.hq.hp);
  force(w, 'quake');
  w.disaster.active.until = w.time + 25;
  let topples = 0;
  for (let i = 0; i < 60 * 24; i++) { w.update(1 / 60); for (const e of w.drainEvents()) if (e.type === 'crateTopple') topples++; }
  assert.ok(me.hp < me.maxHp && me.hp > me.maxHp * 0.6, 'your unit shaken a little: ' + me.hp);
  assert.ok(foe.hp < foe.maxHp, 'enemy shaken');
  w.teams.forEach((t, i) => assert.ok(t.hq.hp < hq0[i] && t.hq.hp > hq0[i] * 0.85, 'base ' + i + ' shaken a little: ' + t.hq.hp));
  assert.ok(loose.some((c, i) => Math.abs(c.x - at[i][0]) + Math.abs(c.z - at[i][1]) > 0.3), 'loose crates slid');
  assert.ok(topples >= 1 && pad.crates.length === 4 - topples, 'toppled ' + topples);
  // toppled crates land on the ground beside the pad, where anyone can pick them up
  const off = w.crates.filter(c => c.state === 'ground' && CC.dist(c.x, c.z, pad.x, pad.z) > pad.r && CC.dist(c.x, c.z, pad.x, pad.z) < pad.r + 3);
  assert.ok(off.length >= topples);
});

test('the AI steps out of a lightning circle before it strikes', () => {
  const w = new CC.World({ seed: 4, spectator: true, map: 'snow', disasters: true, startCrates: 0, homeCrates: 0 });
  w.crateTimer = 1e9;
  const u = w.teamUnits(1, true)[0];
  // put it in the open, away from fights
  u.x = 0; u.z = 0;
  w.disaster.bolts.push({ x: 0, z: 0, r: CC.DISASTER.lightning.r, t: CC.DISASTER.lightning.warn });
  const hp = u.hp;
  step(w, CC.DISASTER.lightning.warn + 0.2);
  assert.ok(u.alive && u.hp === hp, 'AI unit dodged: hp ' + u.hp + ' at ' + CC.dist(u.x, u.z, 0, 0).toFixed(2));
});

test('watched matches with disasters still end, and disasters strike every team', () => {
  let ended = 0;
  const hurt = {};
  for (let seed = 1; seed <= 2; seed++) {
    const setup = { mode: 'watch', map: 'hills', aiTeams: 2, difficulty: 'normal' };
    const w = new CC.World({ seed, spectator: true, map: 'hills', teams: CC.makeTeams(setup, 'hills', () => 0.4), disasters: true });
    const orig = w.damageUnit.bind(w);
    w.damageUnit = function (u, a, by, wp) { if (by == null && u.team !== CC.BOSS_TEAM) hurt[u.team] = (hurt[u.team] || 0) + a; orig(u, a, by, wp); };
    while (!w.result && w.time < 1500) w.update(1 / 30);
    if (w.result) ended++;
    assert.ok(w.disaster.stats.count >= 2, 'disasters: ' + w.disaster.stats.count);
  }
  assert.strictEqual(ended, 2);
  assert.deepStrictEqual(Object.keys(hurt).sort(), ['0', '1', '2']);
});

test('in Boss Raid the boss suffers too: bolts and quakes take a share of its health, rain slows it and fog shortens its aim', () => {
  const w = new CC.World({ seed: 4, raid: true, noAI: true, startUnits: 0, startCrates: 0, homeCrates: 0, map: 'hills', disasters: true });
  w.crateTimer = 1e9;
  const boss = CC.Boss.spawn(w);
  boss.cooldown = 1e9;
  const hp = boss.hp;
  CC.Disaster.strike(w, boss.x, boss.z, CC.DISASTER.lightning.r);
  const bolt = hp - boss.hp;
  assert.ok(Math.abs(bolt - boss.maxHp * CC.DISASTER.lightning.bossShare) < 1, 'a direct bolt takes 2% of its health, took ' + bolt);
  const before = boss.hp;
  CC.Disaster.shake(w);
  assert.ok(Math.abs(before - boss.hp - boss.maxHp * CC.DISASTER.quake.bossShare) < 0.5, 'each jolt takes a sliver');
  assert.ok(w.disaster.stats.bossDmg > 0 && w.disaster.stats.unitDmg === 0, 'boss damage is counted apart from unit damage');
  // rain slows it, fog blinds it like everyone else
  force(w, 'rain');
  assert.ok(w.weatherSpeed() < 1);
  w.disaster.active.kind = 'fog';
  assert.ok(w.sight() + 2 < CC.WEAPONS.bossCannon.range, 'in fog the boss cannot lob shells as far as it can see on a clear day');
});
