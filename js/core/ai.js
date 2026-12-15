/* Crate Clash - team brains for the AI teams and for your own squadmates. */
(function (root) {
  'use strict';
  var CC = root.CC || (root.CC = {});

  var THINK = 0.3;     // team decisions
  var UNIT_THINK = 0.25;

  var AI = {};

  AI.init = function (world) {
    world.teams.forEach(function (t) {
      t.brain = {
        thinkT: world.rng.next() * THINK,
        mode: 'build',
        targetSize: 2,
        attackAt: t.attackAt + world.rng.int(0, 1),
        attackTeam: null,
        threat: null,
        stealChance: t.id === 1 ? 0.5 : 0.25
      };
    });
  };

  /** Does this team's squad run on the AI brain? (AI teams always; you only in autoPlayer mode.) */
  function aiControlled(world, team) {
    return !team.isPlayer || world.autoPlayer;
  }

  function enemiesNear(world, team, x, z, r) {
    var best = null, bestD = r;
    for (var i = 0; i < world.units.length; i++) {
      var e = world.units[i];
      if (!e.alive || e.team === team) continue;
      var d = CC.dist(x, z, e.x, e.z);
      if (d <= bestD) { bestD = d; best = e; }
    }
    return best;
  }
  AI.enemiesNear = enemiesNear;

  /** Choose which enemy base to push toward: close and damaged bases first. */
  AI.chooseAttackTeam = function (world, team) {
    var best = null, bestScore = Infinity;
    for (var i = 0; i < world.teams.length; i++) {
      var t = world.teams[i];
      if (t.id === team.id || !t.alive) continue;
      var d = CC.dist(team.hq.x, team.hq.z, t.hq.x, t.hq.z);
      var size = world.teamUnits(t.id, true).length;
      var score = d * (0.5 + t.hq.hp / t.hq.maxHp) * (1 + size * 0.08) * world.rng.range(0.8, 1.2);
      if (t.isPlayer) score *= 0.9;
      if (score < bestScore) { bestScore = score; best = t; }
    }
    return best ? best.id : null;
  };

  AI.rallyPoint = function (team) {
    return { x: team.pad.x + team.dir.x * 7, z: team.pad.z + team.dir.z * 7 };
  };

  /** Next stack size the AI saves up for. */
  AI.chooseSize = function (world, team, mobile) {
    var rng = world.rng;
    if (mobile.length < 3) return 2;
    if (world.time < 60) return rng.pick([2, 3]);
    var options = [];
    if (mobile.length < CC.MOBILE_CAP) options.push([2, 2], [3, 3], [4, 3], [6, 2]);
    var freeSlot = team.turretSlots.some(function (s) { return !s.used || !s.used.alive; });
    if (freeSlot) options.push([5, 1.2]);
    var noRocket = mobile.some(function (u) { return u.canCarry && u.weapon !== 'rocket'; });
    if (noRocket) options.push([1, mobile.length >= CC.MOBILE_CAP ? 3 : 0.8]);
    if (!options.length) return 1;
    return rng.weighted(options);
  };

  AI.thinkTeam = function (world, team) {
    var b = team.brain;
    var mobile = world.teamUnits(team.id, true);
    if (!mobile.length) return;
    var pad = team.pad;
    var n = pad.crates.length;
    var ai = aiControlled(world, team);

    // threats near home
    var threat = enemiesNear(world, team.id, team.hq.x, team.hq.z, 15) || enemiesNear(world, team.id, pad.x, pad.z, 12);
    b.threat = threat;

    if (ai) {
      if (b.mode === 'build' && mobile.length >= b.attackAt && world.time >= CC.AI_ATTACK_AFTER) {
        b.mode = 'attack';
        b.wave = 'rally';
        b.rallyT = 0;
        b.attackTeam = AI.chooseAttackTeam(world, team);
        if (b.attackTeam != null) world.emit('attackStart', { team: team.id, target: b.attackTeam });
      } else if (b.mode === 'attack') {
        b.rallyT += THINK;
        if (b.wave === 'rally') {
          // wait for the wave to gather in front of the base, then go together
          var rp = AI.rallyPoint(team);
          var ready = mobile.filter(function (u) { return u.role === 'attack' && CC.dist(u.x, u.z, rp.x, rp.z) < 7; }).length;
          var attackers = mobile.filter(function (u) { return u.role === 'attack'; }).length;
          if (b.rallyT > 14 || (attackers > 0 && ready >= attackers * 0.7)) b.wave = 'go';
        }
        if (mobile.length <= 2) b.mode = 'build';
        else if (b.attackTeam == null || !world.teams[b.attackTeam].alive) b.attackTeam = AI.chooseAttackTeam(world, team);
        if (b.attackTeam == null) b.mode = 'build';
      }
      if (n === 0 && b.lastCount !== 0) b.targetSize = AI.chooseSize(world, team, mobile);
      // a full squad saves for rockets or turrets only
      if (mobile.length >= CC.MOBILE_CAP && CC.RECIPES[b.targetSize].kind === 'unit' && b.targetSize !== 5) b.targetSize = 1;
      b.lastCount = n;
    }

    var player = world.playerUnit();
    var carriers = mobile.filter(function (u) { return u.canCarry && !world.isPlayerControlled(u); });
    var others = mobile.filter(function (u) { return !world.isPlayerControlled(u); });
    var builder = null;

    if (ai && n >= b.targetSize && n > 0) {
      var bestD = Infinity;
      others.forEach(function (u) {
        var d = CC.dist(u.x, u.z, pad.x, pad.z);
        if (d < bestD) { bestD = d; builder = u; }
      });
      if (builder) builder.role = 'build';
    }

    if (!ai) {
      // your squadmates follow your order
      var order = team.squadOrder;
      if (b.attackTeam == null || !world.teams[b.attackTeam].alive) b.attackTeam = AI.chooseAttackTeam(world, team);
      others.forEach(function (u) {
        if (u.carrying) { u.role = 'gather'; return; }
        if (order === 'gather') u.role = u.canCarry ? 'gather' : 'defend';
        else if (order === 'follow') u.role = player ? 'follow' : 'defend';
        else if (order === 'attack') u.role = b.attackTeam != null ? 'attack' : 'defend';
        else u.role = 'defend';
      });
      return;
    }

    var wantGather;
    if (threat) wantGather = 1;
    else if (b.mode === 'attack') wantGather = Math.min(2, carriers.length);
    else wantGather = Math.max(1, Math.ceil(carriers.length * 0.6));

    // keep the current gatherers when we can, so units do not flip roles every tick
    var sorted = carriers.filter(function (u) { return u !== builder; }).sort(function (a, c) {
      function rank(u) {
        return (u.carrying ? 0 : 10) + (u.role === 'gather' ? 0 : 5) + (u.type === 'trooper' ? 0 : 2) +
          CC.dist(u.x, u.z, pad.x, pad.z) / 100;
      }
      return rank(a) - rank(c);
    });
    var gatherers = [];
    sorted.forEach(function (u) {
      if (u.carrying || gatherers.length < wantGather) gatherers.push(u);
    });

    others.forEach(function (u) {
      if (u === builder) return;
      if (gatherers.indexOf(u) >= 0) u.role = 'gather';
      else if (threat) u.role = 'defend';
      else u.role = b.mode === 'attack' ? 'attack' : 'defend';
    });
  };

  // ------------------------------------------------------------ unit behavior

  /**
   * Move toward an enemy until it is in range; true when engaging.
   * leash (optional {x,z,r}) ignores enemies farther than r from that point.
   */
  function engage(world, u, radius, leash) {
    var e = enemiesNear(world, u.team, u.x, u.z, radius);
    if (!e) return false;
    if (leash && CC.dist(leash.x, leash.z, e.x, e.z) > leash.r) return false;
    var w = CC.WEAPONS[u.weapon];
    var d = CC.dist(u.x, u.z, e.x, e.z);
    var inSight = w.arc || world.lineOfSight(u.x, u.z, e.x, e.z, null);
    if (d <= w.range * 0.8 && inSight) { u.moveTo = null; return true; }
    world.setMove(u, e.x, e.z, w.range * 0.7);
    return true;
  }

  function crateTaken(world, u, c) {
    for (var i = 0; i < world.units.length; i++) {
      var o = world.units[i];
      if (o !== u && o.alive && o.team === u.team && o.crateTarget === c) return true;
    }
    return false;
  }

  function validCrateTarget(world, u, c) {
    if (!c) return false;
    if (c.state === 'ground' || c.state === 'falling') return world.crates.indexOf(c) >= 0;
    if (c.state === 'pad' && c.padTeam !== u.team) {
      var pad = world.teams[c.padTeam].pad;
      return pad.crates[pad.crates.length - 1] === c;
    }
    return false;
  }

  function pickCrate(world, u, allowSteal) {
    var best = null, bestD = Infinity;
    var home = world.teams[u.team].pad;
    for (var i = 0; i < world.crates.length; i++) {
      var c = world.crates[i];
      if (c.state !== 'ground' && !(c.state === 'falling' && c.y < 9)) continue;
      if (crateTaken(world, u, c)) continue;
      // prefer crates near us and near home, and keep away from enemy bases
      var d = CC.dist(u.x, u.z, c.x, c.z) + CC.dist(c.x, c.z, home.x, home.z);
      var homeHq = world.teams[u.team].hq;
      var ownD = CC.dist(c.x, c.z, homeHq.x, homeHq.z);
      for (var e = 0; e < world.teams.length; e++) {
        var et = world.teams[e];
        if (et.id === u.team || !et.alive) continue;
        if (CC.dist(c.x, c.z, et.pad.x, et.pad.z) < 12) d += 25;
        else if (CC.dist(c.x, c.z, et.hq.x, et.hq.z) < ownD) d += 30;
      }
      if (enemiesNear(world, u.team, c.x, c.z, 6)) d += 20;
      if (d < bestD) { bestD = d; best = c; }
    }
    if (best) return best;
    if (!allowSteal) return null;
    for (var t = 0; t < world.teams.length; t++) {
      var team = world.teams[t];
      if (team.id === u.team || !team.alive || !team.pad.crates.length) continue;
      var top = team.pad.crates[team.pad.crates.length - 1];
      if (crateTaken(world, u, top)) continue;
      var dd = CC.dist(u.x, u.z, team.pad.x, team.pad.z);
      if (dd < bestD) { bestD = dd; best = top; }
    }
    return best;
  }

  function defendSlot(world, u) {
    var team = world.teams[u.team];
    var i = u.id % 7;
    var a = Math.atan2(team.dir.x, team.dir.z) + (i - 3) * 0.45;
    var r = 5 + (i % 2) * 1.5;
    var cx = (team.hq.x + team.pad.x) / 2, cz = (team.hq.z + team.pad.z) / 2;
    return { x: cx + Math.sin(a) * r, z: cz + Math.cos(a) * r };
  }

  AI.act = function (world, u) {
    if (u.role !== 'attack') u.siege = null;
    var team = world.teams[u.team];
    var b = team.brain;
    var pad = team.pad;
    var w = CC.WEAPONS[u.weapon];
    var d;
    switch (u.role) {
      case 'build': {
        d = CC.dist(u.x, u.z, pad.x, pad.z);
        if (d <= pad.r - 0.4) {
          if (u.carrying && pad.crates.length < CC.MAX_STACK) world.tryDrop(u);
          var r = world.tryBuild(u);
          if (r.ok || pad.crates.length === 0) u.role = null;
          u.moveTo = null;
        } else world.setMove(u, pad.x, pad.z, 0.8);
        return;
      }
      case 'gather': {
        if (u.carrying) {
          d = CC.dist(u.x, u.z, pad.x, pad.z);
          if (d <= pad.r - 0.4) {
            if (pad.crates.length < CC.MAX_STACK) { world.tryDrop(u); u.crateTarget = null; }
            u.moveTo = null;
          } else world.setMove(u, pad.x, pad.z, 0.8);
          return;
        }
        var playerSquad = team.isPlayer && !world.autoPlayer;
        if (pad.crates.length >= CC.MAX_STACK || (!playerSquad && pad.crates.length >= b.targetSize)) {
          // nothing to do until someone builds: guard the pad
          if (!engage(world, u, 11)) { var s0 = defendSlot(world, u); world.setMove(u, s0.x, s0.z, 1); }
          return;
        }
        if (!validCrateTarget(world, u, u.crateTarget)) {
          var steal = !playerSquad && world.time > CC.AI_ATTACK_AFTER && world.rng.next() < b.stealChance;
          u.crateTarget = pickCrate(world, u, steal);
        }
        var c = u.crateTarget;
        if (!c) {
          if (!engage(world, u, 11)) { var s1 = defendSlot(world, u); world.setMove(u, s1.x, s1.z, 1); }
          return;
        }
        var cx = c.x, cz = c.z;
        if (c.state === 'pad') { var ep = world.teams[c.padTeam].pad; cx = ep.x; cz = ep.z; }
        d = CC.dist(u.x, u.z, cx, cz);
        var reach = c.state === 'pad' ? CC.PAD_RADIUS - 0.4 : CC.PICKUP_RANGE - 0.2;
        if (d <= reach && c.state !== 'falling') {
          world.tryPickup(u);
          u.crateTarget = null;
          u.moveTo = null;
        } else world.setMove(u, cx, cz, c.state === 'falling' ? 1.2 : 0.3);
        return;
      }
      case 'attack': {
        var tt = b.attackTeam != null ? world.teams[b.attackTeam] : null;
        if (!tt || !tt.alive) { u.role = 'defend'; u.siege = null; return; }
        var hq = tt.hq;
        if (b.wave === 'rally' && aiControlled(world, team)) {
          if (engage(world, u, 8)) return;
          var rp = AI.rallyPoint(team);
          world.setMove(u, rp.x, rp.z, 2.5);
          return;
        }
        // close to the target base: hit the building; otherwise fight back and keep pushing
        u.siege = CC.pointBoxDist(u.x, u.z, hq) < 20 ? tt.id : null;
        if (engage(world, u, u.siege != null ? 5 : 8)) return;
        if (CC.pointBoxDist(u.x, u.z, hq) <= w.range * 0.8 &&
            (w.arc || world.lineOfSight(u.x, u.z, hq.x, hq.z, hq))) { u.moveTo = null; return; }
        world.setMove(u, hq.x, hq.z, 2 + w.range * 0.6);
        return;
      }
      case 'follow': {
        var leader = world.playerUnit();
        if (!leader) { u.role = 'defend'; return; }
        if (engage(world, u, 9)) return;
        var followers = world.teamUnits(u.team, true).filter(function (o) { return o.role === 'follow' && o !== leader; });
        var i = Math.max(0, followers.indexOf(u));
        var ang = leader.facing + Math.PI + (i - (followers.length - 1) / 2) * 0.6;
        var fx = leader.x + Math.sin(ang) * 2.6, fz = leader.z + Math.cos(ang) * 2.6;
        if (CC.dist(u.x, u.z, fx, fz) > 1.2) world.setMove(u, fx, fz, 0.6);
        return;
      }
      case 'defend':
      default: {
        var spot = defendSlot(world, u);
        var leash = { x: spot.x, z: spot.z, r: 16 };
        if (engage(world, u, 18, leash)) return;
        if (CC.dist(u.x, u.z, spot.x, spot.z) > 1.2) world.setMove(u, spot.x, spot.z, 0.8);
        return;
      }
    }
  };

  AI.update = function (world, dt) {
    for (var t = 0; t < world.teams.length; t++) {
      var team = world.teams[t];
      if (!team.alive || !team.brain) continue;
      team.brain.thinkT -= dt;
      if (team.brain.thinkT <= 0) {
        team.brain.thinkT = THINK;
        AI.thinkTeam(world, team);
      }
    }
    for (var i = 0; i < world.units.length; i++) {
      var u = world.units[i];
      if (!u.alive || u.static || world.isPlayerControlled(u)) continue;
      u.aiT -= dt;
      if (u.aiT > 0) continue;
      u.aiT = UNIT_THINK;
      AI.act(world, u);
    }
  };

  CC.AI = AI;
})(typeof globalThis !== 'undefined' ? globalThis : this);
