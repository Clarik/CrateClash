/* Crate Clash - starts the game and runs the main loop. */
(function (root) {
  'use strict';
  var CC = root.CC;
  var STEP = 1 / 60;

  var canvas = document.getElementById('game');
  var renderer = new CC.Renderer(canvas);
  var sound = new CC.Sound();
  // auto aim (Settings, I key): on unless turned off, and remembered
  var autoAimOn = store('crateclash.autoaim') !== 'off';
  var music = new CC.Music(sound);
  var spec = new CC.Spectator();
  var hud = new CC.Hud(function (order) { if (world) world.setSquadOrder(order); }, function (sp) {
    if (sp === 'hold') spec.toggleHold(); else spec.setSpeed(Number(sp));
  }, {
    // the troop bar does the same as the number keys
    add: function (n) { if (playing()) world.queueBuild(n); },
    remove: function (i) { if (playing()) world.unqueueBuild(i); }
  });
  var world = null;
  var watching = false; // spectator: every team is AI and the keys move the camera
  var started = false, paused = false, ended = false;
  var acc = 0, last = performance.now(), followT = 0;
  var aim = null;

  var title = document.getElementById('title');
  var pauseOv = document.getElementById('pauseOv');
  var endOv = document.getElementById('endOv');
  var hints = document.getElementById('hints');
  var soundHint = document.getElementById('soundHint');
  // what each build gives you, from the one list in data.js: the help panel's list and hover hints on the title screen
  (function () {
    var list = document.getElementById('troopList');
    var html = '';
    for (var k = 1; k <= CC.RECIPE_COUNT; k++) html += '<li><b>' + k + '</b> ' + CC.RECIPES[k].name + ': ' + CC.RECIPES[k].blurb + '</li>';
    if (list) list.innerHTML = html;
    var cards = document.querySelectorAll ? document.querySelectorAll('.recipes div') : [];
    Array.prototype.forEach.call(cards, function (d, i) { if (CC.RECIPES[i + 1]) d.title = CC.RECIPES[i + 1].blurb; });
  })();

  /** A match you play is running, so the keys and the troop bar act on it. */
  function playing() { return started && !paused && !ended && !watching; }

  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } return null; }

  // team setup: names, colours, AI teams, difficulty. Older saves kept only the difficulty.
  var setup;
  try { setup = JSON.parse(store('crateclash.setup') || 'null'); } catch (e) { setup = null; }
  if (!setup) { setup = CC.defaultSetup(); setup.difficulty = store('crateclash.difficulty') || 'normal'; }
  setup = CC.normalizeSetup(setup);
  var setupScreen = new CC.SetupScreen(document.getElementById('setup'), setup, function (s) {
    setup = s;
    store('crateclash.setup', JSON.stringify(s));
    showStartText();
    if (!started) newGame(); // the arena behind the title shows the new colours
  });
  function showStartText() { document.getElementById('startText').textContent = setup.mode === 'watch' ? 'Watch' : 'Start'; }
  showStartText();

  function newGame() {
    var mapKey = CC.resolveMap(setup);
    watching = setup.mode === 'watch';
    world = new CC.World({ autoAim: autoAimOn, seed: (Math.random() * 1e9) | 0, map: mapKey, difficulty: setup.difficulty, spectator: watching, raid: setup.game === 'raid', endless: setup.game === 'endless', disasters: setup.disasters, teams: CC.makeTeams(setup, mapKey) });
    renderer.build(world);
    hud.reset();
    hud.setWatching(watching);
    hud.setDetail(setup.hud === 'detailed');
    hud.setRaid(world.raid);
    if (!watching) hud.setTroopPictures(renderer.troopPictures(world.teams[0].color));
    var keepSpeed = spec.speedIdx;
    spec.reset();
    spec.speedIdx = keepSpeed;
    renderer.camTarget = null;
    renderer.zoom = watching ? 1.35 : 1;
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
    closeSettings();
    if (ended) newGame();
    started = true;
    paused = false;
    hud.setTitle(false);
    title.classList.add('hidden');
    pauseOv.classList.add('hidden');
    canvas.focus();
  }

  function setPaused(p) {
    if (!started || ended) return;
    paused = p;
    pauseOv.classList.toggle('hidden', !paused);
  }

  // switching to another window or tab pauses a match you play, so your unit isn't left standing there; one you watch carries on
  function lookedAway() { if (!paused && !watching) setPaused(true); }
  window.addEventListener('blur', lookedAway);
  document.addEventListener('visibilitychange', function () { if (document.hidden) lookedAway(); });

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
    hud.setTitle(true);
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
    carry: function () { if (playing()) world.playerToggleCarry(); },
    build: function () { if (playing()) world.playerBuild(); },
    cycle: function () {
      if (watching) { spec.nextTeam(world); return; }
      if (started && !paused && !ended) world.cyclePlayerUnit();
    },
    digit: function (n, shift) {
      if (watching) { if (n <= CC.WATCH_SPEEDS.length) spec.setSpeed(n - 1); return; }
      if (!started || paused || ended) return;
      if (shift) { if (n <= CC.ORDERS.length) world.setSquadOrder(CC.ORDERS[n - 1]); }
      else if (CC.RECIPES[n]) world.queueBuild(n);
    },
    unqueue: function () { if (playing()) world.unqueueBuild(); },
    action: function () {
      if (watching) spec.followAction();
      else if (started && !paused && !ended) world.playerStab();
    },
    hold: function () { if (watching && started && !ended) spec.toggleHold(); },
    hints: function () { if (started) showHints(hints.classList.contains('hidden')); },
    keyBar: function () {
      if (!started) return; // neither shows on the title screen
      keyBarOn = !keyBarOn;
      hud.setKeyBar(keyBarOn);
      store('crateclash.keybar', keyBarOn ? 'shown' : 'hidden');
      hud.notice(keyBarOn ? 'Key bar on (K to hide)' : 'Key bar hidden (K to show)');
    },
    pause: function () {
      if (answer(false)) return;
      if (closeSettings()) return;
      // Esc on the title screen backs out of More options
      if (!started || !title.classList.contains('hidden')) { setupScreen.closeMore(); return; }
      setPaused(!paused);
    },
    // Settings in front: only its own keys work, so R or T cannot start something behind it, and Enter closes it like Back
    restart: function () { if (!confirmYes && !settingsOpen()) askRestart(); },
    toSetup: function () { if (!confirmYes && !settingsOpen()) askSetup(); },
    start: function () { if (answer(true) || closeSettings()) return; if (!started || ended) start(); },
    yes: function () { answer(true); },
    no: function () { answer(false); },
    zoom: function (dir) { renderer.zoom = CC.clamp(renderer.zoom + dir * 0.08, 0.6, watching ? 2.4 : 1.5); }
  });
  window.addEventListener('keydown', function (e) {
    sound.unlock();
    if (CC.ignoreKey(e) || e.repeat) return;
    if (e.key.toLowerCase() === 'm') {
      var muted = sound.toggle();
      showSettings();
      hud.notice(muted ? 'Sound off' : 'Sound on');
    }
    if (e.key.toLowerCase() === 'i') {
      setAutoAim(!autoAimOn);
      hud.notice(autoAimOn ? 'Auto aim on: your gun picks the closest enemy (I to turn off)' : 'Auto aim off: aim with the mouse (I to turn on)', 2.5);
    }
    if (e.key.toLowerCase() === 'u') {
      var on = music.toggle();
      showSettings();
      hud.notice(on ? 'Music on (U to turn off)' : 'Music off (U to turn on)');
    }
  });
  canvas.addEventListener('mousedown', function () { sound.unlock(); });
  // browsers only allow sound after a click or key press: any click on the page starts it, so the menu music plays at once
  window.addEventListener('pointerdown', function () { sound.unlock(); }, true);
  window.addEventListener('click', function () { sound.unlock(); }, true);

  // Settings: music and sound-effects sliders and mute, kept between visits; Back or Esc returns
  var settingsOv = document.getElementById('settingsOv');
  var autoAimBox = document.getElementById('autoAim');
  function setAutoAim(on) {
    autoAimOn = !!on;
    if (world) world.autoAim = autoAimOn;
    store('crateclash.autoaim', autoAimOn ? 'on' : 'off');
    showSettings();
  }
  autoAimBox.addEventListener('change', function () { setAutoAim(autoAimBox.checked); });
  var musicVol = document.getElementById('musicVol'), sfxVol = document.getElementById('sfxVol'), muteAll = document.getElementById('muteAll');
  function showSettings() {
    musicVol.value = Math.round(music.vol * 100);
    sfxVol.value = Math.round(sound.sfx * 100);
    muteAll.checked = sound.muted;
    autoAimBox.checked = autoAimOn;
    document.getElementById('musicVal').textContent = musicVol.value + '%';
    document.getElementById('sfxVal').textContent = sfxVol.value + '%';
  }
  var settingsFromPause = false;
  function openSettings(fromPause) {
    sound.unlock();
    settingsFromPause = !!fromPause;
    if (fromPause) pauseOv.classList.add('hidden');
    showSettings();
    settingsOv.classList.remove('hidden');
  }
  function settingsOpen() { return !settingsOv.classList.contains('hidden'); }
  function closeSettings() {
    if (!settingsOpen()) return false;
    settingsOv.classList.add('hidden');
    if (settingsFromPause && paused) pauseOv.classList.remove('hidden');
    return true;
  }
  musicVol.addEventListener('input', function () { music.setVolume(musicVol.value / 100); showSettings(); });
  sfxVol.addEventListener('input', function () { sound.setSfx(sfxVol.value / 100); showSettings(); });
  sfxVol.addEventListener('change', function () { sound.tone(660, 0.12, 'square', 0.2); }); // a beep at the new level
  muteAll.addEventListener('change', function () { sound.setMuted(muteAll.checked); showSettings(); });
  document.getElementById('settingsBtn').addEventListener('click', function (e) { e.currentTarget.blur(); openSettings(false); });
  document.getElementById('pauseSettingsBtn').addEventListener('click', function (e) { e.currentTarget.blur(); openSettings(true); });
  document.getElementById('settingsBack').addEventListener('click', function (e) { e.currentTarget.blur(); closeSettings(); });
  showSettings();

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
  var keyBarOn = store('crateclash.keybar') !== 'hidden';
  hud.setKeyBar(keyBarOn);

  function showEnd(result) {
    ended = true;
    document.getElementById('againText').textContent = watching ? 'Watch again' : 'Play again';
    if (world.raid) showRaidEnd();
    else if (watching) showWatchEnd();
    else endScreen(result === 'win' ? 'Victory!' : 'Defeat',
      world.sides ? (result === 'win' ? 'Both enemy bases are rubble. You and your ally win together.' : 'Both your side\'s bases fell. Stack faster next time!')
        : result === 'win' ? (world.teams.length > 2 ? 'Every enemy base is rubble.' : 'The enemy base is rubble.') + ' Your crew stacked its way to the top.'
          : 'Your base fell. Stack faster next time!',
      world.difficulty.name + ' AI · ' + world.map.name + ' · ' + clock(world.time));
  }

  function clock(s) { var m = Math.floor(s / 60), x = Math.floor(s % 60); return m + ':' + (x < 10 ? '0' : '') + x; }

  /** The end screen: a title, a sentence, a table with a row for each team, and the match in short. */
  function endScreen(title, text, stats) {
    document.getElementById('endTitle').textContent = title;
    document.getElementById('endText').textContent = text;
    document.getElementById('endTable').innerHTML = CC.resultTable(world, watching);
    document.getElementById('endStats').textContent = stats;
    endOv.classList.remove('hidden');
  }

  /** End of a Boss Raid, played or watched: did the boss fall, who hurt it most, and how often allies hit each other. */
  function showRaidEnd() {
    var won = world.raidResult === 'win';
    var boss = world.boss;
    var text;
    if (won) text = 'The ' + CC.BOSS.name + ' is scrap.';
    else if (!boss) text = 'The bases fell before the ' + CC.BOSS.name + ' even arrived.';
    else text = 'Every base fell with the ' + CC.BOSS.name + ' at ' + Math.max(1, Math.round(100 * boss.hp / boss.maxHp)) + '% health.';
    var ff = world.ff.kills;
    text += ' ' + (ff === 0 ? 'No ally was knocked out by friendly fire.' : ff + ' ' + (ff === 1 ? 'unit was' : 'units were') + ' knocked out by allies.');
    endScreen(won ? 'Raid cleared!' : 'Raid failed', text, CC.DIFFICULTY[world.difficultyKey].name + ' boss · ' + world.map.name + ' · ' + clock(world.time));
  }

  /** End of a watched match: who was left standing. */
  function showWatchEnd() {
    var w = world.winner != null ? world.teams[world.winner] : null;
    var title = w ? w.name + ' wins!' : 'Draw', text = w ? 'Last base standing.' : 'The last bases fell together.';
    if (world.sides && w) {
      // 2 vs 2: name both teams of the winning side
      title = world.teams.filter(function (t) { return world.sides[t.id] === world.sides[w.id]; }).map(function (t) { return t.name; }).join(' and ') + ' win!';
      text = 'Both enemy bases fell.';
    }
    endScreen(title, text, world.difficulty.name + ' AI · ' + world.map.name + ' · ' + clock(world.time));
  }

  function frame(now) {
    var dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (input.mouse.inside) aim = renderer.screenToGround(input.mouse.nx, input.mouse.ny);
    if (watching) renderer.camTarget = spec.update(world, dt, started && !paused ? input.move() : null);
    else if ((world.raid || world.sides) && !world.playerUnit() && !world.teams[0].alive) {
      // your base fell and your squad is gone: follow the fight until the raid ends
      followT -= dt;
      if (followT <= 0 || !renderer.camTarget) { renderer.camTarget = CC.actionPoint(world); followT = 1.2; }
    } else renderer.camTarget = null;
    if (started && !paused && !ended) {
      var mv = input.move();
      if (!watching) world.setInput({
        moveX: mv.x, moveZ: mv.z,
        aimX: aim ? aim.x : 0, aimZ: aim ? aim.z : 0,
        fire: input.firing() && !!aim
      });
      acc += dt * (watching ? spec.speed() : 1);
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
    renderer.sync(world, dt, started && !watching ? aim : null);
    hud.update(world, dt);
    if (watching) hud.drawWatch(world, spec);
    // calm on the menus and when paused, a beat in battle, harder while the raid boss is up
    music.setMood(!started || paused || ended ? 'menu' : (world.raid && world.boss && world.boss.alive ? 'boss' : 'battle'));
    music.update();
    soundHint.classList.toggle('hidden', sound.ready());
    requestAnimationFrame(frame);
  }

  hud.setTitle(true);
  newGame();
  requestAnimationFrame(function (t) { last = t; frame(t); });
})(typeof globalThis !== 'undefined' ? globalThis : this);
