// Watched matches: same setup, different seeds, different endings; and no AI plan wins nearly every time.
const test = require('node:test');
const assert = require('node:assert');
const CC = require('./load');

function watch(setup, seed) {
  const rng = CC.makeRng(seed * 7919);
  const s = CC.normalizeSetup(Object.assign({ mode: 'watch' }, setup));
  const map = CC.resolveMap(s, () => rng.next());
  const teams = CC.makeTeams(s, map, () => rng.next());
  const w = new CC.World({ seed, spectator: true, map, teams, difficulty: s.difficulty });
  while (!w.result && w.time < 1500) { w.update(1 / 60); w.drainEvents(); }
  return { w, map, plans: teams.map(t => t.style) };
}

test('variety: four teams with the same fixed plans on the same map do not always end the same way', () => {
  const plans = ['rusher', 'turtle', 'tanker', 'flanker'];
  const winners = [];
  for (let seed = 1; seed <= 6; seed++) {
    const { w } = watch({ map: 'hills', aiTeams: 3, teams: plans.map(p => ({ strategy: p })) }, seed);
    assert.strictEqual(w.result, 'over', 'seed ' + seed + ' should finish (overtime makes sure)');
    winners.push(w.winner);
  }
  assert.ok(new Set(winners).size >= 2, 'winners: ' + winners.join());
});

test('variety: random plans on random maps spread the wins, and no plan wins nearly every time', () => {
  const bySlot = {}, byPlan = {};
  const n = 8;
  for (let seed = 1; seed <= n; seed++) {
    const { w, plans } = watch({ map: 'random', aiTeams: 3 }, seed);
    assert.strictEqual(w.result, 'over');
    const plan = w.winner == null ? 'draw' : plans[w.winner];
    bySlot[w.winner] = (bySlot[w.winner] || 0) + 1;
    byPlan[plan] = (byPlan[plan] || 0) + 1;
  }
  const info = JSON.stringify({ bySlot, byPlan });
  assert.ok(Object.keys(bySlot).length >= 3, 'winning teams ' + info);
  assert.ok(Object.keys(byPlan).length >= 3, 'winning plans ' + info);
  assert.ok(Math.max(...Object.values(byPlan)) <= n / 2, 'one plan won too often ' + info);
});
