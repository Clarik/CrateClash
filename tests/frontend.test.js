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

test('watch the AI: camera keys, speeds, hold, a whole match to its winner, then watch again', function () {
  var out = cp.execFileSync(process.execPath, [path.join(__dirname, 'frontend-harness.js'), path.join(__dirname, '..'), '20', 'watch:snow'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  assert.match(out, /watch ended: (.+ wins!|Draw)/);
  assert.match(out, /OK\s*$/);
});

test('Boss Raid, played: boss bar counts down, the boss arrives, the raid ends cleared or failed, then plays again', function () {
  var out = cp.execFileSync(process.execPath, [path.join(__dirname, 'frontend-harness.js'), path.join(__dirname, '..'), '10', 'raid:hills'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  assert.match(out, /raid ended: Raid (cleared!|failed)/);
  assert.match(out, /OK\s*$/);
});

test('Boss Raid, watched at 8x on River Crossing: runs to its end', function () {
  var out = cp.execFileSync(process.execPath, [path.join(__dirname, 'frontend-harness.js'), path.join(__dirname, '..'), '10', 'raidwatch:river'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  assert.match(out, /raid ended: Raid (cleared!|failed)/);
  assert.match(out, /OK\s*$/);
});

test('disasters on, watched at 8x: the weather bar warns, then shows each disaster', function () {
  var out = cp.execFileSync(process.execPath, [path.join(__dirname, 'frontend-harness.js'), path.join(__dirname, '..'), '10', 'storm:hills'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  assert.match(out, /disasters seen: \w/);
  assert.match(out, /OK\s*$/);
});

test('Endless War, watched at 8x: running score, bases knocked out and back, never an end screen', function () {
  var out = cp.execFileSync(process.execPath, [path.join(__dirname, 'frontend-harness.js'), path.join(__dirname, '..'), '10', 'endless:hills'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  assert.match(out, /endless ok/);
  assert.match(out, /OK\s*$/);
});
