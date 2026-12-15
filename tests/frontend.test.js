var test = require('node:test');
var assert = require('node:assert');
var cp = require('child_process');
var path = require('path');

test('browser code runs headless: start, move, carry, build, orders, pause, resets, two minutes of play', function () {
  var out = cp.execFileSync(process.execPath, [path.join(__dirname, 'frontend-harness.js'), path.join(__dirname, '..'), '120'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  assert.match(out, /resets ok/);
  assert.match(out, /OK\s*$/);
});

test('team setup: rename, recolour, one AI team, hard AI, then two minutes of play', function () {
  var out = cp.execFileSync(process.execPath, [path.join(__dirname, 'frontend-harness.js'), path.join(__dirname, '..'), '120', 'setup'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  assert.match(out, /setup \{/);
  assert.match(out, /OK\s*$/);
});

for (const key of ['canyon', 'snow', 'river']) {
  test('browser code draws and plays ' + key + ' with four teams', function () {
    var out = cp.execFileSync(process.execPath, [path.join(__dirname, 'frontend-harness.js'), path.join(__dirname, '..'), '30', 'map:' + key], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    assert.match(out, /OK\s*$/);
  });
}
