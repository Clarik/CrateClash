/* Crate Clash - match setup: team names, colours, how many AI teams. Turns a saved setup into team definitions. */
(function (root) {
  'use strict';
  var CC = root.CC || (root.CC = {});

  /** Team colours, picked to stay easy to tell apart on the sand and the minimap. */
  CC.TEAM_COLORS = [
    { key: 'blue', name: 'Blue', hex: 0x3b82f6 },
    { key: 'red', name: 'Red', hex: 0xe5484d },
    { key: 'gold', name: 'Gold', hex: 0xf5a524 },
    { key: 'green', name: 'Green', hex: 0x22c55e },
    { key: 'purple', name: 'Purple', hex: 0xa855f7 },
    { key: 'teal', name: 'Teal', hex: 0x14b8a6 },
    { key: 'pink', name: 'Pink', hex: 0xf472b6 },
    { key: 'white', name: 'White', hex: 0xe5e7eb }
  ];
  CC.NAME_MAX = 14;

  function colorByKey(key) {
    for (var i = 0; i < CC.TEAM_COLORS.length; i++) if (CC.TEAM_COLORS[i].key === key) return CC.TEAM_COLORS[i];
    return null;
  }
  CC.colorByKey = colorByKey;
  function css(hex) { return '#' + ('000000' + hex.toString(16)).slice(-6); }

  /** What a fresh game uses. */
  CC.defaultSetup = function () {
    return {
      mode: 'play',          // 'play' or 'watch' (spectator: every team is AI)
      game: 'versus',        // 'versus' (every team for itself), 'raid' (every team against the boss) or 'endless' (no winner)
      map: 'hills',          // a CC.MAPS key or 'random'
      aiTeams: 2,            // AI opponents, 1 to 3
      difficulty: 'normal',
      disasters: false,      // random rain, fog, lightning and earthquakes
      hud: 'simple',         // 'simple' (just what you need) or 'detailed' (every panel)
      pairs: false,          // 2 vs 2 (Versus only): teams 1 and 2 against teams 3 and 4
      teams: [
        { name: '', color: 'blue', strategy: 'random' },
        { name: '', color: 'red', strategy: 'random' },
        { name: '', color: 'gold', strategy: 'random' },
        { name: '', color: 'green', strategy: 'random' }
      ]
    };
  };
  CC.MAX_AI = 3;

  /** Keep only letters, digits, spaces and a little punctuation; trim to NAME_MAX. */
  CC.cleanName = function (s) {
    s = String(s == null ? '' : s).replace(/[^\p{L}\p{N} '._-]/gu, '').replace(/\s+/g, ' ').trim();
    return s.slice(0, CC.NAME_MAX);
  };

  /**
   * Make any setup (saved, half-filled or broken) safe to play: 1 or 2 AI teams, a known difficulty,
   * a colour for every team and no two teams in the same colour (a clash takes the next free colour).
   */
  CC.normalizeSetup = function (s) {
    var d = CC.defaultSetup();
    s = s && typeof s === 'object' ? s : {};
    var out = {
      mode: s.mode === 'watch' ? 'watch' : 'play',
      game: s.game === 'raid' || s.game === 'endless' ? s.game : 'versus',
      map: s.map === 'random' || (CC.MAPS && CC.MAPS[s.map]) ? s.map : 'hills',
      aiTeams: s.aiTeams === 1 || s.aiTeams === 2 || s.aiTeams === 3 ? s.aiTeams : 2,
      difficulty: CC.DIFFICULTY && CC.DIFFICULTY[s.difficulty] ? s.difficulty : 'normal',
      disasters: s.disasters === true,
      hud: s.hud === 'detailed' ? 'detailed' : 'simple',
      pairs: false,          // 2 vs 2: you and the first AI team against the other two (Versus only)
      teams: []
    };
    if (s.pairs === true && out.game === 'versus') { out.pairs = true; out.aiTeams = 3; }
    var used = {};
    for (var i = 0; i < 4; i++) {
      var t = (s.teams && s.teams[i]) || {};
      var key = colorByKey(t.color) ? t.color : d.teams[i].color;
      if (used[key]) {
        for (var k = 0; k < CC.TEAM_COLORS.length; k++) {
          if (!used[CC.TEAM_COLORS[k].key]) { key = CC.TEAM_COLORS[k].key; break; }
        }
      }
      used[key] = true;
      var strat = CC.AI_STYLES && CC.AI_STYLES[t.strategy] ? CC.AI_STYLES[t.strategy].key : 'random';
      out.teams.push({ name: CC.cleanName(t.name), color: key, strategy: strat });
    }
    return out;
  };

  /** The map a setup plays on; 'random' picks one with rand() (0..1). */
  CC.resolveMap = function (setup, rand) {
    var s = CC.normalizeSetup(setup);
    if (s.map !== 'random') return s.map;
    var r = rand ? rand() : Math.random();
    return CC.MAP_KEYS[Math.min(CC.MAP_KEYS.length - 1, Math.floor(r * CC.MAP_KEYS.length))];
  };

  /**
   * Team definitions for World from a setup: the first team plus 1 to 3 AI teams, on the map's base spots
   * for that many teams. In watch mode the first team is an AI team too.
   */
  CC.makeTeams = function (setup, mapKey, rand) {
    rand = rand || Math.random;
    var s = CC.normalizeSetup(setup);
    var count = 1 + s.aiTeams;
    var spots = CC.baseSpots(mapKey || (s.map !== 'random' ? s.map : 'hills'), count);
    var out = [];
    for (var i = 0; i < count; i++) {
      var c = colorByKey(s.teams[i].color);
      var playing = i === 0 && s.mode === 'play';
      var strat = s.teams[i].strategy;
      if (playing) strat = 'balanced'; // only matters when the game plays your squad for you
      else if (strat === 'random') strat = CC.STRATEGY_KEYS[Math.min(CC.STRATEGY_KEYS.length - 1, Math.floor(rand() * CC.STRATEGY_KEYS.length))];
      out.push({
        id: i,
        name: s.teams[i].name || c.name,
        color: c.hex,
        css: css(c.hex),
        isPlayer: playing,
        base: { x: spots[i][0], z: spots[i][1] },
        style: strat,
        // 2 vs 2: the first two teams (neighbouring bases on every map) against the last two
        side: s.pairs ? (i < 2 ? 0 : 1) : undefined
      });
    }
    return out;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
