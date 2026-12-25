// v4.9: rivals in a free-for-all spread their attacks, the troop hints, and the music's controls.
const test = require('node:test');
const assert = require('node:assert');
const CC = require('./load');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

test('free-for-all: a base another rival is already attacking looks less tempting', () => {
  const s = CC.normalizeSetup({ mode: 'watch', map: 'hills', aiTeams: 3 });
  const w = new CC.World({ seed: 5, spectator: true, map: 'hills', teams: CC.makeTeams(s, 'hills', () => 0.4) });
  CC.AI.init(w);
  const me = w.teams[2];
  const picks = () => { const n = {}; for (let i = 0; i < 200; i++) { const t = CC.AI.chooseAttackTeam(w, me); n[t] = (n[t] || 0) + 1; } return n; };
  const before = picks();
  // the team 2 likes best is now under attack by team 1
  const fav = +Object.keys(before).sort((a, b) => before[b] - before[a])[0];
  const other = w.teams.find(t => t.id !== me.id && t.id !== fav);
  other.brain.mode = 'attack'; other.brain.attackTeam = fav;
  const after = picks();
  assert.ok((after[fav] || 0) < before[fav], 'fewer picks of the base already under attack: ' + JSON.stringify(before) + ' -> ' + JSON.stringify(after));
});

test('troop hints: every build has a short description', () => {
  for (let k = 1; k <= CC.RECIPE_COUNT; k++) {
    const r = CC.RECIPES[k];
    assert.ok(r.blurb && r.blurb.length > 20 && r.blurb.length < 110, k + ' ' + r.name + ': ' + r.blurb);
  }
});

test('music: a volume from 0 to 1, U toggles back to the last volume, the old saved levels still load', () => {
  const store = { 'crateclash.music': 'low' }; // how v4.9 saved it
  const sandbox = { localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; } } };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'ui', 'music.js'), 'utf8'), sandbox);
  const m = new sandbox.CC.Music({ ctx: null, muted: false });
  assert.strictEqual(m.vol, 0.5, 'v4.9 "low" loads as half volume');
  m.setMood('boss'); m.update(); // no audio yet: does nothing
  m.setVolume(0.7);
  assert.strictEqual(store['crateclash.music'], '0.7');
  assert.strictEqual(m.toggle(), false, 'U turns it off');
  assert.strictEqual(m.toggle(), true, 'and back on');
  assert.strictEqual(m.vol, 0.7, 'at the volume it had');
  const m2 = new sandbox.CC.Music({ ctx: null, muted: false });
  assert.strictEqual(m2.vol, 0.7, 'the volume is remembered');
});
