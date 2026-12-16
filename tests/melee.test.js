// Melee: the knife every infantry unit carries, and the Sword and Slam Hammer from armory crates.
const test = require('node:test');
const assert = require('node:assert');
const CC = require('./load');

function bare(extra) {
  return new CC.World(Object.assign({ seed: 3, noAI: true, startUnits: 0, startCrates: 0, homeCrates: 0, map: 'hills' }, extra || {}));
}

test('knife: infantry carry one; a stab hits only the one enemy in front, close up', () => {
  const w = bare();
  const a = w.spawnUnit(0, 'trooper', 0, 0);
  assert.ok(a.knife, 'troopers carry a knife');
  assert.ok(!w.spawnUnit(0, 'tank', 10, 10).knife, 'tanks do not');
  const near = w.spawnUnit(1, 'trooper', 0, 1);
  const next = w.spawnUnit(1, 'trooper', 0.7, 1.1);
  const behind = w.spawnUnit(1, 'trooper', 0, -1);
  a.facing = 0;
  const hits = w.stab(a);
  assert.deepStrictEqual(hits.map(h => h.id), [near.id], 'one target, the closest in front');
  assert.ok(near.hp < 100 && next.hp === 100 && behind.hp === 100);
  assert.strictEqual(w.stab(a), null, 'the knife needs a moment between stabs');
  const far = bare();
  const b = far.spawnUnit(0, 'trooper', 0, 0);
  far.spawnUnit(1, 'trooper', 0, 3);
  b.facing = 0;
  assert.strictEqual(far.stab(b).length, 0, 'out of reach');
});

test('knife: F stabs for the player, and AI units stab enemies that get right next to them', () => {
  const w = bare({ startUnits: 1 });
  const me = w.playerUnit();
  const e = w.spawnUnit(1, 'trooper', me.x + Math.sin(me.facing) * 1, me.z + Math.cos(me.facing) * 1);
  w.setInput({ aimX: e.x, aimZ: e.z, fire: false });
  assert.ok(w.playerStab());
  w.updateCombat(me, 1 / 60);
  assert.ok(e.hp < 100, 'F stabbed the enemy');
  const ai = bare();
  const u = ai.spawnUnit(1, 'trooper', 0, 0);
  const foe = ai.spawnUnit(2, 'trooper', 0.9, 0.2);
  ai.updateCombat(u, 1 / 60);
  assert.ok(foe.hp < 100, 'the AI stabbed the enemy next to it');
});

test('sword: one swing hits everyone in the arc in front, nobody behind, no knockback', () => {
  const w = bare();
  const a = w.spawnUnit(0, 'trooper', 0, 0);
  const f1 = w.spawnUnit(1, 'trooper', 0, 1.8), f2 = w.spawnUnit(2, 'trooper', 1.2, 1.2), back = w.spawnUnit(1, 'trooper', 0, -1.5);
  a.weapon = 'sword'; a.ammo = CC.WEAPONS.sword.ammo;
  const z1 = f1.z;
  w.fireAt(a, 0, 5);
  assert.ok(f1.hp < 100 && f2.hp < 100, 'both in front are hit');
  assert.strictEqual(back.hp, 100, 'not the one behind');
  assert.strictEqual(f1.z, z1, 'no knockback');
  assert.strictEqual(a.ammo, CC.WEAPONS.sword.ammo - 1, 'a swing wears the sword');
  assert.strictEqual(w.projectiles.length, 0, 'no bullets');
});

test('slam hammer: winds up, then hits everyone around and throws them back; it breaks after its swings', () => {
  const w = bare();
  const a = w.spawnUnit(0, 'heavy', 0, 0);
  const r = w.spawnUnit(1, 'trooper', 0, 2), l = w.spawnUnit(2, 'trooper', -2, 0), out = w.spawnUnit(1, 'trooper', 0, -6);
  a.weapon = 'hammer'; a.ammo = 1;
  w.fireAt(a, 0, 5);
  assert.ok(a.slam, 'winding up');
  assert.strictEqual(r.hp, 100, 'nothing hit during the wind-up');
  for (let i = 0; i < 40; i++) w.updateCombat(a, 1 / 60);
  assert.ok(r.hp < 100 && l.hp < 100, 'everyone around is hit, front and side');
  assert.strictEqual(out.hp, 100, 'out of reach');
  assert.ok(CC.dist(0, 0, r.x, r.z) > 3, 'thrown back');
  assert.strictEqual(a.weapon, a.baseWeapon, 'the hammer broke and the heavy has its minigun back');
  assert.ok(w.drainEvents().some(e => e.type === 'outOfAmmo' && e.broke));
});

test('melee in Boss Raid: sweeps and slams hurt allies, the knife never does, and the AI holds a swing that would', () => {
  const w = bare({ raid: true });
  const a = w.spawnUnit(0, 'trooper', 0, 0);
  const ally = w.spawnUnit(1, 'trooper', 0, 1);
  a.facing = 0;
  assert.strictEqual(w.stab(a).length, 0, 'a stab skips the ally');
  assert.strictEqual(ally.hp, 100);
  a.weapon = 'sword'; a.ammo = 30;
  assert.ok(w.allyInLine(a, 0, 3), 'the AI sees the ally in the swing');
  w.fireAt(a, 0, 3);
  assert.ok(ally.hp < 100, 'a sword swing hits an ally');
  assert.ok(w.ff.dmg > 0, 'counted as friendly fire');
  // an AI swordsman next to an ally and the boss holds the swing
  const boss = CC.Boss.spawn(w);
  boss.x = 0; boss.z = 4;
  const ai = w.spawnUnit(2, 'trooper', 0, 1.6);
  ai.weapon = 'sword'; ai.ammo = 30; ai.facing = 0;
  ally.x = 0.3; ally.z = 2.4; ally.hp = 100;
  w.updateCombat(ai, 1 / 60);
  assert.strictEqual(ally.hp, 100, 'held the swing');
  assert.ok(ai.blockedT != null);
});

test('melee: armory crates can hand out the sword and hammer, and AI teams fight with them', () => {
  assert.ok(CC.ARMORY_GUNS.includes('sword') && CC.ARMORY_GUNS.includes('hammer'));
  const w = bare();
  const u = w.spawnUnit(1, 'trooper', 0, 0);
  u.role = 'defend';
  const seen = new Set();
  for (let i = 0; i < 40; i++) { w.openArmory(u, { kind: 'armory' }); seen.add(u.weapon); }
  assert.ok(seen.has('sword') && seen.has('hammer'));
  // an AI hammer unit walks up to an enemy and slams it
  const g = new CC.World({ seed: 7, startUnits: 0, startCrates: 0, homeCrates: 0, map: 'hills' });
  const h = g.spawnUnit(1, 'heavy', 0, 0);
  h.weapon = 'hammer'; h.ammo = 14; h.role = 'defend';
  const foe = g.spawnUnit(2, 'trooper', 5, 0);
  foe.static = true; // stands still
  for (let i = 0; i < 60 * 6 && foe.alive; i++) g.update(1 / 60);
  assert.ok(foe.hp < 100, 'the hammer unit closed in and hit');
});

test('knife: F turns to the nearest enemy in front and lunges a step to reach it, still one enemy only', () => {
  const w = bare({ startUnits: 1 });
  const me = w.playerUnit();
  me.x = 0; me.z = 0; me.facing = 0;
  const a = w.spawnUnit(1, 'trooper', 0.9, 2.6);   // about 2.75 away, 20 degrees off your aim
  const b = w.spawnUnit(1, 'trooper', -1.0, 2.9);  // a little farther
  w.setInput({ aimX: 0, aimZ: 5, fire: false });
  w.playerStab();
  w.updateCombat(me, 1 / 60);
  assert.ok(a.hp < 100 && b.hp === 100, 'hit the nearest one only');
  assert.ok(me.z > 0.5, 'stepped in to reach it');
  assert.ok(w.drainEvents().some(e => e.type === 'lunge'));
  // too far, or behind you: no lunge and no hit
  const w2 = bare({ startUnits: 1 });
  const p = w2.playerUnit();
  p.x = 0; p.z = 0;
  const far = w2.spawnUnit(1, 'trooper', 0, 4.5);
  const back = w2.spawnUnit(1, 'trooper', 0, -2.2);
  w2.setInput({ aimX: 0, aimZ: 5, fire: false });
  w2.playerStab();
  w2.updateCombat(p, 1 / 60);
  assert.ok(far.hp === 100 && back.hp === 100 && Math.abs(p.z) < 0.01, 'nothing in reach in front');
});
