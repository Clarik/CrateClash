// v4.9: an AI crate carrier that keeps getting hit drops the crate and fights back, then goes back for it.
const test = require('node:test');
const assert = require('node:assert');
const CC = require('./load');

function world() {
  const w = new CC.World({ seed: 3, startUnits: 0, startCrates: 0, homeCrates: 0, map: 'hills' });
  CC.AI.init(w);
  return w;
}
function carrierAt(w, x, z) {
  const u = w.spawnUnit(1, 'trooper', x, z);
  const c = { id: w.nextId++, kind: 'normal', x, y: 0, z, state: 'carried', carrier: u.id, padTeam: null };
  w.crates.push(c);
  u.carrying = c; c.carrier = u; u.role = 'gather';
  return { u, c };
}

test('carrier: three hits in a few seconds make it drop the crate and fight back', () => {
  const w = world();
  const { u, c } = carrierAt(w, 0, 0);
  w.damageUnit(u, 3, 0, null);
  w.damageUnit(u, 3, 0, null);
  assert.ok(u.carrying, 'two light hits: it keeps carrying');
  w.damageUnit(u, 3, 0, null);
  assert.strictEqual(u.carrying, null, 'the third hit makes it drop the crate');
  assert.strictEqual(c.state, 'ground');
  assert.ok(u.fightBackUntil > w.time, 'it turns to fight');
  assert.strictEqual(u.crateTarget, c, 'and it remembers the crate to come back for');
});

test('carrier: one heavy hit (a quarter of its health) is enough', () => {
  const w = world();
  const { u } = carrierAt(w, 0, 0);
  w.damageUnit(u, u.maxHp * 0.3, 0, null);
  assert.strictEqual(u.carrying, null);
});

test('carrier: hits spread out over time do not count', () => {
  const w = world();
  const { u } = carrierAt(w, 0, 0);
  for (let i = 0; i < 3; i++) { w.damageUnit(u, 3, 0, null); w.time += CC.CARRIER_FIGHT.secs + 0.5; }
  assert.ok(u.carrying, 'three light hits far apart: still carrying');
});

test('carrier: close to its own pad it finishes the delivery', () => {
  const w = world();
  const pad = w.teams[1].pad;
  const { u } = carrierAt(w, pad.x + pad.r + 1, pad.z);
  for (let i = 0; i < 4; i++) w.damageUnit(u, 5, 0, null);
  assert.ok(u.carrying, 'near home it keeps the crate');
});

test('carrier: your own unit never drops a crate by itself', () => {
  const w = world();
  const me = w.playerUnit() || w.spawnUnit(0, 'trooper', 5, 5);
  w.playerUnitId = me.id;
  const c = { id: w.nextId++, kind: 'normal', x: 5, y: 0, z: 5, state: 'carried', carrier: me.id, padTeam: null };
  w.crates.push(c); me.carrying = c; c.carrier = me;
  for (let i = 0; i < 4; i++) w.damageUnit(me, 5, 1, null);
  assert.ok(me.carrying, 'the player decides');
});
