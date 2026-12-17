const test = require('node:test');
const assert = require('node:assert');
const CC = require('./load');

function step(w, seconds, onEvent) {
  for (let i = 0; i < Math.round(seconds * 30); i++) {
    w.update(1 / 30);
    for (const e of w.drainEvents()) if (onEvent) onEvent(e);
  }
}

test('AI teams gather crates, stack them and build units', () => {
  const w = new CC.World({ seed: 11 });
  const built = [0, 0, 0];
  step(w, 60, e => { if (e.type === 'built') built[e.team]++; });
  assert.ok(built[1] >= 2, 'Red built ' + built[1]);
  assert.ok(built[2] >= 2, 'Gold built ' + built[2]);
});

test('your squadmates gather crates onto your pad and, with an empty build list, build only a full pad', () => {
  const w = new CC.World({ seed: 5 });
  w.setSquadOrder('gather');
  const me = w.playerUnit();
  let stacked = 0, blueBuilt = 0, early = 0;
  step(w, 45, e => {
    if (e.type === 'stack' && e.team === 0) stacked++;
    if (e.type === 'built' && e.team === 0) { blueBuilt++; if (e.name !== 'Tank') early++; }
    // keep the player parked at home
    if (w.playerUnit()) { w.playerUnit().x = me.x; }
  });
  assert.ok(stacked >= 3, 'squad stacked ' + stacked);
  assert.strictEqual(early, 0, 'nothing smaller than a full pad was built for you');
});

test('follow keeps squadmates near you (all but the one or two left fetching crates)', () => {
  const w = new CC.World({ seed: 2 });
  w.setSquadOrder('follow');
  const me = w.playerUnit();
  step(w, 8);
  const mates = w.teamUnits(0, true).filter(u => u !== w.playerUnit() && u.role === 'follow');
  assert.ok(mates.length > 0);
  for (const u of mates) assert.ok(Math.hypot(u.x - me.x, u.z - me.z) < 8, 'mate strayed ' + Math.hypot(u.x - me.x, u.z - me.z));
});

test('attack sends squadmates toward an enemy base', () => {
  const w = new CC.World({ seed: 2 });
  w.setSquadOrder('attack');
  const home = w.teams[0].hq;
  const startD = w.teamUnits(0, true).map(u => Math.hypot(u.x - home.x, u.z - home.z));
  step(w, 6);
  const mates = w.teamUnits(0, true).filter(u => u !== w.playerUnit());
  const avg = mates.reduce((s, u) => s + Math.hypot(u.x - home.x, u.z - home.z), 0) / mates.length;
  assert.ok(avg > Math.max(...startD) + 10, 'squad did not leave base: ' + avg);
});

test('defend keeps squadmates around the base', () => {
  const w = new CC.World({ seed: 2 });
  w.setSquadOrder('defend');
  step(w, 10);
  const home = w.teams[0].hq;
  for (const u of w.teamUnits(0, true)) {
    if (u === w.playerUnit()) continue;
    assert.ok(Math.hypot(u.x - home.x, u.z - home.z) < 16);
  }
});

test('the AI picks stack sizes that match a recipe', () => {
  const w = new CC.World({ seed: 9 });
  for (let i = 0; i < 200; i++) {
    const s = CC.AI.chooseSize(w, w.teams[1], w.teamUnits(1, true).concat(w.teamUnits(1, true)));
    assert.ok(CC.RECIPES[s], 'bad size ' + s);
  }
});

test('a full AI match stays sane: no stuck states, no broken numbers, attacks happen', () => {
  const w = new CC.World({ seed: 1, autoPlayer: true });
  let attacks = 0, hqHits = 0;
  step(w, 420, e => {
    if (e.type === 'attackStart') attacks++;
    if (e.type === 'hqHit') hqHits++;
  });
  for (const u of w.units) {
    assert.ok(Number.isFinite(u.x) && Number.isFinite(u.z), 'unit position is a number');
    assert.ok(Math.abs(u.x) <= CC.WORLD.half && Math.abs(u.z) <= CC.WORLD.half, 'unit inside the arena');
  }
  for (const c of w.crates) assert.ok(Number.isFinite(c.x) && Number.isFinite(c.y));
  assert.ok(attacks >= 1, 'AI launched an attack');
  assert.ok(hqHits >= 1, 'some base got hit');
});

test('the same seed plays out the same way', () => {
  function run() {
    const w = new CC.World({ seed: 77, autoPlayer: true });
    step(w, 40);
    return w.units.map(u => u.type + u.x.toFixed(3) + u.z.toFixed(3)).join('|');
  }
  assert.strictEqual(run(), run());
});

test('AI squads are bold: earlier first waves, wider eyes, fewer called-off attacks, later retreats', () => {
  const a = CC.AGGRO;
  assert.ok(a.firstAttack < 1 && a.edge < 1 && a.giveUp < 0.6 && a.engage > 1 && a.retreatAt < 1);
  // a gatherer with nothing to fetch walks at an enemy 13 units away (farther than its plain look-out radius)
  const w = new CC.World({ seed: 3, noAI: true, startUnits: 0, startCrates: 0, homeCrates: 0, map: 'hills', aiTeams: 1 });
  CC.AI.init(w);
  const me = w.spawnUnit(1, 'trooper', -10, 24);
  w.spawnUnit(0, 'trooper', 3, 24);
  const x0 = me.x;
  for (let i = 0; i < 60 * 2; i++) { me.role = 'gather'; me.crateTarget = null; if (i % 10 === 0) CC.AI.act(w, me); w.update(1 / 60); }
  assert.ok(me.x > x0 + 1, 'went after the enemy (moved ' + (me.x - x0).toFixed(1) + ')');
});
