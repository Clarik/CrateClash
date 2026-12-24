// The end screen's table: a row for each team, the winners first and marked, names shown as typed.
const test = require('node:test');
const assert = require('node:assert');
const CC = require('./load.js');
require('../js/ui/hud.js');

function match(opts, setup) {
  const s = CC.normalizeSetup(Object.assign({ aiTeams: 3 }, setup));
  return new CC.World(Object.assign({ seed: 4, map: 'hills', teams: CC.makeTeams(s, 'hills') }, opts));
}
function rows(html) { return html.match(/<tr.*?<\/tr>/g).slice(1).map((r) => ({ won: /class="won"/.test(r), cells: r.match(/<td>.*?<\/td>/g).map((c) => c.replace(/<[^>]+>/g, '')) })); }
function fell(w, id, by) { w.damageHq(w.teams[id], 1e7, by); }

test('end table: a win puts your row first and marks only yours', () => {
  const w = match();
  w.teams[2].stats.kills = 50;
  [1, 2, 3].forEach((id) => fell(w, id, 0));
  w.update(1 / 60);
  assert.strictEqual(w.result, 'win');
  const r = rows(CC.resultTable(w, false));
  assert.strictEqual(r.length, 4);
  assert.match(r[0].cells[0], / you$/);
  assert.deepStrictEqual(r.map((x) => x.won), [true, false, false, false]);
  assert.strictEqual(r[0].cells[1], '100%');
  assert.ok(r.slice(1).every((x) => x.cells[1] === 'fell'));
});

test('end table: a defeat marks nobody as the winner, and teams still standing come before yours', () => {
  const w = match();
  fell(w, 0, 1);
  w.update(1 / 60);
  assert.strictEqual(w.result, 'lose');
  const r = rows(CC.resultTable(w, false));
  assert.ok(r.every((x) => !x.won));
  assert.match(r[3].cells[0], / you$/);
  assert.strictEqual(r[3].cells[1], 'fell');
});

test('end table: in 2 vs 2 your ally shares the win even if its base fell', () => {
  const w = match({}, { game: 'versus', pairs: true });
  assert.ok(w.sides, 'this is a 2 vs 2 match');
  const ally = w.teams.findIndex((t) => t.id !== 0 && w.sides[t.id] === w.sides[0]);
  fell(w, ally, 2);
  w.teams.forEach((t) => { if (w.sides[t.id] !== w.sides[0]) fell(w, t.id, 0); });
  w.update(1 / 60);
  assert.strictEqual(w.result, 'win');
  const r = rows(CC.resultTable(w, false));
  assert.deepStrictEqual(r.map((x) => x.won), [true, true, false, false]);
  assert.match(r[1].cells[0], /your ally/);
});

test('end table: a raid is sorted by boss damage and lists allies downed only when there were any', () => {
  const w = match({ raid: true });
  w.teams[2].stats.bossDmg = 900.4; w.teams[1].stats.bossDmg = 100;
  let html = CC.resultTable(w, true);
  assert.doesNotMatch(html, /Allies downed/);
  assert.doesNotMatch(html, />you</, 'nobody is you in a watched raid');
  assert.strictEqual(rows(html)[0].cells[2], '900');
  w.ff.kills = 1; w.teams[1].stats.allyKills = 1;
  html = CC.resultTable(w, true);
  assert.match(html, /Allies downed/);
  assert.strictEqual(rows(html)[1].cells[3], '1');
});

test('end table: a team name cannot break the page', () => {
  const w = match();
  w.teams[1].name = '<img src=x>';
  assert.match(CC.resultTable(w, false), /&lt;img src=x&gt;/);
});
