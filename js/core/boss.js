/*
 * Crate Clash: the Junk Titan, the boss of Boss Raid.
 *
 * It walks in at the middle of the map after a short build-up, picks a base to wreck (whoever hurt it
 * most lately, or simply the closest), and grinds it down with a lobbed mortar. Units that get close
 * are stomped after a short wind-up you can see coming. Below two thirds of its health it adds rocket
 * salvos and calls scrap drones; below one third it moves faster and keeps calling drones.
 * Its health grows with the number of allied teams.
 */
(function (root) {
  var CC = root.CC || (root.CC = {});

  var Boss = {};

  /**
   * Health grows a bit faster than the team count: every extra team adds its own guns and also
   * another base for the boss to wreck, so the fight runs longer and each team gets more shots in.
   */
  Boss.maxHp = function (teamCount) {
    var t = CC.BOSS.hpByTeams;
    var n = Math.max(1, Math.min(4, teamCount));
    return t[n];
  };

  /** Where the boss walks in: the middle of the map, nudged off anything solid. */
  Boss.entry = function (world) {
    var best = { x: 0, z: 0 };
    for (var r = 0; r < 12; r += 1.5) {
      for (var a = 0; a < 8; a++) {
        var x = Math.cos(a * Math.PI / 4) * r, z = Math.sin(a * Math.PI / 4) * r;
        if (!Boss.grids(world)[0].isBlocked(x, z)) return { x: x, z: z };
      }
    }
    return best;
  };

  /** Health and damage multipliers for the chosen difficulty. */
  Boss.level = function (world) {
    return CC.BOSS.levels[world.difficultyKey] || CC.BOSS.levels.normal;
  };

  Boss.spawn = function (world) {
    var at = Boss.entry(world);
    var u = world.spawnUnit(CC.BOSS_TEAM, 'boss', at.x, at.z);
    var hp = Math.round(Boss.maxHp(world.teams.length) * Boss.level(world).hp);
    u.hp = u.maxHp = hp;
    u.isBoss = true;
    world.boss = u;
    world.bossBrain = {
      phase: 1, arrivedAt: world.time, enraged: false,
      aggro: {}, targetTeam: null, retargetT: 0,
      stompT: 3, salvoT: CC.BOSS.salvoCd, droneT: CC.BOSS.droneEvery, windup: null,
      droneThinkT: 0
    };
    world.emit('bossArrive', { x: u.x, z: u.z, hp: hp });
    return u;
  };

  /** How many drones the boss calls at once. */
  Boss.droneWave = function (world) {
    return CC.BOSS.drones + CC.BOSS.dronesPerTeam * world.teams.length;
  };

  Boss.drones = function (world) {
    return world.units.filter(function (u) { return u.alive && u.type === 'drone'; });
  };

  Boss.summonDrones = function (world, boss) {
    var room = CC.BOSS.droneCap - Boss.drones(world).length;
    var n = Math.min(room, Boss.droneWave(world));
    for (var i = 0; i < n; i++) {
      var a = world.rng.next() * Math.PI * 2;
      var r = boss.radius + 1.2;
      var dr = world.spawnUnit(CC.BOSS_TEAM, 'drone', boss.x + Math.cos(a) * r, boss.z + Math.sin(a) * r);
      dr.dmgMult = Boss.level(world).dmg;
    }
    if (n > 0) world.emit('bossDrones', { count: n, x: boss.x, z: boss.z });
    return n;
  };

  /** Speeds and rates for the current phase. */
  Boss.tempo = function (b) {
    var speed = b.phase >= 3 ? 1.2 : 1, rate = b.phase >= 3 ? 0.75 : 1;
    if (b.enraged) { speed *= 1.3; rate *= 0.6; }
    return { speed: speed, rate: rate };
  };

  /** Called when the boss takes damage, so it turns on whoever hurts it most. */
  Boss.noteHurt = function (world, byTeam, amount) {
    var b = world.bossBrain;
    if (!b || byTeam == null || byTeam === CC.BOSS_TEAM) return;
    b.aggro[byTeam] = (b.aggro[byTeam] || 0) + amount;
  };

  Boss.pickTarget = function (world, boss) {
    var b = world.bossBrain;
    var best = null, bestS = -Infinity;
    for (var i = 0; i < world.teams.length; i++) {
      var t = world.teams[i];
      if (!t.alive) continue;
      var s = (b.aggro[t.id] || 0) * 0.6 - CC.dist(boss.x, boss.z, t.hq.x, t.hq.z) * 6;
      if (t.id === b.targetTeam) s += 40; // stick with a target for a while
      if (s > bestS) { bestS = s; best = t.id; }
    }
    if (best !== b.targetTeam && best != null) world.emit('bossTarget', { team: best });
    b.targetTeam = best;
  };

  /** Best spot for a shell: the hostile unit with the most other hostiles around it, in range. */
  Boss.mortarSpot = function (world, boss, range) {
    // every other shell goes at the base it came for, when that base is in reach
    var b = world.bossBrain;
    var goal = b.targetTeam != null ? world.teams[b.targetTeam] : null;
    b.shots = (b.shots || 0) + 1;
    if (goal && goal.alive && b.shots % 2 === 0 && CC.pointBoxDist(boss.x, boss.z, goal.hq) <= range) return { x: goal.hq.x, z: goal.hq.z };
    var hostiles = [];
    for (var i = 0; i < world.units.length; i++) {
      var e = world.units[i];
      if (e.alive && e.team !== CC.BOSS_TEAM && CC.dist(boss.x, boss.z, e.x, e.z) <= range) hostiles.push(e);
    }
    var best = null, bestN = 0;
    for (var j = 0; j < hostiles.length; j++) {
      var n = 0;
      for (var k = 0; k < hostiles.length; k++) {
        if (CC.dist(hostiles[j].x, hostiles[j].z, hostiles[k].x, hostiles[k].z) < 3.5) n += hostiles[k].static ? 0.6 : 1;
      }
      if (n > bestN) { bestN = n; best = hostiles[j]; }
    }
    if (best) return { x: best.x, z: best.z };
    var t = world.bossBrain.targetTeam != null ? world.teams[world.bossBrain.targetTeam] : null;
    if (t && t.alive && CC.pointBoxDist(boss.x, boss.z, t.hq) <= range) return { x: t.hq.x, z: t.hq.z };
    for (var q = 0; q < world.teams.length; q++) {
      var o = world.teams[q];
      if (o.alive && CC.pointBoxDist(boss.x, boss.z, o.hq) <= range) return { x: o.hq.x, z: o.hq.z };
    }
    return null;
  };

  /** Fire a weapon other than the boss's main gun without touching its main cooldown. */
  function fireWith(world, u, weapon, x, z) {
    var keepW = u.weapon, keepCd = u.cooldown;
    u.weapon = weapon;
    var p = world.fireAt(u, x, z);
    if (p) p.dmg *= Boss.level(world).dmg;
    u.weapon = keepW;
    u.cooldown = keepCd;
  }

  Boss.stomp = function (world, boss) {
    var r = CC.BOSS.stompRange;
    var hit = 0;
    for (var i = 0; i < world.units.length; i++) {
      var e = world.units[i];
      if (!e.alive || e.team === CC.BOSS_TEAM) continue;
      var d = CC.dist(boss.x, boss.z, e.x, e.z) - e.radius;
      if (d > r) continue;
      world.damageUnit(e, CC.BOSS.stompDmg * Boss.level(world).dmg * (1 - 0.5 * CC.clamp(d / r, 0, 1)), CC.BOSS_TEAM, null);
      hit++;
      if (e.alive && !e.static) {
        var dx = e.x - boss.x, dz = e.z - boss.z, len = Math.sqrt(dx * dx + dz * dz) || 1;
        e.x += dx / len * 2.5; e.z += dz / len * 2.5;
        world.resolveSolids(e);
      }
    }
    world.emit('bossStomp', { x: boss.x, z: boss.z, r: r, hit: hit });
    return hit;
  };

  Boss.updatePhase = function (world, boss) {
    var b = world.bossBrain;
    var ratio = boss.hp / boss.maxHp;
    var want = ratio <= CC.BOSS.phases[1] ? 3 : (ratio <= CC.BOSS.phases[0] ? 2 : 1);
    while (b.phase < want) {
      b.phase++;
      world.emit('bossPhase', { phase: b.phase });
      Boss.summonDrones(world, boss);
      b.droneT = CC.BOSS.droneEvery;
    }
    if (!b.enraged && world.time - b.arrivedAt >= CC.BOSS.enrageAt) {
      b.enraged = true;
      world.emit('bossEnrage', {});
    }
  };

  /** Simple drones: chase the closest hostile unit, or the base the boss is after. */
  Boss.thinkDrones = function (world) {
    var b = world.bossBrain;
    var drones = Boss.drones(world);
    for (var i = 0; i < drones.length; i++) {
      var d = drones[i];
      var best = null, bestD = 16;
      for (var j = 0; j < world.units.length; j++) {
        var e = world.units[j];
        if (!e.alive || e.team === CC.BOSS_TEAM) continue;
        var dd = CC.dist(d.x, d.z, e.x, e.z);
        if (dd < bestD) { bestD = dd; best = e; }
      }
      var range = CC.WEAPONS[d.weapon].range;
      if (best) world.setMove(d, best.x, best.z, range * 0.6);
      else {
        var t = b.targetTeam != null ? world.teams[b.targetTeam] : null;
        if (!t || !t.alive) t = world.teams.filter(function (x) { return x.alive; })[0];
        if (t) world.setMove(d, t.hq.x, t.hq.z, range * 0.7 + 1.5);
      }
    }
  };

  Boss.update = function (world, dt) {
    if (!world.boss) {
      if (world.time >= CC.BOSS.arriveAt && !world.result) Boss.spawn(world);
      return;
    }
    var boss = world.boss;
    var b = world.bossBrain;
    b.droneThinkT -= dt;
    if (b.droneThinkT <= 0) { b.droneThinkT = 0.4; Boss.thinkDrones(world); }
    if (!boss.alive) return;
    if (boss.flash > 0) boss.flash -= dt;
    for (var k in b.aggro) b.aggro[k] *= Math.pow(0.95, dt);
    Boss.updatePhase(world, boss);
    var tempo = Boss.tempo(b);

    b.retargetT -= dt;
    if (b.retargetT <= 0 || b.targetTeam == null || !world.teams[b.targetTeam].alive) {
      b.retargetT = 3;
      Boss.pickTarget(world, boss);
    }

    // stomp: wind up, then slam
    b.stompT -= dt;
    if (b.windup) {
      b.windup.t -= dt;
      if (b.windup.t <= 0) { b.windup = null; Boss.stomp(world, boss); b.stompT = CC.BOSS.stompCd * tempo.rate; }
    } else if (b.stompT <= 0) {
      var near = 0;
      for (var i = 0; i < world.units.length; i++) {
        var e = world.units[i];
        if (e.alive && e.team !== CC.BOSS_TEAM && CC.dist(boss.x, boss.z, e.x, e.z) - e.radius < CC.BOSS.stompRange - 0.5) near++;
      }
      if (near > 0) {
        b.windup = { t: CC.BOSS.stompWindup };
        world.emit('bossWindup', { x: boss.x, z: boss.z, r: CC.BOSS.stompRange, t: CC.BOSS.stompWindup });
      }
    }

    // mortar
    if (boss.cooldown > 0) boss.cooldown -= dt;
    if (boss.cooldown <= 0 && !b.windup) {
      // rain and fog shorten the boss's sight like everyone else's
      var spot = Boss.mortarSpot(world, boss, Math.min(CC.WEAPONS.bossCannon.range, world.sight() + 2));
      if (spot) { var shell = world.fireAt(boss, spot.x, spot.z); if (shell) shell.dmg *= Boss.level(world).dmg; boss.cooldown = CC.WEAPONS.bossCannon.cd * tempo.rate; }
      else boss.cooldown = 0.5;
    }

    // rocket salvo from phase 2
    if (b.phase >= 2) {
      b.salvoT -= dt;
      if (b.salvoT <= 0 && !b.windup) {
        b.salvoT = CC.BOSS.salvoCd * tempo.rate;
        var range = Math.min(CC.WEAPONS.bossRocket.range, world.sight() + 2);
        var marks = world.units.filter(function (e) {
          return e.alive && e.team !== CC.BOSS_TEAM && CC.dist(boss.x, boss.z, e.x, e.z) <= range;
        });
        if (marks.length) {
          for (var s = 0; s < CC.BOSS.salvoRockets; s++) {
            var m = marks[Math.floor(world.rng.next() * marks.length)];
            fireWith(world, boss, 'bossRocket', m.x + world.rng.range(-1, 1), m.z + world.rng.range(-1, 1));
          }
          world.emit('bossSalvo', { x: boss.x, z: boss.z });
        }
      }
    }

    // drones keep coming from phase 2, faster in phase 3
    if (b.phase >= 2) {
      b.droneT -= dt;
      if (b.droneT <= 0) { b.droneT = CC.BOSS.droneEvery * tempo.rate * (b.phase >= 3 ? 1 : 1.6); Boss.summonDrones(world, boss); }
    }
  };

  /**
   * The boss is too big for the paths units use, so it plans on its own grids, kept clear of walls,
   * rocks, trees and bases by its own size. It is tall enough to wade water, slowly.
   * The tighter grids are fallbacks for a pass it can only just squeeze through.
   */
  Boss.WADE = 0.6;
  Boss.grids = function (world) {
    if (!world.bossGrids) {
      var solids = world.solids.filter(function (b) { return b.kind !== 'water'; });
      var r = CC.UNIT_TYPES.boss.radius;
      world.bossSolids = solids;
      world.bossGrids = [r, r * 0.75, r * 0.5].map(function (inf) { return new CC.Grid(CC.WORLD.size, 1, solids, inf); });
    }
    return world.bossGrids;
  };

  Boss.findPath = function (world, u, gx, gz) {
    var gs = Boss.grids(world);
    for (var i = 0; i < gs.length; i++) {
      var p = gs[i].findPath(u.x, u.z, gx, gz);
      if (p && p.length) return p;
    }
    return null;
  };

  /** Push the boss out of anything solid it may have clipped (water does not stop it). */
  Boss.resolve = function (world, u) {
    var solids = world.bossSolids || (Boss.grids(world), world.bossSolids);
    for (var i = 0; i < solids.length; i++) {
      var b = solids[i];
      var cx = CC.clamp(u.x, b.x - b.w / 2, b.x + b.w / 2);
      var cz = CC.clamp(u.z, b.z - b.d / 2, b.z + b.d / 2);
      var dx = u.x - cx, dz = u.z - cz;
      var d2 = dx * dx + dz * dz;
      if (d2 >= u.radius * u.radius) continue;
      if (d2 > 1e-8) {
        var d = Math.sqrt(d2);
        u.x = cx + dx / d * u.radius;
        u.z = cz + dz / d * u.radius;
      } else {
        var ex = b.w / 2 - Math.abs(u.x - b.x), ez = b.d / 2 - Math.abs(u.z - b.z);
        if (ex < ez) u.x = b.x + Math.sign(u.x - b.x || 1) * (b.w / 2 + u.radius);
        else u.z = b.z + Math.sign(u.z - b.z || 1) * (b.d / 2 + u.radius);
      }
    }
    var lim = CC.WORLD.half - u.radius - 0.5;
    u.x = CC.clamp(u.x, -lim, lim); u.z = CC.clamp(u.z, -lim, lim);
  };

  Boss.inWater = function (world, x, z) {
    for (var i = 0; i < world.obstacles.length; i++) {
      var b = world.obstacles[i];
      if (b.kind === 'water' && Math.abs(x - b.x) <= b.w / 2 && Math.abs(z - b.z) <= b.d / 2) return true;
    }
    return false;
  };

  /**
   * The boss walks around walls to its target base along a planned path, and stops while winding up a stomp.
   * It plans again when its target changes, every few seconds, and when it stops making headway.
   */
  Boss.move = function (world, u, dt) {
    var b = world.bossBrain;
    var tx = 0, tz = 0;
    var t = b && b.targetTeam != null ? world.teams[b.targetTeam] : null;
    if (t && t.alive && !b.windup) {
      var d = CC.dist(u.x, u.z, t.hq.x, t.hq.z);
      if (d > 9) {
        b.pathT = (b.pathT || 0) - dt;
        b.stuckT = (b.stuckT || 0) + dt;
        if (b.stuckT > 2) {
          // less than a couple of steps in two seconds: plan again
          if (b.lastPos && CC.dist(u.x, u.z, b.lastPos.x, b.lastPos.z) < 1) b.pathT = 0;
          b.lastPos = { x: u.x, z: u.z };
          b.stuckT = 0;
        }
        if (!b.path || b.pathFor !== t.id || b.pathT <= 0) {
          b.path = Boss.findPath(world, u, t.hq.x, t.hq.z) || [{ x: t.hq.x, z: t.hq.z }];
          b.pathFor = t.id;
          b.pathT = 3;
        }
        while (b.path.length > 1 && CC.dist(u.x, u.z, b.path[0].x, b.path[0].z) < 1.2) b.path.shift();
        var wp = b.path[0];
        var wd = CC.dist(u.x, u.z, wp.x, wp.z);
        if (wd > 0.05) {
          var spd = u.speed * Boss.tempo(b).speed * (Boss.inWater(world, u.x, u.z) ? Boss.WADE : 1) * world.weatherSpeed();
          tx = (wp.x - u.x) / wd * spd; tz = (wp.z - u.z) / wd * spd;
          u.facing += CC.angleDiff(u.facing, Math.atan2(tx, tz)) * Math.min(1, dt * 3);
        }
      } else u.facing += CC.angleDiff(u.facing, Math.atan2(t.hq.x - u.x, t.hq.z - u.z)) * Math.min(1, dt * 3);
    }
    var k = Math.min(1, dt * 4);
    u.vx += (tx - u.vx) * k;
    u.vz += (tz - u.vz) * k;
    u.x += u.vx * dt; u.z += u.vz * dt;
    Boss.resolve(world, u);
    if (Math.abs(u.vx) + Math.abs(u.vz) > 0.2) u.walk += dt * Math.sqrt(u.vx * u.vx + u.vz * u.vz) * 0.8;
  };

  CC.Boss = Boss;
})(typeof globalThis !== 'undefined' ? globalThis : this);
