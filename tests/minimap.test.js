// The minimap: the arena's own ground under the dots, drawn once per match, and a red ring on your base while it is hit.
const test = require('node:test');
const assert = require('node:assert');
const CC = require('./load.js');

/** A canvas that remembers the colours it was painted with. */
function canvas(size) {
  const seen = { fills: [], rings: [], images: 0 };
  const c = { globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1, beginPath() {}, arc() {},
    fill() { seen.fills.push(this.fillStyle); }, fillRect() { seen.fills.push(this.fillStyle); }, strokeRect() {},
    stroke() { seen.rings.push(this.strokeStyle); }, drawImage() { seen.images++; } };
  return { width: size, height: size, seen, ctx: c, getContext: () => c };
}
let made = [];
globalThis.document = globalThis.document || {};
document.createElement = () => { const c = canvas(0); made.push(c); return c; };
require('../js/ui/hud.js');

function newHud() {
  const h = Object.create(CC.Hud.prototype), c = canvas(360);
  h.mini = c; h.miniCtx = c.ctx; h.watching = false;
  return h;
}
function match(map, opts) { return new CC.World(Object.assign({ seed: 3, map: map, noAI: true }, opts)); }

test('minimap: every arena is drawn in its own colours, once per match', () => {
  const h = newHud();
  CC.MAP_KEYS.forEach((key) => {
    made = [];
    const w = match(key);
    h.drawMinimap(w); h.drawMinimap(w);
    assert.strictEqual(made.length, 1, key + ': the ground is drawn once, then reused');
    const fills = made[0].seen.fills;
    assert.strictEqual(fills[0], w.map.look && w.map.look.ground ? w.map.look.ground[0] : '#86b960', key + ': ground colour');
    fills.forEach((f) => assert.match(String(f), /^(#[0-9a-f]{6}|rgba\([\d., ]+\))$/, key + ': a real colour'));
    assert.ok(fills.length > w.obstacles.length, key + ': obstacles and hills are on it');
  });
  made = [];
  h.drawMinimap(match('hills'));
  assert.strictEqual(made.length, 1, 'a new match on another map draws new ground');
});

test('minimap: a red ring on your base only while it is being hit, and never when you watch', () => {
  const h = newHud(), w = match('hills'), hq = w.teams[0].hq;
  const red = () => { h.mini.seen.rings = []; h.drawMinimap(w); return h.mini.seen.rings.filter((r) => r === '#ff4d4d').length; };
  w.time = 60;
  assert.strictEqual(red(), 0, 'quiet base');
  w.teams[1].hq.hurtT = 60;
  assert.strictEqual(red(), 0, 'someone else is hit');
  hq.hurtT = 60;
  assert.ok(red() > 0, 'your base is hit');
  h.watching = true;
  assert.strictEqual(red(), 0, 'watching: no base is yours');
  h.watching = false;
  w.time = 63;
  assert.strictEqual(red(), 0, 'the hits stopped');
  hq.hurtT = 63; hq.hp = 0;
  assert.strictEqual(red(), 0, 'the base has fallen');
});
