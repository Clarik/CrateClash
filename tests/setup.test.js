const test = require('node:test');
const assert = require('node:assert');
const CC = require('./load');

test('setup: broken or missing saves turn into a playable default', () => {
  for (const bad of [null, 'x', 42, {}, { aiTeams: 7, difficulty: 'insane', teams: 'no' }]) {
    const s = CC.normalizeSetup(bad);
    assert.strictEqual(s.aiTeams, 2);
    assert.strictEqual(s.difficulty, 'normal');
    assert.deepStrictEqual(s.teams.map(t => t.color), ['blue', 'red', 'gold', 'green']);
  }
});

test('setup: no two teams share a colour', () => {
  const s = CC.normalizeSetup({ teams: [{ color: 'green' }, { color: 'green' }, { color: 'pink' }] });
  const colors = s.teams.map(t => t.color);
  assert.strictEqual(new Set(colors).size, 4, colors.join());
  assert.strictEqual(colors[0], 'green');
  assert.strictEqual(colors[2], 'pink');
});

test('setup: names are trimmed, kept short and stripped of markup', () => {
  assert.strictEqual(CC.cleanName('  <b>Rust</b>   Bucket  '), 'bRustb Bucket');
  assert.strictEqual(CC.cleanName('A'.repeat(40)).length, CC.NAME_MAX);
  assert.strictEqual(CC.cleanName('Équipe Ñ 7'), 'Équipe Ñ 7');
});

test('setup: teams get the chosen names and colours, empty names fall back to the colour', () => {
  const teams = CC.makeTeams({ teams: [{ name: 'Crate Crew', color: 'teal' }, { name: '', color: 'purple' }, { name: 'Scrap', color: 'white' }] });
  assert.deepStrictEqual(teams.map(t => t.name), ['Crate Crew', 'Purple', 'Scrap']);
  assert.strictEqual(teams[0].css, '#14b8a6');
  assert.ok(teams[0].isPlayer && !teams[1].isPlayer);
  const w = new CC.World({ seed: 1, teams });
  assert.strictEqual(w.teams[2].name, 'Scrap');
  assert.strictEqual(w.teams[2].color, 0xe5e7eb);
});

test('one AI team: a two-team match that ends when its base falls', () => {
  const w = new CC.World({ seed: 2, teams: CC.makeTeams({ aiTeams: 1 }) });
  assert.strictEqual(w.teams.length, 2);
  assert.ok(w.units.every(u => u.team === 0 || u.team === 1));
  for (let i = 0; i < 600; i++) w.update(1 / 60);
  w.teams[1].hq.hp = 0;
  w.update(1 / 60);
  assert.strictEqual(w.result, 'win');
});

test('one AI team: the lone rival waits longer before its first attack', () => {
  function firstAttack(teams) {
    const w = new CC.World({ seed: 5, teams, difficulty: 'normal' });
    for (let i = 0; i < 60 * 400; i++) {
      w.update(1 / 60);
      if (w.drainEvents().some(e => e.type === 'attackStart')) return w.time;
    }
    return Infinity;
  }
  const duel = firstAttack(CC.makeTeams({ aiTeams: 1, teams: [{}, { strategy: 'balanced' }] }));
  const earliest = CC.DIFFICULTY.normal.firstAttack * CC.AGGRO.firstAttack;
  assert.ok(duel >= earliest * 1.8 && duel < 400, 'first attack at ' + duel);
});

test('setup: the screen starts simple, Detailed is kept, and folded options say what was changed', () => {
  require('../js/ui/setup-screen.js');
  assert.strictEqual(CC.normalizeSetup({}).hud, 'simple');
  assert.strictEqual(CC.normalizeSetup({ hud: 'detailed' }).hud, 'detailed');
  assert.strictEqual(CC.normalizeSetup({ hud: 'huge' }).hud, 'simple');
  assert.deepStrictEqual(CC.setupChanges(CC.defaultSetup()), [], 'nothing to say about the defaults');
  const s = CC.defaultSetup();
  s.difficulty = 'hard'; s.disasters = true; s.hud = 'detailed'; s.teams[0].name = 'Crew'; s.teams[2].strategy = CC.STRATEGY_KEYS[0];
  assert.deepStrictEqual(CC.setupChanges(s), ['AI hard', 'Disasters on', 'Detailed screen', 'Your names and colours', 'Set AI plans']);
  s.game = 'raid';
  assert.strictEqual(CC.setupChanges(s)[0], 'Boss hard');
});
