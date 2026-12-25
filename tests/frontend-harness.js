// Headless check of the browser code: runs index.html scripts with a fake page and a stubbed WebGL renderer,
// plays a few minutes of frames with key presses, and prints OK if nothing threw.
var path = require('path'), fs = require('fs'), vm = require('vm');
var root = process.argv[2] || path.join(__dirname, '..');
function noop() {}
function ctx2d() { return new Proxy({}, { get: function (t, k) { if (k in t) return t[k]; if (k === 'measureText') return function () { return { width: 10 }; }; if (k === 'createLinearGradient' || k === 'createRadialGradient') return function () { return { addColorStop: noop }; }; if (k === 'getImageData') return function () { return { data: new Uint8ClampedArray(4) }; }; return noop; }, set: function (t, k, v) { t[k] = v; return true; } }); }
var listeners = {};
function el(id) {
  var e = { id: id, style: {}, children: [], textContent: '', innerHTML: '', width: 300, height: 150, clientWidth: 1280, clientHeight: 720,
    classList: { _s: new Set(['hidden']), add: function (c) { this._s.add(c); }, remove: function (c) { this._s.delete(c); }, contains: function (c) { return this._s.has(c); }, toggle: function (c, f) { if (f === undefined) f = !this._s.has(c); f ? this._s.add(c) : this._s.delete(c); return f; } },
    _l: {}, addEventListener: function (t, f) { (this._l[t] = this._l[t] || []).push(f); }, removeEventListener: noop,
    fire: function (t, ev) { (this._l[t] || []).forEach(function (f) { f(Object.assign({ preventDefault: noop, stopPropagation: noop, currentTarget: e, target: e, button: 0, key: '' }, ev || {})); }); },
    appendChild: function (c) { this.children.push(c); return c; }, removeChild: noop, insertBefore: function (c) { return c; },
    querySelectorAll: function () { return orderBtns; }, querySelector: function () { return el('q'); },
    getContext: function () { return ctx2d(); }, getBoundingClientRect: function () { return { left: 0, top: 0, width: 1280, height: 720 }; },
    setAttribute: function (k, v) { this['attr_' + k] = v; }, getAttribute: function (k) { return this['attr_' + k]; }, blur: noop, focus: noop, focusable: true };
  return e;
}
var els = {};
var orderBtns = ['follow', 'defend', 'attack', 'gather'].map(function (o) { var b = el('ob'); b.attr_data_order = o; b.setAttribute('data-order', o); return b; });
var document = { getElementById: function (id) { return els[id] || (els[id] = el(id)); }, createElement: function (t) { return el(t); }, querySelectorAll: function () { return orderBtns; }, querySelector: function () { return el('q'); }, body: el('body'), addEventListener: noop, hidden: false };
var win = el('window'); win.innerWidth = 1280; win.innerHeight = 720; win.devicePixelRatio = 1;
var rafQ = [];
var store = {};
// 'map:<key>' or 'watch:<key>' starts with a saved setup on that map with three AI teams;
// 'raid:<key>' and 'raidwatch:<key>' do the same for a Boss Raid, played or watched
// 'storm:<key>' watches a match with disasters on
// 'endless:<key>' watches an Endless War match
var preset = /^(map|watch|raid|raidwatch|storm|endless):(\w+)$/.exec(process.argv[4] || '');
if (preset) store['crateclash.setup'] = JSON.stringify({ mode: /watch|storm|endless/.test(preset[1]) ? 'watch' : 'play', game: /raid/.test(preset[1]) ? 'raid' : preset[1] === 'endless' ? 'endless' : 'versus', map: preset[2], aiTeams: preset[1] === 'raid' ? 2 : 3, disasters: preset[1] === 'storm' });
var sandbox = { console: console, document: document, window: win, Math: Math, Date: Date, setTimeout: setTimeout, clearTimeout: clearTimeout, performance: { now: function () { return Date.now(); } },
  localStorage: { getItem: function (k) { return k in store ? store[k] : null; }, setItem: function (k, v) { store[k] = String(v); } },
  requestAnimationFrame: function (f) { rafQ.push(f); return rafQ.length; }, navigator: { userAgent: 'node' }, AudioContext: undefined, Float32Array: Float32Array, Uint8Array: Uint8Array, Uint8ClampedArray: Uint8ClampedArray, Uint16Array: Uint16Array, Uint32Array: Uint32Array, Int32Array: Int32Array, Int8Array: Int8Array, Int16Array: Int16Array, Float64Array: Float64Array, ArrayBuffer: ArrayBuffer, DataView: DataView, Map: Map, Set: Set, WeakMap: WeakMap, Symbol: Symbol, Promise: Promise, Error: Error, JSON: JSON };
sandbox.self = sandbox; sandbox.globalThis = sandbox;
win.addEventListener = function (t, f) { (listeners[t] = listeners[t] || []).push(f); };
vm.createContext(sandbox);
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var scripts = []; html.replace(/<script src="([^"]+)"/g, function (m, s) { scripts.push(s); });
scripts.forEach(function (s) {
  vm.runInContext(fs.readFileSync(path.join(root, s), 'utf8'), sandbox, { filename: s });
  if (s.indexOf('three.min.js') >= 0) {
    var T = sandbox.THREE;
    var renders = 0;
    T.WebGLRenderer = function () { this.shadowMap = {}; this.domElement = el('c'); this.info = { render: {} }; };
    T.WebGLRenderer.prototype = { setPixelRatio: noop, setSize: noop, setClearColor: noop, render: function (sc, cam) { renders++; sc.updateMatrixWorld(); }, dispose: noop };
    T.CanvasTexture = function () { this.isTexture = true; this.image = {}; this.needsUpdate = false; this.repeat = new T.Vector2(); this.offset = new T.Vector2(); this.wrapS = this.wrapT = 0; this.clone = function () { return this; }; this.dispose = noop; };
  }
});
if (scripts.length < 10) throw new Error('scripts missing');
function key(k, down, extra) { (listeners[down ? 'keydown' : 'keyup'] || []).forEach(function (f) { f(Object.assign({ key: k, code: k, preventDefault: noop, target: document.body, repeat: false }, extra || {})); }); }
var t = 0;
function hidden(id) { return document.getElementById(id).classList.contains('hidden'); }
function frames(n, each, ms) { for (var i = 0; i < n; i++) { t += ms || 16.7; var q = rafQ; rafQ = []; q.forEach(function (f) { f(t); }); if (each) each(i); } }
frames(5);
if (process.argv[4] === 'setup') {
  // use the title screen's team setup: rename, recolour, one rival, hard AI, and check typing does not steer the game
  var box = document.getElementById('setup');
  // v4.10 layout: labelled rows (label, then a group of buttons): mode, game, rivals, map; the map's blurb; More options
  var segOf = function (r) { return r.children[1]; };
  var gameRow = box.children[1], countRow = box.children[2], mapRow = box.children[3], moreRow = box.children[5], more = box.children[6];
  // the rarely used options start folded away under More options, and open with one click
  if (!more.classList.contains('hidden') || !/More options/.test(moreRow.children[0].textContent)) throw new Error('More options should start folded: ' + moreRow.children[0].textContent);
  moreRow.children[0].fire('click');
  if (more.classList.contains('hidden')) throw new Error('More options should open');
  // More options: a header, the four team rows, then AI level, disasters and screen rows
  if (more.children[0].children[1].textContent !== 'Name') throw new Error('the team table should have a header row');
  var rows = more.children.slice(1, 5), diffRow = more.children[5], disRow = more.children[6], scrRow = more.children[7];
  var nameBox = rows[0].children[1];
  nameBox.value = 'Crate Crew';
  nameBox.fire('input');
  key('e', true);
  (listeners.keydown || []).forEach(function (f) { f({ key: 'r', target: nameBox, preventDefault: noop, repeat: false }); });
  rows[0].children[2].children[3].fire('click');   // green
  rows[1].children[2].children[3].fire('click');   // AI 1 asks for green too: swaps, you get red
  segOf(countRow).children[0].fire('click');        // 1 AI team
  segOf(diffRow).children[2].fire('click');         // Hard
  segOf(mapRow).children[sandbox.CC.MAP_KEYS.indexOf('river')].fire('click'); // River Crossing
  rows[1].children[3].fire('click');                // AI 1: from a random plan to the first named one
  segOf(gameRow).children[1].fire('click');         // Boss Raid
  if (countRow.children[0].textContent !== 'Allies') throw new Error('in a raid the AI teams are allies: ' + countRow.children[0].textContent);
  var firstPlan = sandbox.CC.STRATEGY_KEYS[0];
  var saved = JSON.parse(store['crateclash.setup']);
  if (saved.game !== 'raid') throw new Error('raid not saved');
  if (saved.aiTeams !== 1 || saved.difficulty !== 'hard' || saved.teams[0].name !== 'Crate Crew' ||
      saved.teams[0].color !== 'red' || saved.teams[1].color !== 'green' || saved.map !== 'river' || saved.teams[1].strategy !== firstPlan) throw new Error('setup not saved: ' + store['crateclash.setup']);
  if (!rows[2].classList.contains('off') || !rows[3].classList.contains('off')) throw new Error('unused team rows should be greyed out');
  // the Disasters toggle: off by default, on after a click, saved with the setup
  var disOff = segOf(disRow).children[0], disOn = segOf(disRow).children[1];
  if (!disOff.classList.contains('on') || JSON.parse(store['crateclash.setup']).disasters) throw new Error('disasters should start off');
  disOn.fire('click');
  if (!disOn.classList.contains('on') || disOff.classList.contains('on') || !JSON.parse(store['crateclash.setup']).disasters) throw new Error('On should switch disasters on: ' + store['crateclash.setup']);
  // the screen: simple by default, Detailed is saved and brings back every panel
  if (JSON.parse(store['crateclash.setup']).hud !== 'simple') throw new Error('the screen should start simple');
  segOf(scrRow).children[1].fire('click');
  if (JSON.parse(store['crateclash.setup']).hud !== 'detailed') throw new Error('Detailed should be saved: ' + store['crateclash.setup']);
  // folded again, the line beside More options says what was changed
  moreRow.children[0].fire('click');
  if (!more.classList.contains('hidden')) throw new Error('More options should fold again');
  var sum = moreRow.children[1].textContent;
  if (!/Boss hard/.test(sum) || !/Disasters on/.test(sum) || !/Detailed screen/.test(sum) || !/names and colours/.test(sum)) throw new Error('summary should list the changes: ' + sum);
  console.log('summary: ' + sum);
  if (document.getElementById('hud').classList.contains('simple')) throw new Error('the detailed screen should not be simple');
  // back to Simple for the rest of the run
  moreRow.children[0].fire('click');
  segOf(scrRow).children[0].fire('click');
  if (!document.getElementById('hud').classList.contains('simple')) throw new Error('Simple should switch the screen back');
  // v4.9: a Back button at the bottom of More options, and Esc, fold it away again
  var backRow = more.children[more.children.length - 1];
  if (!/Back/.test(backRow.children[0].textContent)) throw new Error('More options should end with a Back button: ' + backRow.children[0].textContent);
  backRow.children[0].fire('click');
  if (!more.classList.contains('hidden')) throw new Error('Back should fold More options');
  moreRow.children[0].fire('click');
  key('Escape', true); key('Escape', false);
  if (!more.classList.contains('hidden')) throw new Error('Esc should fold More options');
  if (!hidden('pauseOv')) throw new Error('Esc on the title screen should not pause');
  // v4.10: Settings from the title screen: sliders for music and sound effects, a mute box, Back and Esc
  document.getElementById('settingsBtn').fire('click');
  if (hidden('settingsOv')) throw new Error('Settings should open');
  var mv = document.getElementById('musicVol'); mv.value = 35; mv.fire('input');
  var sv = document.getElementById('sfxVol'); sv.value = 60; sv.fire('input');
  var mu = document.getElementById('muteAll'); mu.checked = true; mu.fire('change');
  if (store['crateclash.music'] !== '0.35' || store['crateclash.sfx'] !== '0.6' || store['crateclash.muted'] !== '1') throw new Error('settings not saved: ' + JSON.stringify(store));
  if (document.getElementById('musicVal').textContent !== '35%') throw new Error('music value label: ' + document.getElementById('musicVal').textContent);
  mu.checked = false; mu.fire('change');
  document.getElementById('settingsBack').fire('click');
  if (!hidden('settingsOv')) throw new Error('Back should close Settings');
  document.getElementById('settingsBtn').fire('click');
  key('Escape', true); key('Escape', false);
  if (!hidden('settingsOv')) throw new Error('Esc should close Settings');
  // the slider or box you just used keeps the keyboard: Esc and M still work there, but its own keys are left to it
  var slider = { tagName: 'INPUT', type: 'range' }, box2 = { tagName: 'INPUT', type: 'checkbox' }, kept = 0;
  document.getElementById('settingsBtn').fire('click');
  key('ArrowLeft', true, { target: slider, preventDefault: function () { kept++; } });
  key(' ', true, { target: box2, preventDefault: function () { kept++; } });
  if (kept) throw new Error('arrows and Space belong to the slider and the box');
  key('m', true, { target: slider });
  if (store['crateclash.muted'] !== '1') throw new Error('M should mute with a slider in focus');
  key('m', true, { target: slider, repeat: true });
  if (store['crateclash.muted'] !== '1') throw new Error('holding M should not flicker');
  key('m', true, { target: slider });
  key('Escape', true, { target: slider });
  if (!hidden('settingsOv')) throw new Error('Esc should close Settings with a slider in focus');
  document.getElementById('settingsBtn').fire('click');
  key('Enter', true, { target: box2 });
  key('p', true); // would open the pause menu if a match had started
  if (!hidden('settingsOv') || !hidden('pauseOv')) throw new Error('Enter should close Settings, not start the match');
  console.log('setup ' + store['crateclash.setup']);
}
if (preset && /raid/.test(preset[1])) {
  // a Boss Raid, played (you do nothing, your allies fight) or watched at 8x, to its end
  var bossBar = document.getElementById('bossBar');
  var need = function (ok, what) { if (!ok) throw new Error(what + ' | boss bar: ' + bossBar.innerHTML); };
  var watchingRaid = preset[1] === 'raidwatch';
  document.getElementById('startBtn').fire('click');
  frames(30);
  need(!hidden('bossBar') && /arrives in/.test(bossBar.innerHTML), 'boss bar should count down to the boss');
  if (watchingRaid) { key('4', true); key('4', false); }
  var m = 0;
  while (!/Phase/.test(bossBar.innerHTML) && m < 3000) { frames(10, null, 100); m += 10; }
  need(/Phase 1 of 3/.test(bossBar.innerHTML), 'boss bar should show the boss once it arrives');
  if (!watchingRaid) {
    // fire a few shots at it, then leave the fight to the allies
    var cv = document.getElementById('game');
    cv.fire('mousemove', { clientX: 640, clientY: 330 }); cv.fire('mouseenter');
    cv.fire('mousedown', { button: 0, clientX: 640, clientY: 330 });
    frames(120);
    cv.fire('mouseup', { button: 0 });
  }
  m = 0;
  while (hidden('endOv') && m < 9000) { frames(50, null, 100); m += 50; }
  need(!hidden('endOv'), 'the raid should end');
  var rt = document.getElementById('endTitle').textContent;
  need(/^Raid (cleared!|failed)$/.test(rt), 'end screen should say how the raid went: ' + rt);
  need(/boss/.test(document.getElementById('endStats').textContent), 'end stats should list damage to the boss');
  var table = document.getElementById('endTable').innerHTML;
  need(/Boss damage/.test(table) && (table.match(/<tr>/g) || []).length === 1 + JSON.parse(store['crateclash.setup']).aiTeams + 1 && />you</.test(table) === !watchingRaid, 'end table should have a row for each team: ' + table);
  console.log('raid ended: ' + rt + ' | ' + document.getElementById('endText').textContent + ' | ' + document.getElementById('endStats').textContent);
  key('r', true); key('r', false); frames(30);
  need(hidden('endOv') && /arrives in/.test(bossBar.innerHTML), 'R should start a new raid');
  frames(60 * Number(process.argv[3] || 10));
  console.log('OK');
  process.exit(0);
}
if (preset && preset[1] === 'endless') {
  // Endless War: the scoreboard keeps a running score, bases come back, and no end screen ever shows
  document.getElementById('startBtn').fire('click');
  frames(30);
  key('4', true); key('4', false);
  var teamsEl = document.getElementById('teams'), sawDown = false, k2 = 0;
  while (k2 < 9000) {
    frames(5, null, 100); k2 += 5;
    if (/back in \d+ s/.test(teamsEl.innerHTML)) sawDown = true;
    if (!hidden('endOv')) throw new Error('Endless War should never end');
    if (sawDown && /shielded/.test(teamsEl.innerHTML)) break;
  }
  if (!/\d+ KOs/.test(teamsEl.innerHTML)) throw new Error('no running score: ' + teamsEl.innerHTML);
  if (!sawDown) throw new Error('never saw a base knocked out');
  console.log('endless ok after ' + k2 + ' frames');
  console.log('OK');
  process.exit(0);
}
if (preset && preset[1] === 'storm') {
  // disasters on: the weather bar warns first, then names each disaster while it lasts
  var wbar = document.getElementById('weatherBar');
  document.getElementById('startBtn').fire('click');
  frames(30);
  if (!hidden('weatherBar')) throw new Error('no weather at the start: ' + wbar.innerHTML);
  key('4', true); key('4', false);
  var names = {}, warned = 0, k = 0;
  while (Object.keys(names).length < 3 && hidden('endOv') && k < 9000) {
    frames(5, null, 100); k += 5;
    var wm = /<b(?: class="warn")?>([A-Za-z ]+?)(?: in \d+ s)?<\/b>/.exec(wbar.innerHTML);
    if (/ in \d+ s/.test(wbar.innerHTML)) warned++;
    else if (wm) names[wm[1]] = true;
  }
  if (!warned) throw new Error('the weather bar should warn before a disaster');
  if (Object.keys(names).length < 2) throw new Error('should have seen several disasters: ' + Object.keys(names));
  console.log('disasters seen: ' + Object.keys(names).join(', '));
  frames(60 * Number(process.argv[3] || 10));
  console.log('OK');
  process.exit(0);
}
if (preset && preset[1] === 'watch') {
  // watch the AI: camera modes, speeds, hold, then let the match run to its end at 8x
  var bar = document.getElementById('watchBar'), hudEl = document.getElementById('hud');
  var want = function (ok, what) { if (!ok) throw new Error(what + ' | bar: ' + bar.innerHTML); };
  want(/next team/.test(document.getElementById('keyBar').innerHTML), 'the key bar should show the watch keys');
  want(document.getElementById('startText').textContent === 'Watch', 'start button should say Watch');
  document.getElementById('startBtn').fire('click');
  frames(30);
  want(hudEl.classList.contains('watch'), 'HUD should be in watch mode');
  want(/Following the action/.test(bar.innerHTML), 'camera should start on the action');
  key('Tab', true); key('Tab', false); frames(5);
  want(/Following /.test(bar.innerHTML) && !/the action/.test(bar.innerHTML), 'Tab should follow a team');
  key('d', true); frames(20); key('d', false); frames(2);
  want(/Free camera/.test(bar.innerHTML), 'WASD should free the camera');
  key('f', true); key('f', false); frames(2);
  want(/Following the action/.test(bar.innerHTML), 'F should follow the action');
  (listeners.blur || []).forEach(function (f) { f({}); });
  want(hidden('pauseOv'), 'a watched match carries on when you switch to another window');
  key(' ', true); key(' ', false); frames(2);
  want(/Carry on/.test(bar.innerHTML), 'Space should hold the match');
  key(' ', true); key(' ', false);
  key('4', true); key('4', false); frames(2);
  want(/class="on"><span class="key">4/.test(bar.innerHTML), '4 should pick 8x');
  var n = 0;
  while (hidden('endOv') && n < 4000) { frames(50, null, 100); n += 50; }
  want(!hidden('endOv'), 'the match should end');
  var endTitle = document.getElementById('endTitle').textContent;
  want(/ wins!$|^Draw$/.test(endTitle), 'end screen should name the winner: ' + endTitle);
  want(document.getElementById('againText').textContent === 'Watch again', 'again button should say Watch again');
  var wonRows = (document.getElementById('endTable').innerHTML.match(/class="won"/g) || []).length;
  want(wonRows === (endTitle === 'Draw' ? 0 : 1), 'the winner should stand out in the end table: ' + document.getElementById('endTable').innerHTML);
  console.log('watch ended: ' + endTitle + ' | ' + document.getElementById('endText').textContent + ' | ' + document.getElementById('endStats').textContent);
  key('r', true); key('r', false); frames(30);
  want(hidden('endOv') && /Following the action/.test(bar.innerHTML), 'R should start a new watched match');
  frames(60 * Number(process.argv[3] || 30));
  console.log('OK');
  process.exit(0);
}
// the match panels wait behind the title screen, and H does not open the help there
var hudBox = document.getElementById('hud');
if (!hudBox.classList.contains('atTitle')) throw new Error('the title screen should hide the match panels');
var helpWas = hidden('hints'); key('h', true); key('h', false);
if (hidden('hints') !== helpWas) throw new Error('H should do nothing on the title screen');
document.getElementById('startBtn').fire('click');
if (hudBox.classList.contains('atTitle')) throw new Error('a match should show its panels');
var canvas = document.getElementById('game');
canvas.fire('mousemove', { clientX: 700, clientY: 300 }); canvas.fire('mouseenter');
canvas.fire('mousedown', { button: 0, clientX: 700, clientY: 300 });
key('w', true);
frames(600, function (i) {
  if (i === 100) key('w', false), key('a', true);
  if (i === 200) key('a', false), key('e', true), key('e', false);
  if (i === 250) key('b', true), key('b', false);
  if (i === 300) key('Tab', true), key('Tab', false);
  if (i === 320) key('#', true, { code: 'Digit3', shiftKey: true }), key('#', false, { code: 'Digit3', shiftKey: true });
  if (i === 325 && !/Attack/.test(document.getElementById('notice').innerHTML + document.getElementById('notice').textContent)) throw new Error('Shift+3 should give the attack order: ' + document.getElementById('notice').innerHTML);
  if (i === 330) key('3', true), key('3', false), key('6', true), key('6', false);
  if (i === 340) key('h', true), key('h', false);
  if (i === 400) key('p', true), key('p', false);
  if (i === 420) key('p', true), key('p', false);
  if (i === 450) canvas.fire('wheel', { deltaY: 100 });
  if (i === 460) canvas.fire('mousedown', { button: 2, clientX: 640, clientY: 400 });
});
orderBtns[2].fire('click');
// build list: 3 and 6 were queued with the number keys, Shift+3 gave the attack order, ~ takes the first off
var troops = document.getElementById('troopBar').children, slots = document.getElementById('queueBar').children;
function listed() { return slots.filter(function (b) { return /\bfull\b/.test(b.className); }).map(function (b) { return b.title.split(/,| \(|: /)[0]; }); }
frames(2);
// (your squad may already have built the Grenadier if the pad had 3 crates)
if (listed().indexOf('Tank') < 0) throw new Error('the build list should show the Tank: ' + listed());
var items = listed().length;
key('`', true, { code: 'Backquote' }); key('`', false, { code: 'Backquote' }); frames(2);
if (listed().length !== items - 1) throw new Error('~ should remove the first item: ' + listed());
// the troop bar: a click adds a troop, a click on the list takes that one off
while (listed().length) { key('`', true, { code: 'Backquote' }); frames(2); }
frames(20);
if (troops.length !== 7 || slots.length !== 6) throw new Error('7 troops and 6 places: ' + troops.length + ', ' + slots.length);
troops[5].fire('click'); troops[6].fire('click'); troops[4].fire('click'); frames(1);
if (listed().join() !== 'Tank,Medic,Turret') throw new Error('clicks should line up Tank, Medic, Turret: ' + listed());
slots[1].fire('click'); slots[5].fire('click'); frames(1);
if (listed().join() !== 'Tank,Turret') throw new Error('a click should take the Medic off and an empty place does nothing: ' + listed());
key('p', true); key('p', false); troops[0].fire('click'); slots[0].fire('click'); key('p', true); key('p', false); frames(1);
if (listed().join() !== 'Tank,Turret') throw new Error('the troop bar should rest while paused: ' + listed());
// holding fire lets the mouse through the panels
if (!document.body.classList.contains('aiming')) throw new Error('the fire button is held');
(listeners.mouseup || []).forEach(function (f) { f({ button: 0 }); });
if (document.body.classList.contains('aiming')) throw new Error('and let go');
console.log('build list ok');
// resets: each asks first, No leaves the match alone, Yes does it
function expect(ok, what) { if (!ok) throw new Error(what); }
// the shortcut bar is always on screen (K hides and shows it), and F stabs
var keyBar = document.getElementById('keyBar');
expect(!hidden('keyBar') && /build list/.test(keyBar.innerHTML) && /help/.test(keyBar.innerHTML) && !/knife/.test(keyBar.innerHTML), 'the simple key bar should list only the main keys: ' + keyBar.innerHTML);
expect(document.getElementById('hud').classList.contains('simple'), 'the screen should start simple');
expect(/^Pad/.test(document.getElementById('padHead').innerHTML) && /Squad of \d+|Waiting|gone/.test(document.getElementById('unitCard').innerHTML), 'the pad card says what the pad holds, the unit card shows the squad: ' + document.getElementById('padHead').innerHTML);
key('f', true); key('f', false); frames(5);
key('k', true); key('k', false);
expect(hidden('keyBar') && store['crateclash.keybar'] === 'hidden', 'K should hide the key bar');
key('k', true); key('k', false);
expect(!hidden('keyBar'), 'K should show it again');
console.log('key bar ok');
key('r', true, { ctrlKey: true }); key('t', true, { metaKey: true }); key('p', true, { altKey: true });
expect(hidden('confirmOv') && hidden('pauseOv'), 'browser shortcuts such as Ctrl+R should not reach the game');
key('p', true); key('p', false);
document.getElementById('pauseSettingsBtn').fire('click');
key('r', true); key('t', true);
expect(hidden('confirmOv') && !hidden('settingsOv'), 'R and T should do nothing behind Settings');
key('Escape', true);
expect(hidden('settingsOv') && !hidden('pauseOv'), 'Esc goes from Settings back to the pause menu');
key('p', true); key('p', false);
key('r', true); key('r', false);
expect(!hidden('confirmOv'), 'R should ask before restarting');
key('n', true); key('n', false);
expect(hidden('confirmOv') && hidden('pauseOv'), 'No should go back to the match');
frames(30);
// switching to another window pauses the match, and changes nothing when it is paused already
function blur() { (listeners.blur || []).forEach(function (f) { f({}); }); }
blur();
expect(!hidden('pauseOv'), 'switching away should pause the match');
blur();
expect(!hidden('pauseOv'), 'and it stays paused');
key('p', true); key('p', false);
expect(hidden('pauseOv'), 'P carries on');
key('p', true); key('p', false);
document.getElementById('restartBtn').fire('click');
expect(!hidden('confirmOv') && hidden('pauseOv'), 'Restart button should ask');
key('Escape', true); key('Escape', false);
expect(hidden('confirmOv') && !hidden('pauseOv'), 'Esc should cancel back to the pause menu');
key('r', true); key('r', false);
key('y', true); key('y', false);
expect(hidden('confirmOv') && hidden('pauseOv') && hidden('title'), 'Yes should restart straight into play');
frames(60);
key('t', true); key('t', false);
expect(!hidden('confirmOv'), 'T should ask before leaving the match');
document.getElementById('confirmYes').fire('click');
expect(!hidden('title') && hidden('confirmOv') && hudBox.classList.contains('atTitle'), 'team setup should show the title screen without the match panels');
frames(30);
store['crateclash.setup'] = JSON.stringify({ aiTeams: 1, difficulty: 'hard', teams: [{ name: 'X', color: 'pink' }] });
document.getElementById('resetSetupBtn').fire('click');
expect(!hidden('confirmOv'), 'reset setup should ask');
key('Enter', true); key('Enter', false);
var reset = JSON.parse(store['crateclash.setup']);
expect(reset.aiTeams === 2 && reset.difficulty === 'normal' && reset.teams[0].color === 'blue' && reset.teams[0].name === '', 'setup not reset: ' + store['crateclash.setup']);
expect(!hidden('title'), 'Enter on the question should not start the match');
document.getElementById('startBtn').fire('click');
expect(hidden('title'), 'start again');
console.log('resets ok');
// long run with AI controlling: just let it go
frames(60 * Number(process.argv[3] || 120));
console.log('OK');
