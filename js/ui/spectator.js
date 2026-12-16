/* Crate Clash - the camera and game speed when you watch the AI teams fight (no DOM, so tests can run it). */
(function (root) {
  'use strict';
  var CC = root.CC || (root.CC = {});

  CC.WATCH_SPEEDS = [1, 2, 4, 8];

  /**
   * Where the fighting is: the unit with the most enemies close by, and the middle of everyone near it.
   * Falls back to the middle of the biggest attack on the move, then to the centre of the arena.
   */
  CC.actionPoint = function (world) {
    var R = 10, best = null, bestScore = 0;
    var units = world.units.filter(function (u) { return u.hp > 0; });
    units.forEach(function (u) {
      var score = 0;
      for (var i = 0; i < units.length; i++) {
        var o = units[i];
        if (world.hostile(o.team, u.team) && CC.dist(u.x, u.z, o.x, o.z) < R + (o.type === 'boss' ? 6 : 0)) score += o.type === 'boss' ? 4 : (o.type === 'tank' ? 2 : 1);
      }
      world.teams.forEach(function (t) { if (world.hostile(t.id, u.team) && t.alive && CC.dist(u.x, u.z, t.hq.x, t.hq.z) < R) score += 2; });
      if (score > bestScore) { bestScore = score; best = u; }
    });
    if (best) {
      var sx = 0, sz = 0, n = 0;
      units.forEach(function (o) { if (CC.dist(best.x, best.z, o.x, o.z) < R) { sx += o.x; sz += o.z; n++; } });
      return { x: sx / n, z: sz / n, fight: true };
    }
    var crowd = null;
    world.teams.forEach(function (t) {
      var away = world.teamUnits(t.id, true).filter(function (u) { return !u.static && CC.dist(u.x, u.z, t.hq.x, t.hq.z) > 14; });
      if (away.length && (!crowd || away.length > crowd.length)) crowd = away;
    });
    if (crowd) {
      var cx = 0, cz = 0;
      crowd.forEach(function (u) { cx += u.x; cz += u.z; });
      return { x: cx / crowd.length, z: cz / crowd.length, fight: false };
    }
    return { x: 0, z: 0, fight: false };
  };

  /** The middle of a team's moving units, or its base when it has none out. */
  CC.teamPoint = function (world, id) {
    var t = world.teams[id];
    var us = world.teamUnits(id, true).filter(function (u) { return !u.static; });
    if (!us.length) return { x: t.hq.x, z: t.hq.z };
    var sx = 0, sz = 0;
    us.forEach(function (u) { sx += u.x; sz += u.z; });
    return { x: sx / us.length, z: sz / us.length };
  };

  /** Camera modes: 'action' follows the biggest fight, 'team' follows one team, 'free' moves with WASD or the arrows. */
  function Spectator() { this.reset(); }

  Spectator.prototype.reset = function () {
    this.mode = 'action';
    this.team = 0;
    this.x = 0; this.z = 0;
    this.goal = { x: 0, z: 0 };
    this.lookT = 0;
    this.speedIdx = 0;
    this.held = false;
  };

  /** Steps the world takes per real second, as a multiple of normal (0 while held). */
  Spectator.prototype.speed = function () { return this.held ? 0 : CC.WATCH_SPEEDS[this.speedIdx]; };
  Spectator.prototype.setSpeed = function (i) { this.speedIdx = CC.clamp(i, 0, CC.WATCH_SPEEDS.length - 1); this.held = false; };
  Spectator.prototype.toggleHold = function () { this.held = !this.held; };

  /** Follow the next team still in the match. */
  Spectator.prototype.nextTeam = function (world) {
    var n = world.teams.length;
    var start = this.mode === 'team' ? this.team + 1 : this.team;
    for (var k = 0; k < n; k++) {
      var id = (start + k) % n;
      if (world.teams[id].alive) { this.team = id; break; }
    }
    this.mode = 'team';
    this.lookT = 0;
  };
  Spectator.prototype.followAction = function () { this.mode = 'action'; this.lookT = 0; };

  /** Moves the camera one frame; move is {x, z} from the keys. Returns the ground point to look at. */
  Spectator.prototype.update = function (world, dt, move) {
    if (move && (move.x || move.z)) {
      this.mode = 'free';
      var len = Math.sqrt(move.x * move.x + move.z * move.z);
      this.x += move.x / len * 30 * dt;
      this.z += move.z / len * 30 * dt;
    } else if (this.mode === 'team') {
      if (!world.teams[this.team].alive) this.nextTeam(world);
      this.goal = CC.teamPoint(world, this.team);
    } else if (this.mode === 'action') {
      this.lookT -= dt;
      if (this.lookT <= 0) { this.goal = CC.actionPoint(world); this.lookT = 1.2; }
    }
    if (this.mode !== 'free') {
      var k = Math.min(1, dt * 2.5);
      this.x += (this.goal.x - this.x) * k;
      this.z += (this.goal.z - this.z) * k;
    }
    var lim = CC.WORLD.half - 4;
    this.x = CC.clamp(this.x, -lim, lim);
    this.z = CC.clamp(this.z, -lim, lim);
    return { x: this.x, z: this.z };
  };

  /** A few words on what the camera is doing. */
  Spectator.prototype.label = function (world) {
    if (this.mode === 'free') return 'Free camera';
    if (this.mode === 'team') return 'Following ' + world.teams[this.team].name;
    return 'Following the action';
  };

  CC.Spectator = Spectator;
})(typeof globalThis !== 'undefined' ? globalThis : this);
