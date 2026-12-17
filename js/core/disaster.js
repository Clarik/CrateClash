/*
 * Crate Clash - random disasters: rain, fog, lightning and earthquakes.
 * They are off unless the setup screen's Disasters toggle is on. Each one is announced a few seconds
 * ahead, lasts about half a minute and hits every team alike, your own unit and the crates included:
 *  - Rain: everyone moves slower, shots spread wider and nobody sees as far.
 *  - Fog: nobody, AI or base gun, can pick a target beyond a short distance.
 *  - Lightning: bolts strike spots marked by a yellow circle a moment before. They hurt every unit
 *    and base in the circle and smash any crate there, the top crate of a pad stack included.
 *  - Earthquake: the ground shakes every second. Units and bases take a little damage, loose crates
 *    slide, carried crates can be shaken loose, and the top crate of a pad stack can topple off.
 */
(function (root) {
  'use strict';
  var CC = root.CC || (root.CC = {});

  CC.DISASTER = {
    first: [50, 80],      // seconds into the match before the first one starts
    gap: [55, 85],        // quiet seconds between one ending and the next starting
    warn: 5,              // seconds of warning before one starts
    last: [20, 30],       // how long one lasts
    kinds: ['rain', 'fog', 'lightning', 'quake'],
    names: { rain: 'Rainstorm', fog: 'Thick fog', lightning: 'Lightning storm', quake: 'Earthquake' },
    rain: { speed: 0.82, spread: 1.6, sight: 13 },
    fog: { sight: 8 },
    lightning: { every: [1.3, 2.2], warn: 1.5, r: 2.6, dmg: 60, hqDmg: 40, atUnit: 0.6, atCrate: 0.15, bossShare: 0.02 },
    quake: { tick: 1, unitDmg: 1, structureDmg: 3, hqDmg: 3, slide: 0.35, drop: 0.05, topple: 0.1, bossShare: 0.002 }
  };

  // one line each for the screen: what it does to you, and what the log says when it ends
  CC.DISASTER_HINTS = {
    rain: 'everyone is slower, shots spread wider and nobody sees far',
    fog: 'nobody can aim at anything far away',
    lightning: 'get out of the yellow circles',
    quake: 'units and bases shake, crates slide and pad stacks can topple'
  };
  CC.DISASTER_ENDS = { rain: 'The rain stops.', fog: 'The fog lifts.', lightning: 'The storm passes.', quake: 'The ground settles.' };

  var Disaster = {};

  function between(world, pair) { return pair[0] + world.rng.next() * (pair[1] - pair[0]); }

  /** Sets up the disaster clock on a world; nothing happens unless on is true. */
  Disaster.init = function (world, on) {
    world.disaster = null;
    if (!on) return;
    var D = CC.DISASTER;
    world.disaster = {
      next: { kind: null, at: between(world, D.first) },
      warned: false,
      active: null,
      last: null,
      bolts: [],                  // lightning that has been marked and will strike: { x, z, r, t }
      boltT: 0,
      quakeT: 0,
      stats: { count: 0, unitKills: 0, hqKills: 0, unitDmg: 0, bossDmg: 0, hqDmg: 0, crates: 0, toppled: 0, kinds: {} }
    };
    world.disaster.next.kind = Disaster.pick(world);
  };

  /** A random kind, never the same as the one before. */
  Disaster.pick = function (world) {
    var d = world.disaster;
    var kinds = CC.DISASTER.kinds.filter(function (k) { return !d || k !== d.last; });
    return kinds[Math.min(kinds.length - 1, Math.floor(world.rng.next() * kinds.length))];
  };

  /** The disaster under way, or null. */
  Disaster.active = function (world) {
    return world.disaster && world.disaster.active ? world.disaster.active.kind : null;
  };

  /** Multiplier on every unit's walking speed. */
  Disaster.speed = function (world) {
    return Disaster.active(world) === 'rain' ? CC.DISASTER.rain.speed : 1;
  };

  /** Multiplier on every gun's spread (base guns too). */
  Disaster.spread = function (world) {
    return Disaster.active(world) === 'rain' ? CC.DISASTER.rain.spread : 1;
  };

  /** How far anyone can pick a target right now (Infinity in clear weather). */
  Disaster.sight = function (world) {
    var k = Disaster.active(world);
    if (k === 'fog') return CC.DISASTER.fog.sight;
    if (k === 'rain') return CC.DISASTER.rain.sight;
    return Infinity;
  };

  Disaster.update = function (world, dt) {
    var d = world.disaster;
    if (!d) return;
    var D = CC.DISASTER, t = world.time;
    if (d.active && t >= d.active.until) {
      world.emit('disasterEnd', { kind: d.active.kind });
      d.last = d.active.kind;
      d.active = null;
      d.next = { kind: null, at: t + between(world, D.gap) };
      d.next.kind = Disaster.pick(world);
      d.warned = false;
    }
    if (!d.active && d.next) {
      if (!d.warned && t >= d.next.at - D.warn) {
        d.warned = true;
        world.emit('disasterWarn', { kind: d.next.kind, at: d.next.at });
      }
      if (t >= d.next.at) {
        d.active = { kind: d.next.kind, start: t, until: t + between(world, D.last) };
        d.next = null;
        d.boltT = 0.8;
        d.quakeT = 0.2;
        d.stats.count++;
        d.stats.kinds[d.active.kind] = (d.stats.kinds[d.active.kind] || 0) + 1;
        world.emit('disasterStart', { kind: d.active.kind, until: d.active.until });
      }
    }
    if (d.active && d.active.kind === 'lightning') {
      d.boltT -= dt;
      if (d.boltT <= 0) {
        d.boltT = between(world, D.lightning.every);
        Disaster.markBolt(world);
      }
    }
    if (d.active && d.active.kind === 'quake') {
      d.quakeT -= dt;
      if (d.quakeT <= 0) {
        d.quakeT += D.quake.tick;
        Disaster.shake(world);
      }
    }
    // marked bolts strike even if the storm has just ended
    for (var i = d.bolts.length - 1; i >= 0; i--) {
      var b = d.bolts[i];
      b.t -= dt;
      if (b.t <= 0) { d.bolts.splice(i, 1); Disaster.strike(world, b.x, b.z, b.r); }
    }
  };

  /** Pick where the next bolt lands: often near a unit or a crate, otherwise anywhere on the field. */
  Disaster.markBolt = function (world) {
    var L = CC.DISASTER.lightning, x, z;
    var roll = world.rng.next();
    // the Boss Raid boss is a target like any unit, so a storm hurts both sides of a raid
    var units = world.units.filter(function (u) { return u.alive; });
    var crates = world.crates.filter(function (c) { return c.state !== 'falling'; });
    if (roll < L.atUnit && units.length) {
      var u = units[Math.floor(world.rng.next() * units.length) % units.length];
      x = u.x; z = u.z;
    } else if (roll < L.atUnit + L.atCrate && crates.length) {
      var c = crates[Math.floor(world.rng.next() * crates.length) % crates.length];
      x = c.x; z = c.z;
    } else {
      var h = CC.WORLD.half - 4;
      x = (world.rng.next() * 2 - 1) * h; z = (world.rng.next() * 2 - 1) * h;
    }
    // land a little off the mark, so standing still is not the only way to be hit
    var a = world.rng.next() * Math.PI * 2, off = world.rng.next() * 1.4;
    x = CC.clamp(x + Math.sin(a) * off, -CC.WORLD.half + 1, CC.WORLD.half - 1);
    z = CC.clamp(z + Math.cos(a) * off, -CC.WORLD.half + 1, CC.WORLD.half - 1);
    var bolt = { x: x, z: z, r: L.r, t: L.warn };
    world.disaster.bolts.push(bolt);
    world.emit('boltWarn', { x: x, z: z, r: L.r, t: L.warn });
    return bolt;
  };

  function removeCrate(world, c) {
    if (c.carrier) { c.carrier.carrying = null; c.carrier = null; }
    if (c.state === 'pad' && c.padTeam != null) {
      var pad = world.teams[c.padTeam].pad;
      var k = pad.crates.indexOf(c);
      if (k >= 0) pad.crates.splice(k, 1);
    }
    var i = world.crates.indexOf(c);
    if (i >= 0) world.crates.splice(i, 1);
    c.state = 'gone'; c.padTeam = null;
    world.disaster.stats.crates++;
    world.emit('crateSmashed', { x: c.x, y: c.y, z: c.z, kind: c.kind });
  }

  function hurtUnit(world, u, amount) {
    var s = world.disaster.stats;
    if (u.type === 'boss') s.bossDmg += Math.min(amount, u.hp);
    else s.unitDmg += Math.min(amount, u.hp);
    world.damageUnit(u, amount, null, null);
    if (!u.alive) s.unitKills++;
  }

  function hurtHq(world, team, amount) {
    var s = world.disaster.stats;
    s.hqDmg += Math.min(amount, team.hq.hp);
    world.damageHq(team, amount, null, null);
    if (team.hq.hp <= 0) s.hqKills++;
  }

  /** A bolt hits (x, z): every unit and base in the circle is hurt, every crate in it is smashed. */
  Disaster.strike = function (world, x, z, r) {
    var L = CC.DISASTER.lightning, i;
    world.emit('bolt', { x: x, z: z, r: r });
    for (i = 0; i < world.units.length; i++) {
      var u = world.units[i];
      if (!u.alive) continue;
      var d = CC.dist(x, z, u.x, u.z) - u.radius;
      // the boss is so big that a bolt takes a share of its health, not a trooper's worth
      if (d <= r) hurtUnit(world, u, (u.type === 'boss' ? u.maxHp * L.bossShare : L.dmg) * (1 - 0.4 * CC.clamp(d / r, 0, 1)));
    }
    for (i = 0; i < world.teams.length; i++) {
      var team = world.teams[i];
      if (!team.alive || team.hq.hp <= 0) continue;
      if (CC.pointBoxDist(x, z, team.hq) <= r) hurtHq(world, team, L.hqDmg);
    }
    var hit = [];
    for (i = 0; i < world.crates.length; i++) {
      var c = world.crates[i];
      if (c.state === 'falling' || c.state === 'pad') continue;
      if (CC.dist(x, z, c.x, c.z) <= r) hit.push(c);
    }
    hit.forEach(function (c) { removeCrate(world, c); });
    // a pad stack loses its top crate
    for (i = 0; i < world.teams.length; i++) {
      var pad = world.teams[i].pad;
      if (pad.crates.length && CC.dist(x, z, pad.x, pad.z) <= r + 0.5) removeCrate(world, pad.crates[pad.crates.length - 1]);
    }
  };

  /** One jolt of an earthquake. */
  Disaster.shake = function (world) {
    var Q = CC.DISASTER.quake, i;
    world.emit('quakeTick', {});
    for (i = 0; i < world.units.length; i++) {
      var u = world.units[i];
      if (!u.alive) continue;
      hurtUnit(world, u, u.type === 'boss' ? u.maxHp * Q.bossShare : u.static ? Q.structureDmg : Q.unitDmg);
    }
    for (i = 0; i < world.teams.length; i++) {
      var team = world.teams[i];
      if (team.alive && team.hq.hp > 0) hurtHq(world, team, Q.hqDmg);
    }
    var lim = CC.WORLD.half - 1.5;
    var crates = world.crates.slice();
    for (i = 0; i < crates.length; i++) {
      var c = crates[i];
      if (c.state === 'ground' && world.rng.next() < Q.slide) {
        var a = world.rng.next() * Math.PI * 2, s = 0.6 + world.rng.next();
        world.placeOnGround(c, CC.clamp(c.x + Math.sin(a) * s, -lim, lim), CC.clamp(c.z + Math.cos(a) * s, -lim, lim));
      } else if (c.state === 'carried' && c.carrier && world.rng.next() < Q.drop) {
        var who = c.carrier;
        who.carrying = null;
        var da = world.rng.next() * Math.PI * 2;
        world.placeOnGround(c, who.x + Math.sin(da) * 1.2, who.z + Math.cos(da) * 1.2);
        world.emit('crateShaken', { team: who.team, unit: who.id, x: c.x, z: c.z });
      }
    }
    for (i = 0; i < world.teams.length; i++) {
      var t = world.teams[i], pad = t.pad;
      if (pad.crates.length >= 2 && world.rng.next() < Q.topple) {
        var top = pad.crates.pop();
        var ta = world.rng.next() * Math.PI * 2, tr = pad.r + 1.3;
        world.placeOnGround(top, CC.clamp(pad.x + Math.sin(ta) * tr, -lim, lim), CC.clamp(pad.z + Math.cos(ta) * tr, -lim, lim));
        world.disaster.stats.toppled++;
        world.emit('crateTopple', { team: t.id, x: top.x, z: top.z });
      }
    }
  };

  CC.Disaster = Disaster;
})(typeof globalThis !== 'undefined' ? globalThis : this);
