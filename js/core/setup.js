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
      aiTeams: 2,
      difficulty: 'normal',
      teams: [
        { name: '', color: 'blue' },
        { name: '', color: 'red' },
        { name: '', color: 'gold' }
      ]
    };
  };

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
      aiTeams: s.aiTeams === 1 ? 1 : 2,
      difficulty: CC.DIFFICULTY && CC.DIFFICULTY[s.difficulty] ? s.difficulty : 'normal',
      teams: []
    };
    var used = {};
    for (var i = 0; i < 3; i++) {
      var t = (s.teams && s.teams[i]) || {};
      var key = colorByKey(t.color) ? t.color : d.teams[i].color;
      if (used[key]) {
        for (var k = 0; k < CC.TEAM_COLORS.length; k++) {
          if (!used[CC.TEAM_COLORS[k].key]) { key = CC.TEAM_COLORS[k].key; break; }
        }
      }
      used[key] = true;
      out.teams.push({ name: CC.cleanName(t.name), color: key });
    }
    return out;
  };

  /**
   * Team definitions for World from a setup. Base spots stay fixed (player south, AI north-west and north-east);
   * with one AI team it takes the north-west base and plays a balanced style.
   */
  CC.makeTeams = function (setup) {
    var s = CC.normalizeSetup(setup);
    var count = 1 + s.aiTeams;
    var out = [];
    for (var i = 0; i < count; i++) {
      var slot = CC.TEAMS[i];
      var c = colorByKey(s.teams[i].color);
      out.push({
        id: i,
        name: s.teams[i].name || c.name,
        color: c.hex,
        css: css(c.hex),
        isPlayer: i === 0,
        base: { x: slot.base.x, z: slot.base.z },
        style: count === 2 && i === 1 ? 'balanced' : slot.style
      });
    }
    return out;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
