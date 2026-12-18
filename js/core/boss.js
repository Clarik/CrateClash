/*
 * Crate Clash: the Junk Titan, the boss of Boss Raid.
 *
 * It walks in at the middle of the map after a short build-up and hunts: it goes after whoever hurts it
 * most, or whoever is closest, unit or base, and a red marker shows who. Every few seconds, at random,
 * it does something new: charges across the field, leaps to a new spot, or rains scrap shells around
 * its target. Every one of these shows about a second of warning on the ground first (a red lane or
 * red circles), so you can get out of the way. Units that get close are stomped after a wind-up.
 * It keeps lobbing mortar shells between moves. Below two thirds of its health it adds rocket salvos
 * and scrap drones; below one third it is faster and moves more often. Its health grows with the
 * number of allied teams.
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
      droneThinkT: 0,
      unitAggro: {}, targetUnit: null, lastHurtT: world.time, act: null, moveT: 2 + world.rng.next() * 3, lastMoves: [], dangers: [], shells: []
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

  /** Called when the boss takes damage, so it turns on whoever hurts it most. src: the unit (or its id). */
  Boss.noteHurt = function (world, byTeam, amount, src) {
    var b = world.bossBrain;
    if (!b || byTeam == null || byTeam === CC.BOSS_TEAM) return;
    b.aggro[byTeam] = (b.aggro[byTeam] || 0) + amount;
    b.lastHurtT = world.time;
    var id = src && typeof src === 'object' ? src.id : src;
    if (id != null) b.unitAggro[id] = (b.unitAggro[id] || 0) + amount;
  };

  /** Where the boss's current target stands (a unit, or the base of its team), or null. */
  Boss.targetSpot = function (world) {
    var b = world.bossBrain;
    if (!b) return null;
    if (b.targetUnit != null) {
      var u = world.unitById(b.targetUnit);
      if (u && u.alive) return { x: u.x, z: u.z, unit: u };
    }
    var t = b.targetTeam != null ? world.teams[b.targetTeam] : null;
    if (t && t.alive) return { x: t.hq.x, z: t.hq.z, hq: t.hq };
    return null;
  };

  /**
   * Pick who to hunt: any unit or base, scored on how much it hurt the boss lately and how close it is,
   * with a dash of chance so it is never quite predictable. You count a little extra.
   */
  Boss.pickTarget = function (world, boss) {
    var b = world.bossBrain;
    var best = null, bestS = -Infinity;
    var player = world.playerUnit ? world.playerUnit() : null;
    // nobody has hurt it for a while: it loses interest in the troops and goes for a base
    var bored = Boss.bored(world);
    for (var i = 0; i < (bored ? 0 : world.units.length); i++) {
      var u = world.units[i];
      if (!u.alive || u.team === CC.BOSS_TEAM || !world.teams[u.team] || u.static) continue;
      var d = CC.dist(boss.x, boss.z, u.x, u.z);
      if (d > 45) continue;
      var sc = (b.unitAggro[u.id] || 0) * 0.5 - d * 3 + world.rng.next() * 25 + (u === player ? 15 : 0) + (u.type === 'tank' ? 10 : 0);
      if (u.id === b.targetUnit) sc += 30; // stick with a target for a while
      if (sc > bestS) { bestS = sc; best = { unit: u.id, team: u.team }; }
    }
    for (var j = 0; j < world.teams.length; j++) {
      var t = world.teams[j];
      if (!t.alive || t.hq.hp <= 0) continue;
      var s2 = (b.aggro[t.id] || 0) * 0.1 - CC.dist(boss.x, boss.z, t.hq.x, t.hq.z) * 3 + world.rng.next() * 25 - 10;
      if (b.targetUnit == null && t.id === b.targetTeam) s2 += 30;
      if (bored) s2 += (b.aggro[t.id] || 0) * 0.2; // the team that hurt it most before is the one it remembers
      if (s2 > bestS) { bestS = s2; best = { unit: null, team: t.id }; }
    }
    if (!best) return;
    if (best.unit !== b.targetUnit || best.team !== b.targetTeam) world.emit('bossTarget', { team: best.team, unit: best.unit });
    b.targetTeam = best.team;
    b.targetUnit = best.unit;
  };

  /** True when nobody has hurt the boss for CC.BOSS.boredAfter seconds. */
  Boss.bored = function (world) {
    var b = world.bossBrain;
    return !!b && world.time - (b.lastHurtT || 0) > CC.BOSS.boredAfter;
  };

  /** Best spot for a shell: the hostile unit with the most other hostiles around it, in range. */
  Boss.mortarSpot = function (world, boss, range) {
    // every other shell goes at the base it came for, when that base is in reach
    var b = world.bossBrain;
    var goal = b.targetTeam != null ? world.teams[b.targetTeam] : null;
    b.shots = (b.shots || 0) + 1;
    // every other shell goes at what it hunts: the unit, or the base when it is after a base
    var tu = b.targetUnit != null ? world.unitById(b.targetUnit) : null;
    if (b.shots % 2 === 0) {
      if (tu && tu.alive && CC.dist(boss.x, boss.z, tu.x, tu.z) <= range) return { x: tu.x, z: tu.z };
      if (!tu && goal && goal.alive && CC.pointBoxDist(boss.x, boss.z, goal.hq) <= range) return { x: goal.hq.x, z: goal.hq.z };
    }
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

  // ------------------------------------------------------------ moves

  /** The closest spot to (x, z) where the boss fits, or null. */
  Boss.freeSpot = function (world, x, z) {
    var g = Boss.grids(world)[0];
    var lim = CC.WORLD.half - CC.UNIT_TYPES.boss.radius - 1;
    for (var r = 0; r < 10; r += 1) {
      for (var a = 0; a < 12; a++) {
        var px = CC.clamp(x + Math.cos(a * Math.PI / 6) * r, -lim, lim), pz = CC.clamp(z + Math.sin(a * Math.PI / 6) * r, -lim, lim);
        if (!g.isBlocked(px, pz)) return { x: px, z: pz };
        if (r === 0) break;
      }
    }
    return null;
  };

  /** Hurt every hostile unit and base within r of (x, z), less toward the edge, and shove units away. */
  Boss.blast = function (world, x, z, r, dmg, push, kind) {
    var lv = Boss.level(world).dmg, hit = 0;
    for (var i = 0; i < world.units.length; i++) {
      var e = world.units[i];
      if (!e.alive || e.team === CC.BOSS_TEAM) continue;
      var d = CC.dist(x, z, e.x, e.z) - e.radius;
      if (d > r) continue;
      world.damageUnit(e, dmg * lv * (1 - 0.5 * CC.clamp(d / r, 0, 1)), CC.BOSS_TEAM, null);
      hit++;
      if (push && e.alive && !e.static) {
        var dx = e.x - x, dz = e.z - z, len = Math.sqrt(dx * dx + dz * dz) || 1;
        e.x += dx / len * push; e.z += dz / len * push;
        world.resolveSolids(e);
      }
    }
    for (var j = 0; j < world.teams.length; j++) {
      var t = world.teams[j];
      if (t.alive && t.hq.hp > 0 && CC.pointBoxDist(x, z, t.hq) <= r) world.damageHq(t, dmg * lv * 0.5, CC.BOSS_TEAM, null);
    }
    world.emit('bossBlast', { x: x, z: z, r: r, hit: hit, kind: kind });
    return hit;
  };

  /**
   * Which move comes next. Random each time, weighted by phase, never the same one three times running,
   * and only moves that make sense right now (a charge needs a target in a straight line it can reach).
   */
  Boss.chooseMove = function (world, boss) {
    var b = world.bossBrain;
    var spot = Boss.targetSpot(world);
    if (!spot) return null;
    var d = CC.dist(boss.x, boss.z, spot.x, spot.z);
    var opts = [];
    if (d > 6 && d < 30) opts.push(['charge', b.phase >= 3 ? 4 : 3]);
    opts.push(['leap', d > 14 ? 3 : 1.5]);
    opts.push(['roam', 1]);
    if (b.phase >= 2 && d < 24) opts.push(['rain', 2.5]);
    if (Boss.smashBase(world, boss)) opts.push(['smash', b.targetUnit == null ? CC.BOSS.smashWeightBase : CC.BOSS.smashWeight]);
    var last = b.lastMoves;
    opts = opts.filter(function (o) { return !(last.length >= 2 && last[0] === o[0] && last[1] === o[0]); });
    var sum = opts.reduce(function (m, o) { return m + o[1]; }, 0);
    var r = world.rng.next() * sum;
    for (var i = 0; i < opts.length; i++) { r -= opts[i][1]; if (r <= 0) return opts[i][0]; }
    return opts.length ? opts[opts.length - 1][0] : null;
  };

  /** The base a smash would land on: the base it is after, otherwise the closest standing base in reach (or null). */
  Boss.smashBase = function (world, boss) {
    var b = world.bossBrain, best = null, bd = 45;
    if (b.targetUnit == null && b.targetTeam != null) {
      var tt = world.teams[b.targetTeam];
      if (tt && tt.alive && tt.hq.hp > 0) return tt;
    }
    for (var i = 0; i < world.teams.length; i++) {
      var t = world.teams[i];
      if (!t.alive || t.hq.hp <= 0) continue;
      var d = CC.dist(boss.x, boss.z, t.hq.x, t.hq.z);
      if (d < bd) { bd = d; best = t; }
    }
    return best;
  };

  /** Start a move: it shows its warning for CC.BOSS.tell seconds, then happens. */
  Boss.startMove = function (world, boss, kind) {
    var b = world.bossBrain;
    var spot = Boss.targetSpot(world);
    if (!spot || !kind) return false;
    var tell = CC.BOSS.tell;
    var act = { kind: kind, stage: 'tell', t: tell };
    if (kind === 'charge') {
      var dx = spot.x - boss.x, dz = spot.z - boss.z, len = Math.sqrt(dx * dx + dz * dz) || 1;
      act.dx = dx / len; act.dz = dz / len;
      act.len = Math.min(CC.BOSS.chargeLen, len + 5);
      act.w = boss.radius + 0.6;
      boss.facing = Math.atan2(act.dx, act.dz);
      b.dangers.push({ kind: 'lane', x: boss.x, z: boss.z, dx: act.dx, dz: act.dz, len: act.len, w: act.w, born: world.time, until: world.time + tell + act.len / CC.BOSS.chargeSpeed });
      world.emit('bossTell', { kind: 'charge', x: boss.x, z: boss.z, dx: act.dx, dz: act.dz, len: act.len, w: act.w, t: tell });
    } else if (kind === 'smash') {
      // leap onto a base: lands right against it, on the side it comes from
      var bt = Boss.smashBase(world, boss);
      if (!bt) return false;
      var hq = bt.hq, ang = Math.atan2(boss.x - hq.x, boss.z - hq.z);
      var reach = Math.max(hq.w || 3, hq.d || 3) / 2 + boss.radius + 0.4;
      var land = Boss.freeSpot(world, hq.x + Math.sin(ang) * reach, hq.z + Math.cos(ang) * reach);
      if (!land) return false;
      act.kind = 'leap'; act.smash = bt.id;
      act.from = { x: boss.x, z: boss.z }; act.to = land;
      act.flight = CC.BOSS.leapTime;
      b.dangers.push({ kind: 'circle', x: land.x, z: land.z, r: CC.BOSS.smashR, born: world.time, until: world.time + tell + act.flight });
      world.emit('bossTell', { kind: 'smash', x: land.x, z: land.z, r: CC.BOSS.smashR, t: tell + act.flight, team: bt.id, fromX: boss.x, fromZ: boss.z });
    } else if (kind === 'leap' || kind === 'roam') {
      var to;
      if (kind === 'leap') to = Boss.freeSpot(world, spot.x, spot.z);
      else {
        // somewhere new: a random open spot a fair way off, not on top of a base
        for (var tries = 0; tries < 12 && !to; tries++) {
          var a = world.rng.next() * Math.PI * 2, rr = 14 + world.rng.next() * 16;
          var c = Boss.freeSpot(world, boss.x + Math.cos(a) * rr, boss.z + Math.sin(a) * rr);
          if (c && world.teams.every(function (t) { return CC.pointBoxDist(c.x, c.z, t.hq) > 8; })) to = c;
        }
      }
      if (!to) return false;
      act.kind = 'leap'; act.roam = kind === 'roam';
      act.from = { x: boss.x, z: boss.z }; act.to = to;
      act.flight = CC.BOSS.leapTime;
      b.dangers.push({ kind: 'circle', x: to.x, z: to.z, r: CC.BOSS.leapR, born: world.time, until: world.time + tell + act.flight });
      world.emit('bossTell', { kind: 'leap', x: to.x, z: to.z, r: CC.BOSS.leapR, t: tell + act.flight, fromX: boss.x, fromZ: boss.z });
    } else if (kind === 'rain') {
      // shells drop one after another round the target, each marked a second before it lands
      act.drops = [];
      for (var k = 0; k < CC.BOSS.rainShells; k++) {
        var ra = world.rng.next() * Math.PI * 2, rd = k === 0 ? 0 : world.rng.next() * CC.BOSS.rainSpread;
        act.drops.push({ x: spot.x + Math.cos(ra) * rd, z: spot.z + Math.sin(ra) * rd, at: k * CC.BOSS.rainGap });
      }
      act.t = 0; act.stage = 'go'; act.clock = 0;
    }
    b.act = act;
    b.lastMoves.unshift(kind === 'roam' ? 'roam' : kind);
    b.lastMoves.length = Math.min(b.lastMoves.length, 3);
    world.emit('bossMove', { kind: kind, x: boss.x, z: boss.z });
    return true;
  };

  /** Run the current move; true while it lasts (the boss does nothing else meanwhile). */
  Boss.updateAct = function (world, boss, dt) {
    var b = world.bossBrain, act = b.act;
    if (!act) return false;
    if (act.kind === 'rain') {
      act.clock += dt;
      var tell = CC.BOSS.tell, left = false;
      for (var i = 0; i < act.drops.length; i++) {
        var dr = act.drops[i];
        if (!dr.marked && act.clock >= dr.at) {
          dr.marked = true;
          b.dangers.push({ kind: 'circle', x: dr.x, z: dr.z, r: CC.BOSS.rainR, born: world.time, until: world.time + tell });
          world.emit('bossTell', { kind: 'rain', x: dr.x, z: dr.z, r: CC.BOSS.rainR, t: tell });
        }
        if (!dr.done && act.clock >= dr.at + tell) { dr.done = true; Boss.blast(world, dr.x, dr.z, CC.BOSS.rainR, CC.BOSS.rainDmg, 1, 'rain'); }
        if (!dr.done) left = true;
      }
      if (!left) b.act = null;
      return false; // the boss keeps walking while its shells fall
    }
    if (act.stage === 'tell') {
      act.t -= dt;
      if (act.t <= 0) { act.stage = 'go'; act.t = 0; act.hit = {}; act.moved = 0; }
      return true;
    }
    return true;
  };

  /** Moves that carry the boss: the charge and the leap. Called from Boss.move. */
  Boss.moveAct = function (world, u, dt) {
    var b = world.bossBrain, act = b.act;
    if (act.kind === 'charge') {
      var step = CC.BOSS.chargeSpeed * dt;
      var x0 = u.x, z0 = u.z;
      // it rams to a halt at the first wall, rock or mountain in its way (its own grid knows its size)
      var nx = u.x + act.dx * step, nz = u.z + act.dz * step;
      if (!Boss.grids(world)[0].isBlocked(nx, nz)) { u.x = nx; u.z = nz; }
      Boss.resolve(world, u);
      var got = CC.dist(x0, z0, u.x, u.z);
      act.moved += got;
      u.vx = act.dx * CC.BOSS.chargeSpeed; u.vz = act.dz * CC.BOSS.chargeSpeed;
      u.walk += dt * CC.BOSS.chargeSpeed * 0.8;
      // run over whoever is in the way, once each, and knock them aside
      var lv = Boss.level(world).dmg;
      for (var i = 0; i < world.units.length; i++) {
        var e = world.units[i];
        if (!e.alive || e.team === CC.BOSS_TEAM || act.hit[e.id]) continue;
        if (CC.dist(u.x, u.z, e.x, e.z) - e.radius > act.w) continue;
        act.hit[e.id] = true;
        world.damageUnit(e, CC.BOSS.chargeDmg * lv, CC.BOSS_TEAM, null);
        if (e.alive && !e.static) {
          var side = (e.x - u.x) * act.dz - (e.z - u.z) * act.dx >= 0 ? 1 : -1;
          e.x += act.dz * side * 3; e.z -= act.dx * side * 3;
          world.resolveSolids(e);
        }
      }
      var crashed = got < step * 0.3;
      for (var j = 0; j < world.teams.length; j++) {
        var t = world.teams[j];
        if (t.alive && t.hq.hp > 0 && CC.pointBoxDist(u.x, u.z, t.hq) < u.radius + 1) {
          world.damageHq(t, CC.BOSS.chargeDmg * lv, CC.BOSS_TEAM, null);
          crashed = true;
        }
      }
      if (crashed || act.moved >= act.len) {
        if (crashed) world.emit('bossCrash', { x: u.x, z: u.z });
        u.vx *= 0.2; u.vz *= 0.2;
        b.act = null; b.path = null;
      }
      return;
    }
    if (act.kind === 'leap') {
      act.t += dt;
      var k = Math.min(1, act.t / act.flight);
      u.x = act.from.x + (act.to.x - act.from.x) * k;
      u.z = act.from.z + (act.to.z - act.from.z) * k;
      u.jumpY = Math.sin(Math.PI * k) * 7;
      u.vx = u.vz = 0;
      if (k >= 1) {
        u.jumpY = 0;
        Boss.resolve(world, u);
        if (act.smash != null) {
          Boss.blast(world, u.x, u.z, CC.BOSS.smashR, CC.BOSS.smashDmg, 2.5, 'smash');
          var st = world.teams[act.smash];
          if (st && st.alive && st.hq.hp > 0) world.damageHq(st, CC.BOSS.smashBaseDmg * Boss.level(world).dmg, CC.BOSS_TEAM, null);
        } else Boss.blast(world, u.x, u.z, CC.BOSS.leapR, CC.BOSS.leapDmg, 2.5, 'leap');
        b.act = null; b.path = null;
      }
    }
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
    var fade = Math.pow(0.95, dt);
    for (var k in b.aggro) b.aggro[k] *= fade;
    for (var ku in b.unitAggro) { b.unitAggro[ku] *= fade; if (b.unitAggro[ku] < 1) delete b.unitAggro[ku]; }
    Boss.updatePhase(world, boss);
    var tempo = Boss.tempo(b);
    b.dangers = b.dangers.filter(function (z) { return z.until > world.time; });

    b.retargetT -= dt;
    if (!b.act && (b.retargetT <= 0 || !Boss.targetSpot(world) || (b.targetUnit != null && Boss.bored(world)))) {
      b.retargetT = 2 + world.rng.next() * 2;
      Boss.pickTarget(world, boss);
    }

    // a move under way (charge, leap) takes the boss's whole attention; shell rain does not
    var busy = Boss.updateAct(world, boss, dt);
    if (busy) return;
    if (!b.act && !b.windup) {
      b.moveT -= dt;
      if (b.moveT <= 0) {
        var gap = CC.BOSS.moveGap;
        b.moveT = (gap[0] + world.rng.next() * (gap[1] - gap[0])) * tempo.rate;
        if (Boss.startMove(world, boss, Boss.chooseMove(world, boss))) { if (b.act && b.act.kind !== 'rain') return; }
      }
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
    if (b && b.act && b.act.kind !== 'rain') {
      if (b.act.stage === 'go') Boss.moveAct(world, u, dt);
      else { u.vx *= 0.8; u.vz *= 0.8; }
      return;
    }
    var tx = 0, tz = 0;
    var spot = b && !b.windup ? Boss.targetSpot(world) : null;
    if (spot) {
      var near = spot.unit ? 4 : 9;
      var d = CC.dist(u.x, u.z, spot.x, spot.z);
      if (d > near) {
        b.pathT = (b.pathT || 0) - dt;
        b.stuckT = (b.stuckT || 0) + dt;
        if (b.stuckT > 2) {
          // less than a couple of steps in two seconds: plan again
          if (b.lastPos && CC.dist(u.x, u.z, b.lastPos.x, b.lastPos.z) < 1) b.pathT = 0;
          b.lastPos = { x: u.x, z: u.z };
          b.stuckT = 0;
        }
        // a unit moves, so plan again once it has walked off from where the path ends
        if (!b.path || b.pathT <= 0 || !b.pathGoal || CC.dist(b.pathGoal.x, b.pathGoal.z, spot.x, spot.z) > 3) {
          b.path = Boss.findPath(world, u, spot.x, spot.z) || [{ x: spot.x, z: spot.z }];
          b.pathGoal = { x: spot.x, z: spot.z };
          b.pathFor = b.targetTeam;
          b.pathT = spot.unit ? 1.5 : 3;
        }
        while (b.path.length > 1 && CC.dist(u.x, u.z, b.path[0].x, b.path[0].z) < 1.2) b.path.shift();
        var wp = b.path[0];
        var wd = CC.dist(u.x, u.z, wp.x, wp.z);
        if (wd > 0.05) {
          var spd = u.speed * Boss.tempo(b).speed * (Boss.inWater(world, u.x, u.z) ? Boss.WADE : 1) * world.weatherSpeed();
          tx = (wp.x - u.x) / wd * spd; tz = (wp.z - u.z) / wd * spd;
          u.facing += CC.angleDiff(u.facing, Math.atan2(tx, tz)) * Math.min(1, dt * 3);
        }
      } else u.facing += CC.angleDiff(u.facing, Math.atan2(spot.x - u.x, spot.z - u.z)) * Math.min(1, dt * 3);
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
