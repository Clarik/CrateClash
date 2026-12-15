/* Crate Clash - starts the game and runs the main loop. */
(function (root) {
  'use strict';
  var CC = root.CC;
  var STEP = 1 / 60;

  var canvas = document.getElementById('game');
  var renderer = new CC.Renderer(canvas);
  var sound = new CC.Sound();
  var hud = new CC.Hud(function (order) { if (world) world.setSquadOrder(order); });
  var world = null;
  var started = false, paused = false, ended = false;
  var acc = 0, last = performance.now();
  var aim = null;

  var title = document.getElementById('title');
  var pauseOv = document.getElementById('pauseOv');
  var endOv = document.getElementById('endOv');
  var hints = document.getElementById('hints');

  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } return null; }

  // team setup: names, colours, AI teams, difficulty. Older saves kept only the difficulty.
  var setup;
  try { setup = JSON.parse(store('crateclash.setup') || 'null'); } catch (e) { setup = null; }
  if (!setup) { setup = CC.defaultSetup(); setup.difficulty = store('crateclash.difficulty') || 'normal'; }
  setup = CC.normalizeSetup(setup);
  var setupScreen = new CC.SetupScreen(document.getElementById('setup'), setup, function (s) {
    setup = s;
    store('crateclash.setup', JSON.stringify(s));
    if (!started) newGame(); // the arena behind the title shows the new colours
  });

  function newGame() {
    var mapKey = CC.resolveMap(setup);
    world = new CC.World({ seed: (Math.random() * 1e9) | 0, map: mapKey, difficulty: setup.difficulty, teams: CC.makeTeams(setup, mapKey) });
    renderer.build(world);
    hud.reset();
    var docEl = document.documentElement;
    if (docEl && docEl.style && docEl.style.setProperty) {
      docEl.style.setProperty('--team', world.teams[0].css);
      docEl.style.setProperty('--team-ink', setup.teams[0].color === 'white' ? '#11161d' : '#fff');
    }
    ended = false;
    acc = 0;
    endOv.classList.add('hidden');
  }

  function start() {
    if (started && !ended) return;
    sound.unlock();
    if (ended) newGame();
    started = true;
    paused = false;
    title.classList.add('hidden');
    pauseOv.classList.add('hidden');
    canvas.focus();
  }

  function setPaused(p) {
    if (!started || ended) return;
    paused = p;
    pauseOv.classList.toggle('hidden', !paused);
  }

  // --- resets, each behind a yes/no question so a stray key press can't throw a match away ---
  var confirmOv = document.getElementById('confirmOv');
  var confirmYes = null, confirmNo = null;
  function ask(heading, text, yes, no) {
    document.getElementById('confirmTitle').textContent = heading;
    document.getElementById('confirmText').textContent = text;
    confirmYes = yes;
    confirmNo = no || null;
    confirmOv.classList.remove('hidden');
  }
  function answer(ok) {
    if (!confirmYes) return false;
    var f = ok ? confirmYes : confirmNo;
    confirmYes = confirmNo = null;
    confirmOv.classList.add('hidden');
    if (f) f();
    return true;
  }
  /** Same teams, colours and difficulty, fresh match. */
  function restartMatch() {
    newGame();
    started = true;
    paused = false;
    pauseOv.classList.add('hidden');
    canvas.focus();
  }
  /** Leave the match and show the title screen with the team setup. */
  function toSetup() {
    started = false;
    paused = false;
    pauseOv.classList.add('hidden');
    newGame();
    title.classList.remove('hidden');
  }
  function askRestart() {
    if (!started) return;
    if (ended) { restartMatch(); return; } // the match is over: nothing to lose
    var wasPaused = paused;
    setPaused(true);
    pauseOv.classList.add('hidden');
    ask('Restart match?', 'This match ends and a new one starts with the same teams.', restartMatch,
      function () { if (wasPaused) pauseOv.classList.remove('hidden'); else setPaused(false); });
  }
  function askSetup() {
    if (!started) return;
    if (ended) { toSetup(); return; }
    var wasPaused = paused;
    setPaused(true);
    pauseOv.classList.add('hidden');
    ask('Back to team setup?', 'This match ends. You can change teams, colours and difficulty before the next one.', toSetup,
      function () { if (wasPaused) pauseOv.classList.remove('hidden'); else setPaused(false); });
  }
  function askResetSetup() {
    ask('Reset team setup?', 'Names, colours, rivals and difficulty go back to the defaults.', function () { setupScreen.reset(); });
  }

  function showHints(show) {
    hints.classList.toggle('hidden', !show);
    store('crateclash.hints', show ? 'shown' : 'hidden');
  }

  var input = new CC.Input(canvas, {
    carry: function () { if (started && !paused && !ended) world.playerToggleCarry(); },
    build: function () { if (started && !paused && !ended) world.playerBuild(); },
    cycle: function () { if (started && !paused && !ended) world.cyclePlayerUnit(); },
    follow: function () { world.setSquadOrder('follow'); },
    defend: function () { world.setSquadOrder('defend'); },
    attack: function () { world.setSquadOrder('attack'); },
    gather: function () { world.setSquadOrder('gather'); },
    hints: function () { showHints(hints.classList.contains('hidden')); },
    pause: function () { if (answer(false)) return; if (!started) return; setPaused(!paused); },
    restart: function () { if (!confirmYes) askRestart(); },
    toSetup: function () { if (!confirmYes) askSetup(); },
    start: function () { if (answer(true)) return; if (!started || ended) start(); },
    yes: function () { answer(true); },
    no: function () { answer(false); },
    zoom: function (dir) { renderer.zoom = CC.clamp(renderer.zoom + dir * 0.08, 0.6, 1.5); }
  });
  window.addEventListener('keydown', function (e) {
    sound.unlock();
    if (CC.typing(e)) return;
    if (e.key.toLowerCase() === 'm') {
      var muted = sound.toggle();
      hud.notice(muted ? 'Sound off' : 'Sound on');
    }
  });
  canvas.addEventListener('mousedown', function () { sound.unlock(); });

  document.getElementById('startBtn').addEventListener('click', start);
  document.getElementById('resumeBtn').addEventListener('click', function () { setPaused(false); });
  document.getElementById('restartBtn').addEventListener('click', askRestart);
  document.getElementById('setupBtn').addEventListener('click', askSetup);
  document.getElementById('againBtn').addEventListener('click', restartMatch);
  document.getElementById('endSetupBtn').addEventListener('click', toSetup);
  document.getElementById('resetSetupBtn').addEventListener('click', function (e) { e.currentTarget.blur(); askResetSetup(); });
  document.getElementById('confirmYes').addEventListener('click', function () { answer(true); });
  document.getElementById('confirmNo').addEventListener('click', function () { answer(false); });
  document.getElementById('hintsBtn').addEventListener('click', function (e) { e.currentTarget.blur(); showHints(hints.classList.contains('hidden')); });
  document.getElementById('hintsClose').addEventListener('click', function () { showHints(false); });
  window.addEventListener('resize', function () { renderer.resize(); });

  showHints(store('crateclash.hints') !== 'hidden');

  function showEnd(result) {
    ended = true;
    var t = world.teams[0];
    var mins = Math.floor(world.time / 60), secs = Math.floor(world.time % 60);
    document.getElementById('endTitle').textContent = result === 'win' ? 'Victory!' : 'Defeat';
    document.getElementById('endText').textContent = result === 'win'
      ? (world.teams.length > 2 ? 'Every enemy base is rubble.' : 'The enemy base is rubble.') + ' Your crew stacked its way to the top.'
      : 'Your base fell. Stack faster next time!';
    document.getElementById('endStats').textContent =
      world.difficulty.name + ' AI · time ' + mins + ':' + (secs < 10 ? '0' : '') + secs + ' · built ' + t.stats.built + ' · knocked out ' + t.stats.kills + ' · lost ' + t.stats.lost;
    endOv.classList.remove('hidden');
  }

  function frame(now) {
    var dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (input.mouse.inside) aim = renderer.screenToGround(input.mouse.nx, input.mouse.ny);
    if (started && !paused && !ended) {
      var mv = input.move();
      world.setInput({
        moveX: mv.x, moveZ: mv.z,
        aimX: aim ? aim.x : 0, aimZ: aim ? aim.z : 0,
        fire: input.firing() && !!aim
      });
      acc += dt;
      while (acc >= STEP) {
        world.update(STEP);
        acc -= STEP;
        var events = world.drainEvents();
        renderer.handleEvents(world, events);
        hud.handleEvents(world, events);
        sound.handleEvents(world, events);
        if (world.result && !ended) { showEnd(world.result); break; }
      }
    }
    renderer.sync(world, dt, started ? aim : null);
    hud.update(world, dt);
    requestAnimationFrame(frame);
  }

  newGame();
  requestAnimationFrame(function (t) { last = t; frame(t); });
})(typeof globalThis !== 'undefined' ? globalThis : this);
