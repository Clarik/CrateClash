// The renderer between matches: markers show in every match, and the last match's scene is given back to the graphics card.
const test = require('node:test');
const assert = require('node:assert');
const CC = require('./load.js');

const noop = () => {};
const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : noop), set: (t, k, v) => { t[k] = v; return true; } });
globalThis.document = globalThis.document || { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
globalThis.window = globalThis.window || { devicePixelRatio: 1, innerWidth: 1280, innerHeight: 720 };
const warn = console.warn; console.warn = noop; // three.min.js prints a notice about its file name
const THREE = globalThis.THREE = require('../js/vendor/three.min.js');
console.warn = warn;
THREE.WebGLRenderer = function () { this.shadowMap = {}; };
THREE.WebGLRenderer.prototype = { setPixelRatio: noop, setSize: noop, render: noop };
require('../js/render/models.js');
require('../js/render/renderer.js');

function match(opts) { return new CC.World(Object.assign({ seed: 7, noAI: true, autoAim: true }, opts)); }
function newRenderer() { return new CC.Renderer({ clientWidth: 1280, clientHeight: 720 }); }
function run(r, w, secs) { for (let i = 0; i < secs * 60; i++) { w.update(1 / 60); r.handleEvents(w, w.drainEvents()); if (i % 6 === 0) r.sync(w, 0.1, null); } }
/** Every geometry in a scene, once. */
function shapes(scene) { const s = new Set(); scene.traverse((o) => { if (o.geometry) s.add(o.geometry); }); return s; }

test('renderer: the auto-aim ring, the thief marker and the boss marker show in the second match too', () => {
  const r = newRenderer();
  for (let n = 1; n <= 3; n++) {
    const w = match();
    r.build(w);
    const me = w.playerUnit(), foe = w.teamUnits(1, true)[0];
    foe.x = me.x + 5; foe.z = me.z;
    const c = w.crates[0]; c.state = 'carried'; c.carrier = foe; foe.carrying = c; c.stolenFrom = 0;
    run(r, w, 0.5);
    assert.ok(r.aimMark.visible && r.aimMark.parent === r.scene, 'auto-aim ring in match ' + n);
    assert.ok(r.thiefMarks.length === 1 && r.thiefMarks[0].visible && r.thiefMarks[0].parent === r.scene, 'thief marker in match ' + n);
  }
  for (let n = 1; n <= 2; n++) {
    const w = new CC.World({ seed: 7, raid: true });
    w.time = CC.BOSS.arriveAt;
    r.build(w);
    run(r, w, 1);
    assert.ok(r.bossMark.visible && r.bossMark.parent === r.scene, 'boss marker in raid ' + n);
  }
});

test('renderer: a new match frees the old scene, but not the shapes every match shares', () => {
  const r = newRenderer();
  const w = match();
  r.build(w);
  run(r, w, 0.5);
  const old = shapes(r.scene);
  const freed = new Set();
  old.forEach((g) => g.addEventListener('dispose', () => freed.add(g)));
  let shadow = 0;
  r.sun.shadow.map = { dispose: () => { shadow++; } };
  const groundMat = r.ground.material;
  let ground = 0, texture = 0;
  groundMat.addEventListener('dispose', () => { ground++; });
  groundMat.map.dispose = () => { texture++; };
  const next = match({ seed: 8 });
  r.build(next);
  assert.strictEqual(freed.size, 0, 'the old scene is kept until the new one has been drawn');
  r.sync(next, 0.1, null);
  old.forEach((g) => assert.strictEqual(freed.has(g), !g.userData.shared, 'freed unless shared'));
  assert.ok(freed.size > 100, 'most of the old scene is freed: ' + freed.size);
  assert.deepStrictEqual([shadow, ground, texture], [1, 1, 1], 'shadow map, ground material and ground texture');
  // two setup changes before a frame is drawn: neither scene is forgotten
  const mid = shapes(r.scene);
  let midFreed = 0;
  mid.forEach((g) => { if (!g.userData.shared) g.addEventListener('dispose', () => { midFreed++; }); });
  r.build(match({ seed: 9 }));
  r.build(match({ seed: 10 }));
  assert.ok(midFreed > 100, 'a scene replaced twice in a row is freed');
});

test('renderer: a unit that falls and a crate that is used up take their shapes with them', () => {
  const r = newRenderer();
  const w = match();
  r.build(w);
  run(r, w, 0.2);
  const foe = w.teamUnits(1, true)[0], crate = w.crates[0];
  const gone = [r.unitObjs.get(foe.id).root, r.crateObjs.get(crate.id).group].map((o) => shapes(o));
  const freed = new Set();
  gone.forEach((s) => s.forEach((g) => g.addEventListener('dispose', () => freed.add(g))));
  w.damageUnit(foe, 1e6, 0);
  w.crates.splice(w.crates.indexOf(crate), 1);
  run(r, w, 0.2);
  gone.forEach((s, i) => assert.ok([...s].every((g) => freed.has(g)), (i ? 'crate' : 'unit') + ' shapes are freed'));
});

test('renderer: the ground under the mouse is where the drawn ground is, on every arena', () => {
  const r = newRenderer();
  CC.MAP_KEYS.forEach((map) => {
    const w = match({ map: map });
    r.build(w);
    // the camera over a few places: your base, the middle (hills) and a corner
    [[w.teams[0].hq.x, w.teams[0].hq.z], [0, 0], [25, -25]].forEach((at) => {
      r.camera.position.set(at[0], 24, at[1] + 18);
      r.camera.lookAt(at[0], 0, at[1]);
      r.scene.updateMatrixWorld(true); r.camera.updateMatrixWorld(true);
      let far = 0, n = 0;
      for (let nx = -0.95; nx <= 0.96; nx += 0.38) for (let ny = -0.95; ny <= 0.96; ny += 0.38) {
        const spot = r.screenToGround(nx, ny);
        const drawn = r.raycaster.intersectObject(r.ground, false)[0]; // the slow way: try every triangle of the ground
        if (!drawn) continue;
        n++;
        if (!spot || CC.dist(spot.x, spot.z, drawn.point.x, drawn.point.z) > 0.25) far++;
      }
      assert.ok(n > 16, map + ': most of the screen shows ground');
      assert.ok(far <= 1, map + ' at ' + at + ': ' + far + ' of ' + n + ' spots are off');
    });
  });
});

test('renderer: a green plus shows beside the health bar while a unit heals at its base', () => {
  const r = newRenderer(), w = match();
  r.build(w);
  const u = w.teamUnits(0, true).filter((m) => m.id !== w.playerUnitId)[0], hq = w.teams[0].hq;
  const plus = () => { r.sync(w, 0.1, null); const o = r.unitObjs.get(u.id); return !!(o.plus && o.plus.visible && o.bar.visible); };
  u.x = hq.x + 4; u.z = hq.z; u.hurtT = -99;
  assert.ok(!plus(), 'fit: nothing to heal');
  u.hp = u.maxHp * 0.3;
  assert.ok(plus(), 'hurt and at home');
  u.hurtT = w.time;
  assert.ok(!plus(), 'just hit: not healing yet');
  u.hurtT = -99; u.x = 0; u.z = 0;
  assert.ok(!plus(), 'far from home');
  u.x = hq.x + 4; u.z = hq.z; hq.hp = 0;
  assert.ok(!plus(), 'no base, no healing');
});

test('renderer: a medic\'s puddle is drawn on the slope it lies on, bubbles, fades and is freed when it dries up', () => {
  const r = newRenderer(), w = match({ map: 'hills', autoAim: false });
  r.build(w);
  const medic = w.spawnUnit(0, 'medic', 6, 3), pal = w.spawnUnit(0, 'trooper', 6, -3);
  pal.hp = 30; pal.static = true; pal.cooldown = 1e9; medic.static = true;
  let puddle = null;
  for (let i = 0; i < 120 && !puddle; i++) { run(r, w, 0.1); puddle = r.acidObjs.size ? [...r.acidObjs.values()][0] : null; }
  assert.ok(puddle && puddle.parent === r.scene, 'a puddle is drawn');
  medic.cooldown = 1e9;
  puddle.updateMatrixWorld(true);
  const v = new THREE.Vector3(), pos = puddle.children[0].geometry.attributes.position;
  puddle.scale.set(1, 1, 1); puddle.updateMatrixWorld(true);
  for (let i = 0; i < pos.count; i += 7) {
    v.fromBufferAttribute(pos, i).applyMatrix4(puddle.matrixWorld);
    assert.ok(Math.abs(v.y - CC.heightAt(v.x, v.z)) < 0.12, 'lies on the ground at ' + v.x.toFixed(1) + ', ' + v.z.toFixed(1));
  }
  const freed = new Set(), geos = [...shapes(puddle)];
  geos.forEach((g) => g.addEventListener('dispose', () => freed.add(g)));
  run(r, w, CC.ACID.secs + 1);
  assert.strictEqual(r.acidObjs.size, 0);
  assert.ok(geos.every((g) => freed.has(g)), 'its shapes are freed');
});

test('renderer: the troop bar\'s pictures: one for each build, made once per colour, and nothing left behind', () => {
  const r = newRenderer(), target = [], clear = [];
  assert.strictEqual(r.troopPictures(1), null, 'a browser that cannot read a drawing back: no pictures');
  Object.assign(r.gl, {
    getClearColor: (c) => c.setHex(0x123456), getClearAlpha: () => 1, setClearColor: (c, a) => clear.push([new THREE.Color(c).getHex(), a]), clear: noop,
    setRenderTarget: (t) => target.push(t), readRenderTargetPixels: (t, x, y, w, h, px) => { px.fill(0); for (let i = 0; i < 4 * 50; i++) px[(w * 60 + 20) * 4 + i] = 200; }
  });
  const made = [], create = document.createElement;
  document.createElement = () => { const c = { getContext: () => ({ createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData: noop }), toDataURL: () => 'pic' + made.push([c.width, c.height]) }; return c; };
  const dispose = THREE.BufferGeometry.prototype.dispose;
  let pics, freed = 0;
  THREE.BufferGeometry.prototype.dispose = function () { freed++; return dispose.call(this); };
  try { pics = r.troopPictures(0x3b82f6); assert.strictEqual(r.troopPictures(0x3b82f6), pics, 'made once'); } finally { document.createElement = create; THREE.BufferGeometry.prototype.dispose = dispose; }
  assert.deepStrictEqual(Object.keys(pics).map(Number), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepStrictEqual(made[0], [50, 1], 'cut to what was drawn');
  assert.strictEqual(made.length, 7);
  assert.strictEqual(target[target.length - 1], null, 'the screen is drawn on again');
  assert.deepStrictEqual(clear[clear.length - 1], [0x123456, 1], 'with its own background');
  assert.ok(freed > 60, 'the models are freed: ' + freed);
});
