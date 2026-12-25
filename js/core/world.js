/* Crate Clash - the game world: units, crates, pads, shots, building and win/lose. */
(function (root) {
  'use strict';
  var CC = root.CC || (root.CC = {});

  function World(opts) {
    opts = opts || {};
    this.seed = opts.seed != null ? opts.seed : (Date.now() & 0x7fffffff);
    this.rng = CC.makeRng(this.seed);
    this.time = 0;
    this.nextId = 1;
    this.units = [];
    this.crates = [];
    this.projectiles = [];
    this.acid = [];                  // puddles of healing acid: { id, team, owner, x, z, r, t (seconds left), power }
    this.acidT = CC.ACID.pulse;      // seconds to the next pulse of all of them
    this.events = [];
    this.result = null;              // 'win' | 'lose' | null
    this.autoPlayer = !!opts.autoPlayer;
    this.autoAim = !!opts.autoAim;       // your gun picks the closest enemy and fires on its own (Settings) // AI also drives the player's unit (tests, demo)
    this.noAI = !!opts.noAI;         // freeze all AI (tests)
    this.spectator = !!opts.spectator; // nobody plays: every team is AI and you watch
    this.winner = null;              // spectator matches: id of the last team standing (null for a draw)
    this.overtime = false;
    this.raid = !!opts.raid;         // Boss Raid: every team against the Junk Titan, friendly fire on
    this.endless = !this.raid && !!opts.endless; // Endless War: no winner, bases come back, nobody is knocked out
    this.boss = null;                // the boss unit once it has arrived
    this.raidResult = null;
    this.disasterOn = !!opts.disasters; // random rain, fog, lightning and earthquakes (CC.Disaster)          // 'win' when the boss falls, 'lose' when the bases do
    this.ff = { hits: 0, dmg: 0, kills: 0 }; // friendly fire between allied teams (Boss Raid)
    this.bossTeam = {
      id: CC.BOSS_TEAM, name: CC.BOSS.name, color: CC.BOSS.color, css: CC.BOSS.css, isPlayer: false, isBoss: true,
      alive: true, dir: { x: 0, z: 1 }, stats: { built: 0, kills: 0, lost: 0 }
    };
    this.difficultyKey = CC.DIFFICULTY[opts.difficulty] ? opts.difficulty : 'normal';
    // in Boss Raid the AI teams are your allies: they play at normal strength and difficulty makes the boss tougher
    this.difficulty = CC.DIFFICULTY[opts.raid ? 'normal' : this.difficultyKey];
    this.crateTimer = CC.CRATE_INTERVAL;
    this.input = { moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, fire: false, stab: false };

    this.mapKey = CC.MAPS[opts.map] ? opts.map : 'hills';
    this.map = CC.useMap(this.mapKey);
    this.obstacles = this.map.obstacles.map(function (o) {
      return { x: o.x, z: o.z, w: o.w, d: o.d, h: o.h, kind: o.kind || 'rock' };
    });

    var self = this;
    // opts.teams: team definitions from the setup screen (CC.makeTeams); defaults to the three standard teams
    var defs = opts.teams;
    if (!defs || defs.length < 2) {
      // the standard three-team match with fixed strategies, so tests and demos repeat exactly
      var std = CC.defaultSetup();
      std.mode = this.spectator ? 'watch' : 'play';
      std.teams[0].strategy = 'balanced'; std.teams[1].strategy = 'rusher'; std.teams[2].strategy = 'turtle';
      defs = CC.makeTeams(std, this.mapKey);
    }
    this.teams = defs.map(function (t, i) { return self.makeTeam(Object.assign({}, t, { id: i, isPlayer: i === 0 && !self.spectator })); });
    // 2 vs 2: each team has a side; teams on one side are allies (no friendly fire, no stealing from each other)
    this.sides = !this.raid && !this.endless && defs.some(function (t) { return t.side != null; }) ? defs.map(function (t) { return t.side || 0; }) : null;
    this.solids = this.obstacles.concat(this.teams.map(function (t) { return t.hq; }));
    this.grid = new CC.Grid(CC.WORLD.size, 1, this.solids, CC.UNIT_INFLATE);

    var startUnits = opts.startUnits != null ? opts.startUnits : CC.START_UNITS;
    this.teams.forEach(function (t) {
      for (var i = 0; i < startUnits; i++) self.spawnAtBase(t, 'trooper');
    });
    var mine = this.spectator ? [] : this.teamUnits(0, true);
    this.playerUnitId = mine.length ? mine[0].id : null;

    var startCrates = opts.startCrates != null ? opts.startCrates : CC.START_CRATES;
    var homeCrates = opts.homeCrates != null ? opts.homeCrates : CC.HOME_CRATES;
    for (var c = 0; c < startCrates; c++) {
      var crate = this.spawnCrate();
      if (crate) this.placeOnGround(crate, crate.x, crate.z);
    }
    // a couple of crates in front of each base so every team can build early
    this.teams.forEach(function (t) {
      for (var h = 0; h < homeCrates; h++) {
        var side = (h % 2 ? 1 : -1) * (2 + h);
        var x = t.pad.x + t.dir.x * 6 - t.dir.z * side;
        var z = t.pad.z + t.dir.z * 6 + t.dir.x * side;
        var hc = { id: self.nextId++, kind: 'normal', x: x, y: 0, z: z, state: 'ground', vy: 0, carrier: null, padTeam: null };
        self.placeOnGround(hc, x, z);
        self.crates.push(hc);
      }
    });
    this.events.length = 0;
    if (CC.Disaster) CC.Disaster.init(this, this.disasterOn);
    if (CC.AI && !this.noAI) CC.AI.init(this);
  }

  World.prototype.hqHp = function () { return this.raid ? CC.RAID_HQ_HP : CC.HQ_HP; };

  World.prototype.makeTeam = function (t) {
    var bx = t.base.x, bz = t.base.z;
    var len = Math.sqrt(bx * bx + bz * bz) || 1;
    var dx = -bx / len, dz = -bz / len;     // toward the center
    var px = -dz, pz = dx;                  // sideways
    var team = {
      id: t.id, name: t.name, color: t.color, css: t.css, isPlayer: !!t.isPlayer,
      style: t.style || 'balanced',
      alive: true,
      dir: { x: dx, z: dz },
      hq: { x: bx, z: bz, w: 4, d: 4, h: 3, hp: this.hqHp(), maxHp: this.hqHp(), team: t.id, kind: 'hq', cooldown: 0, aim: 0 },
      pad: { x: bx + dx * 7, z: bz + dz * 7, r: CC.PAD_RADIUS, crates: [], team: t.id },
      spawn: { x: bx + dx * 4 + px * 3, z: bz + dz * 4 + pz * 3 },
      turretSlots: [
        { x: bx + px * 5 + dx * 1.5, z: bz + pz * 5 + dz * 1.5, used: null },
        { x: bx - px * 5 + dx * 1.5, z: bz - pz * 5 + dz * 1.5, used: null },
        { x: bx + dx * 11, z: bz + dz * 11, used: null }
      ],
      buildCd: 0,
      reinforceT: 0,       // counts up while the team is down to one unit
      reinforceCd: 0,
      backupsCalled: 0,    // how many of the base's backups (at 75%, 50% and 25% health) have come
      squadOrder: 'gather',
      buildQueue: [],      // your list of what to build next, by CC.RECIPES key (number keys add, ~ removes the first)
      stats: { built: 0, kills: 0, lost: 0, bossDmg: 0, allyHurt: 0, allyKills: 0, basesDown: 0 },
      downT: 0,            // Endless War: seconds until a knocked-out base is back
      backupCd: 0,         // Endless War: seconds until the base can call backup again
      shieldT: 0,          // Endless War: seconds a base that has just come back cannot be hurt
      brain: null
    };
    return team;
  };

  // ---------------------------------------------------------------- lookups

  World.prototype.emit = function (type, data) {
    data = data || {};
    data.type = type;
    this.events.push(data);
  };

  World.prototype.drainEvents = function () {
    var e = this.events;
    this.events = [];
    return e;
  };

  World.prototype.unitById = function (id) {
    for (var i = 0; i < this.units.length; i++) if (this.units[i].id === id) return this.units[i];
    return null;
  };

  /** A real team, or the boss's side. */
  World.prototype.teamOf = function (id) {
    return id === CC.BOSS_TEAM ? this.bossTeam : this.teams[id];
  };

  /**
   * Are these two sides enemies? In versus every other team is; in Boss Raid only the boss's side
   * and the rest are. (Who can be hurt is wider: in Boss Raid allies' shots hurt each other.)
   */
  World.prototype.hostile = function (a, b) {
    if (a === b) return false;
    if (this.sides && this.sides[a] != null && this.sides[b] != null) return this.sides[a] !== this.sides[b];
    if (!this.raid) return true;
    return (a === CC.BOSS_TEAM) !== (b === CC.BOSS_TEAM);
  };

  /** 2 vs 2: shots pass through allied units and bases (Boss Raid keeps its friendly fire). */
  World.prototype.alliedNoFire = function (a, b) {
    return !!this.sides && a !== b && !this.hostile(a, b);
  };

  World.prototype.playerUnit = function () {
    var u = this.unitById(this.playerUnitId);
    return u && u.alive ? u : null;
  };

  /** Alive units of a team. mobileOnly skips turrets. */
  World.prototype.teamUnits = function (teamId, mobileOnly) {
    var out = [];
    for (var i = 0; i < this.units.length; i++) {
      var u = this.units[i];
      if (u.alive && u.team === teamId && (!mobileOnly || !u.static)) out.push(u);
    }
    return out;
  };

  World.prototype.isPlayerControlled = function (u) {
    return !this.autoPlayer && u.id === this.playerUnitId;
  };

  // ---------------------------------------------------------------- units

  World.prototype.spawnUnit = function (teamId, type, x, z) {
    var t = CC.UNIT_TYPES[type];
    var team = this.teamOf(teamId);
    var u = {
      id: this.nextId++, team: teamId, type: type, x: x, z: z, vx: 0, vz: 0,
      facing: Math.atan2(team.dir.x, team.dir.z),
      hp: t.hp, maxHp: t.hp, radius: t.radius, height: t.height, speed: t.speed,
      weapon: t.weapon, baseWeapon: t.weapon, ammo: 0, cooldown: 0,
      carrying: null, alive: true, static: !!t.static, canCarry: !!t.canCarry,
      role: null, moveTo: null, path: null, pathIdx: 0, pathGoal: null, repathT: 0,
      target: null, scanT: this.rng.next() * 0.2, aiT: this.rng.next() * 0.25,
      crateTarget: null, walk: 0, flash: 0, aimHold: 0, siege: null,
      armor: t.armor || 'light', hurtT: -99, retreating: false,
      knife: !!(t.canCarry || t.knife), knifeCd: 0, slam: null, swingT: 0,
      kills: 0, rank: 0, baseHp: t.hp
    };
    this.units.push(u);
    if (u.static) this.routes = null;
    return u;
  };

  World.prototype.spawnAtBase = function (team, type) {
    var a = this.rng.next() * Math.PI * 2, r = this.rng.range(0, 1.5);
    var x = team.spawn.x + Math.cos(a) * r, z = team.spawn.z + Math.sin(a) * r;
    if (this.grid.isBlocked(x, z)) { x = team.spawn.x; z = team.spawn.z; }
    return this.spawnUnit(team.id, type, x, z);
  };

  /** Ask a unit to walk to (x,z); it stops within `stop` units. */
  World.prototype.setMove = function (u, x, z, stop) {
    if (u.static) return;
    if (u.moveTo && Math.abs(u.moveTo.x - x) < 0.01 && Math.abs(u.moveTo.z - z) < 0.01) {
      u.moveTo.stop = stop || 0.4;
      return;
    }
    u.moveTo = { x: x, z: z, stop: stop || 0.4 };
  };

  /**
   * The grid a unit plans its way on: walls and the turrets that stand right now. Tanks keep their own width clear of
   * both, so they don't wedge between trees or between a base and its turret.
   */
  World.prototype.gridFor = function (u) {
    var routes = this.routes;
    if (!routes) { // a turret was built or knocked out since the last look
      if (!this.wideGrid) this.wideGrid = new CC.Grid(CC.WORLD.size, 1, this.solids, CC.UNIT_TYPES.tank.radius);
      var turrets = this.units.filter(function (t) { return t.static && t.alive; });
      routes = this.routes = { normal: this.grid.withRound(turrets, CC.UNIT_INFLATE), wide: this.wideGrid.withRound(turrets, CC.UNIT_TYPES.tank.radius) };
    }
    return u.radius > 1 ? routes.wide : routes.normal;
  };

  /** Waypoints from a unit to (x, z): straight there when nothing is in the way. */
  World.prototype.planPath = function (u, x, z) {
    var grid = this.gridFor(u), goal = { x: x, z: z };
    if (grid.lineClear(u.x, u.z, x, z)) return [goal];
    var path = grid.findPath(u.x, u.z, x, z);
    // a spot too close to a wall or a turret for the planned way: go around as planned, then nose in as near as it fits
    if (path && grid.isBlocked(x, z) && !this.grid.isBlocked(x, z)) path.push(goal);
    return path || this.grid.findPath(u.x, u.z, x, z) || [goal];
  };

  /**
   * Is a unit at this turning point of its way? Within 0.6 is close enough, or touching it while another unit is in the
   * way: two tanks making for the same point from either side would otherwise push against each other for good.
   */
  World.prototype.atWaypoint = function (u, wp) {
    var d = CC.dist(u.x, u.z, wp.x, wp.z);
    if (d < 0.6) return true;
    if (d > u.radius + 0.05) return false;
    return this.units.some(function (v) { return v !== u && v.alive && CC.dist(u.x, u.z, v.x, v.z) < u.radius + v.radius + 0.1; });
  };

  World.prototype.nextWaypoint = function (u, dt) {
    var g = u.moveTo;
    if (!g) return null;
    if (CC.dist(u.x, u.z, g.x, g.z) <= g.stop) { u.moveTo = null; u.path = null; return null; }
    u.repathT -= dt;
    if (!u.path || u.repathT <= 0 || !u.pathGoal || CC.dist(g.x, g.z, u.pathGoal.x, u.pathGoal.z) > 1.5) {
      u.path = this.planPath(u, g.x, g.z);
      u.pathIdx = 0;
      u.pathGoal = { x: g.x, z: g.z };
      u.repathT = 1.0 + this.rng.next() * 0.6;
    }
    var wp = u.path[u.pathIdx];
    while (wp && u.pathIdx < u.path.length - 1 && this.atWaypoint(u, wp)) {
      u.pathIdx++;
      wp = u.path[u.pathIdx];
    }
    if (wp && u.pathIdx === u.path.length - 1 && CC.dist(u.x, u.z, wp.x, wp.z) < 0.35) return null;
    return wp;
  };

  World.prototype.moveUnit = function (u, dt) {
    if (u.static) { u.vx = u.vz = 0; return; }
    var spd = u.speed * (u.carrying ? CC.CARRY_SLOW : 1) * (u.slam ? 0.3 : 1) * this.weatherSpeed();
    var dx = 0, dz = 0;
    if (this.isPlayerControlled(u)) {
      dx = this.input.moveX; dz = this.input.moveZ;
    } else {
      var wp = this.nextWaypoint(u, dt);
      if (wp) { dx = wp.x - u.x; dz = wp.z - u.z; }
    }
    var len = Math.sqrt(dx * dx + dz * dz);
    var tx = 0, tz = 0;
    if (len > 0.001) {
      // climbing a slope is slower
      var rise = CC.heightAt(u.x + dx / len * 0.5, u.z + dz / len * 0.5) - CC.heightAt(u.x, u.z);
      if (rise > 0) spd *= 1 - CC.clamp(rise * 0.9, 0, 0.4);
      spd *= CC.zoneSpeed(u.x, u.z); // deep snow and fords slow you down, ice speeds you up
      tx = dx / len * spd; tz = dz / len * spd;
    }
    var k = Math.min(1, dt * 12);
    u.vx += (tx - u.vx) * k;
    u.vz += (tz - u.vz) * k;
    u.x += u.vx * dt;
    u.z += u.vz * dt;
    var moving = Math.abs(u.vx) + Math.abs(u.vz) > 0.3;
    if (moving) {
      u.walk += dt * Math.sqrt(u.vx * u.vx + u.vz * u.vz) * 1.6;
      // face where we walk unless we are aiming or shooting
      if (!this.isPlayerControlled(u) && !(u.target && u.cooldown > u.aimHold)) {
        var want = Math.atan2(u.vx, u.vz);
        u.facing += CC.angleDiff(u.facing, want) * Math.min(1, dt * 10);
      }
    }
  };

  /** Push a unit out of walls and keep it inside the arena. */
  World.prototype.resolveSolids = function (u) {
    for (var i = 0; i < this.solids.length; i++) {
      var b = this.solids[i];
      var cx = CC.clamp(u.x, b.x - b.w / 2, b.x + b.w / 2);
      var cz = CC.clamp(u.z, b.z - b.d / 2, b.z + b.d / 2);
      var dx = u.x - cx, dz = u.z - cz;
      var d2 = dx * dx + dz * dz;
      if (d2 < u.radius * u.radius) {
        if (d2 > 1e-8) {
          var d = Math.sqrt(d2);
          u.x = cx + dx / d * u.radius;
          u.z = cz + dz / d * u.radius;
        } else {
          // center inside the box: leave by the nearest face
          var ex = b.w / 2 - Math.abs(u.x - b.x), ez = b.d / 2 - Math.abs(u.z - b.z);
          if (ex < ez) u.x = b.x + Math.sign(u.x - b.x || 1) * (b.w / 2 + u.radius);
          else u.z = b.z + Math.sign(u.z - b.z || 1) * (b.d / 2 + u.radius);
        }
      }
    }
    var lim = CC.WORLD.half - u.radius;
    u.x = CC.clamp(u.x, -lim, lim);
    u.z = CC.clamp(u.z, -lim, lim);
  };

  /**
   * Two friendly tanks touching where there may be no room to pass (on a bridge, behind a base): which one backs off?
   * One that stands still or came home to heal makes room for one driving out; otherwise the one built first does.
   * Your own tank never gives way. null when neither drives into the other. (nx, nz) points from a to b.
   */
  World.prototype.tankGivesWay = function (a, b, nx, nz) {
    var aPushes = a.vx * nx + a.vz * nz > 0.5, bPushes = b.vx * nx + b.vz * nz < -0.5;
    if (!aPushes && !bPushes) return null;
    if (this.isPlayerControlled(a)) return b;
    if (this.isPlayerControlled(b)) return a;
    // the one home to heal waits for one on its way out, even while that one is turning and not pushing for a moment
    var rests = a.retreating === b.retreating ? null : (a.retreating ? a : b), other = rests === a ? b : a;
    if (rests && (other.moveTo || aPushes === bPushes)) return rests;
    if (aPushes !== bPushes) return aPushes ? b : a;
    return a.id < b.id ? a : b;
  };

  World.prototype.separate = function () {
    var us = this.units;
    for (var i = 0; i < us.length; i++) {
      var a = us[i];
      if (!a.alive) continue;
      for (var j = i + 1; j < us.length; j++) {
        var b = us[j];
        if (!b.alive) continue;
        var dx = b.x - a.x, dz = b.z - a.z;
        var min = a.radius + b.radius;
        var d2 = dx * dx + dz * dz;
        if (d2 >= min * min) continue;
        var d = Math.sqrt(d2) || 0.001;
        if (d2 < 1e-6) { dx = 0.01 * (a.id - b.id); dz = 0.01; d = Math.sqrt(dx * dx + dz * dz); }
        var push = (min - d);
        var nx = dx / d, nz = dz / d;
        var sa = a.static || a.type === 'boss', sb = b.static || b.type === 'boss';
        var wa = sa ? (sb ? 0.5 : 0) : (sb ? 1 : 0.5);
        var wb = sb ? (sa ? 0.5 : 0) : (sa ? 1 : 0.5);
        if (a.radius > 1 && b.radius > 1 && !sa && !sb && !this.hostile(a.team, b.team)) {
          var givesWay = this.tankGivesWay(a, b, nx, nz);
          if (givesWay) { wa = givesWay === a ? 1 : 0; wb = 1 - wa; }
        }
        a.x -= nx * push * wa; a.z -= nz * push * wa;
        b.x += nx * push * wb; b.z += nz * push * wb;
      }
    }
  };

  // ---------------------------------------------------------------- crates

  World.prototype.freeCrateCount = function () {
    var n = 0;
    for (var i = 0; i < this.crates.length; i++) if (this.crates[i].state !== 'pad') n++;
    return n;
  };

  /** Which team's HQ is closest to a point (each team has a "side" of the arena). */
  World.prototype.sideOf = function (x, z) {
    var best = 0, bestD = Infinity;
    for (var i = 0; i < this.teams.length; i++) {
      var d = CC.dist(x, z, this.teams[i].hq.x, this.teams[i].hq.z);
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  };

  /**
   * Drop a new crate from the sky at a free spot near the center.
   * Drops take turns between the teams' sides so every team gets a fair share nearby.
   */
  World.prototype.spawnCrate = function (side, kind) {
    if (side == null) { side = this.crateSide = ((this.crateSide || 0) + 1) % this.teams.length; }
    for (var tries = 0; tries < 60; tries++) {
      var r = Math.sqrt(this.rng.next()) * CC.CRATE_ZONE;
      var a = this.rng.next() * Math.PI * 2;
      var x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (this.grid.isBlocked(x, z)) continue;
      if (tries < 45 && this.sideOf(x, z) !== side) continue;
      var ok = true;
      for (var i = 0; i < this.teams.length && ok; i++) {
        var t = this.teams[i];
        if (CC.dist(x, z, t.pad.x, t.pad.z) < 6 || CC.pointBoxDist(x, z, t.hq) < 5) ok = false;
      }
      for (var j = 0; j < this.crates.length && ok; j++) {
        var c = this.crates[j];
        if (c.state !== 'pad' && CC.dist(x, z, c.x, c.z) < 1.4) ok = false;
      }
      if (!ok) continue;
      if (!kind) {
        var roll = this.rng.next();
        // no repair kits in overtime, nor in Boss Raid before the boss arrives (crates and weapons only until then)
        var kits = !this.overtime && !(this.raid && !this.boss);
        kind = roll < CC.REPAIR_CHANCE && kits ? 'repair' : (roll < CC.REPAIR_CHANCE + CC.ARMORY_CHANCE ? 'armory' : 'normal');
      }
      var crate = { id: this.nextId++, kind: kind, x: x, y: CC.CRATE_DROP_HEIGHT, z: z, state: 'falling', vy: -CC.CRATE_FALL_SPEED, carrier: null, padTeam: null };
      this.crates.push(crate);
      this.emit('crateDrop', { x: x, z: z, kind: kind });
      return crate;
    }
    return null;
  };

  World.prototype.updateCrates = function (dt) {
    this.crateTimer -= dt;
    if (this.crateTimer <= 0) {
      // four teams share the field: crates come a little faster and more may lie around
      var share = Math.max(1, this.teams.length / 3);
      this.crateTimer = CC.CRATE_INTERVAL / share;
      if (this.freeCrateCount() < Math.round(CC.MAX_FREE_CRATES * share)) this.spawnCrate();
    }
    for (var i = 0; i < this.crates.length; i++) {
      var c = this.crates[i];
      if (c.state === 'falling') {
        c.y += c.vy * dt;
        var floor = CC.heightAt(c.x, c.z) + CC.CRATE_SIZE / 2;
        if (c.y <= floor) { c.y = floor; c.state = 'ground'; this.emit('crateLand', { x: c.x, z: c.z, y: floor }); }
      } else if (c.state === 'carried') {
        var u = c.carrier;
        c.x = u.x; c.z = u.z; c.y = CC.heightAt(u.x, u.z) + u.height + 0.5;
      }
    }
    for (var t = 0; t < this.teams.length; t++) {
      var pad = this.teams[t].pad;
      for (var k = 0; k < pad.crates.length; k++) {
        var pc = pad.crates[k];
        pc.x = pad.x; pc.z = pad.z; pc.y = CC.heightAt(pad.x, pad.z) + CC.CRATE_SIZE / 2 + k * CC.CRATE_SIZE;
      }
    }
  };

  World.prototype.nearestGroundCrate = function (x, z, range) {
    var best = null, bestD = range;
    for (var i = 0; i < this.crates.length; i++) {
      var c = this.crates[i];
      if (c.state !== 'ground') continue;
      var d = CC.dist(x, z, c.x, c.z);
      if (d <= bestD) { bestD = d; best = c; }
    }
    return best;
  };

  /** Pad whose circle the unit stands in, or null. */
  World.prototype.padAt = function (x, z) {
    for (var i = 0; i < this.teams.length; i++) {
      var p = this.teams[i].pad;
      // the pad of a team that is out is gone: a crate dropped there lands on the ground, where anyone can use it
      if (this.teams[i].alive && CC.dist(x, z, p.x, p.z) <= p.r) return p;
    }
    return null;
  };

  /** Pick up a crate from the ground, or the top crate of any pad you stand on. */
  World.prototype.tryPickup = function (u) {
    if (!u.alive || !u.canCarry || u.carrying) return false;
    var c = this.nearestGroundCrate(u.x, u.z, CC.PICKUP_RANGE);
    if (!c) {
      var pad = this.padAt(u.x, u.z);
      if (pad && pad.crates.length && !((this.raid || this.sides) && pad.team !== u.team && !this.hostile(u.team, pad.team))) {
        c = pad.crates.pop();
        if (pad.team !== u.team) { c.stolenFrom = pad.team; this.emit('steal', { team: u.team, from: pad.team, unit: u.id }); }
      }
    }
    if (!c) return false;
    if (c.kind === 'armory') { this.openArmory(u, c); return true; }
    c.state = 'carried'; c.carrier = u; c.padTeam = null;
    u.carrying = c;
    this.emit('pickup', { unit: u.id, team: u.team, kind: c.kind });
    return true;
  };

  /** An armory crate opens as soon as it is picked up and hands the unit a special gun. */
  World.prototype.openArmory = function (u, c) {
    var idx = this.crates.indexOf(c);
    if (idx >= 0) this.crates.splice(idx, 1);
    var gun = this.rng.pick(CC.ARMORY_GUNS);
    u.weapon = gun;
    u.ammo = CC.WEAPONS[gun].ammo;
    u.cooldown = 0;
    this.emit('armory', { unit: u.id, team: u.team, weapon: gun, x: u.x, z: u.z });
  };

  /** A repair kit dropped on your own pad fixes your base and patches up everyone near it. */
  World.prototype.useRepair = function (team, c) {
    var idx = this.crates.indexOf(c);
    if (idx >= 0) this.crates.splice(idx, 1);
    var hq = team.hq;
    if (hq.hp > 0) hq.hp = Math.min(hq.maxHp, hq.hp + CC.REPAIR_HQ);
    var healed = 0;
    for (var i = 0; i < this.units.length; i++) {
      var u = this.units[i];
      if (!u.alive || u.team !== team.id || CC.dist(u.x, u.z, hq.x, hq.z) > CC.REPAIR_RADIUS) continue;
      if (u.hp < u.maxHp) { u.hp = Math.min(u.maxHp, u.hp + u.maxHp * CC.REPAIR_HEAL); healed++; }
    }
    this.emit('repaired', { team: team.id, x: team.pad.x, z: team.pad.z, healed: healed });
  };

  /** Drop the carried crate: onto a pad if standing on one with room, else on the ground. */
  World.prototype.tryDrop = function (u) {
    var c = u.carrying;
    if (!c) return false;
    u.carrying = null;
    c.carrier = null;
    var pad = this.padAt(u.x, u.z);
    if (c.kind === 'repair') {
      if (pad && pad.team === u.team) { this.useRepair(this.teams[u.team], c); return true; }
      this.placeOnGround(c, u.x + Math.sin(u.facing) * 0.9, u.z + Math.cos(u.facing) * 0.9);
      return true;
    }
    if (pad && pad.crates.length < CC.MAX_STACK) {
      if (c.stolenFrom != null && pad.team === u.team) this.emit('stealHome', { team: u.team, from: c.stolenFrom });
      c.stolenFrom = null;
      c.state = 'pad'; c.padTeam = pad.team;
      pad.crates.push(c);
      this.emit('stack', { team: pad.team, count: pad.crates.length, by: u.team });
      return true;
    }
    this.placeOnGround(c, u.x + Math.sin(u.facing) * 0.9, u.z + Math.cos(u.facing) * 0.9);
    return true;
  };

  World.prototype.placeOnGround = function (c, x, z) {
    if (this.grid.isBlocked(x, z)) {
      var cell = this.grid.cellOf(x, z);
      var open = this.grid.nearestOpen(cell.cx, cell.cz);
      if (open) { var w = this.grid.worldOf(open.cx, open.cz); x = w.x; z = w.z; }
    }
    c.state = 'ground'; c.carrier = null; c.padTeam = null; c.stolenFrom = null;
    c.x = x; c.z = z; c.y = CC.heightAt(x, z) + CC.CRATE_SIZE / 2; c.vy = 0;
  };

  // ---------------------------------------------------------------- building

  /** The CC.RECIPES key of what the team's whole stack makes right now: a medic only when it is next on the build list. */
  World.prototype.padKey = function (team) {
    var n = team.pad.crates.length, next = team.buildQueue[0];
    return next && CC.costOf(next) === n ? next : n;
  };

  /** What the team's pad would build right now, or null. */
  World.prototype.padRecipe = function (team) {
    return CC.RECIPES[this.padKey(team)] || null;
  };

  /**
   * Build from the crates on the unit's own pad: `key` of CC.RECIPES, or what the whole stack makes.
   * Returns { ok, reason, recipe }. The unit must stand on its team's pad.
   */
  World.prototype.tryBuild = function (u, key) {
    var team = this.teams[u.team];
    var pad = team.pad;
    if (!u.alive) return { ok: false, reason: 'dead' };
    if (CC.dist(u.x, u.z, pad.x, pad.z) > pad.r) return { ok: false, reason: 'Stand on your pad to build' };
    var all = pad.crates.length;
    if (key && CC.costOf(key) > all) return { ok: false, reason: 'Stack ' + CC.costOf(key) + ' crates first' };
    // building from the top of a taller stack uses only the top crates and leaves the rest
    var n = key || this.padKey(team);
    var recipe = CC.RECIPES[n];
    if (!recipe) return { ok: false, reason: 'Stack crates on your pad first' };
    if (team.buildCd > 0) return { ok: false, reason: 'Wait a moment' };
    if (recipe.kind === 'weapon') {
      if (!u.canCarry) return { ok: false, reason: 'This unit cannot use that weapon' };
      if (u.weapon !== u.baseWeapon && u.weapon !== recipe.weapon) return { ok: false, reason: 'Use up your ' + CC.WEAPONS[u.weapon].name + ' first' };
    }
    return this.buildStack(team, n, u);
  };

  /**
   * Make build n (a CC.RECIPES key) from the top crates of a team's pad. A weapon goes to `u`.
   * Callers check range, cooldown and who can hold a weapon first.
   */
  World.prototype.buildStack = function (team, n, u, popped) {
    var pad = team.pad;
    var all = pad.crates.length;
    var recipe = CC.RECIPES[n];
    var made = null;
    if (recipe.kind === 'weapon') {
      u.weapon = recipe.weapon;
      u.ammo = CC.WEAPONS[recipe.weapon].ammo;
      u.cooldown = 0;
    } else if (recipe.unit === 'turret') {
      var slot = null;
      for (var i = 0; i < team.turretSlots.length; i++) {
        var s = team.turretSlots[i];
        if (!s.used || !s.used.alive) { slot = s; break; }
      }
      if (!slot) return { ok: false, reason: 'No room for another turret' };
      made = this.spawnUnit(team.id, 'turret', slot.x, slot.z);
      slot.used = made;
    } else {
      if (this.teamUnits(team.id, true).length >= CC.MOBILE_CAP) return { ok: false, reason: 'Squad is full (' + CC.MOBILE_CAP + ')' };
      made = this.spawnAtBase(team, recipe.unit);
    }
    var cost = CC.costOf(n);
    var used = pad.crates.splice(all - cost, cost);
    for (var k = 0; k < used.length; k++) {
      var idx = this.crates.indexOf(used[k]);
      if (idx >= 0) this.crates.splice(idx, 1);
    }
    team.buildCd = CC.BUILD_COOLDOWN;
    team.stats.built++;
    if (team.buildQueue && team.buildQueue[0] === n) {
      team.buildQueue.shift();
      this.emit('queue', { team: team.id, queue: team.buildQueue.slice(), done: n });
    }
    if (made && team.isPlayer && !this.autoPlayer) made.role = null;
    this.emit('built', { team: team.id, name: recipe.name, unit: made ? made.id : null, x: pad.x, z: pad.z, popped: !!popped, holder: recipe.kind === 'weapon' ? u.id : null });
    return { ok: true, recipe: recipe, unit: made };
  };

  // ---------------------------------------------------------------- combat

  /**
   * True when nothing blocks a shot from chest height at (ax, az) to chest height at (bx, bz):
   * no rock, mountain or building other than `ignore` and no hill crest in between.
   * From high ground you can shoot over low rocks.
   */
  World.prototype.lineOfSight = function (ax, az, bx, bz, ignore) {
    var ay = CC.heightAt(ax, az) + 1.1, by = CC.heightAt(bx, bz) + 1.0;
    for (var i = 0; i < this.solids.length; i++) {
      var s = this.solids[i];
      if (s === ignore) continue;
      if (s.kind === 'hq' && s.hp <= 0) continue; // rubble is low
      var t = CC.segmentHitsBox(ax, az, bx, bz, s);
      if (t < 0) continue;
      if (ay + (by - ay) * t < CC.solidTop(s)) return false;
    }
    return CC.terrainClear(ax, ay, az, bx, by, bz);
  };

  World.prototype.targetAlive = function (t) {
    if (!t) return false;
    // a base just back up in Endless War is shielded, so nobody wastes shots on it
    if (t.kind === 'hq') return t.hp > 0 && this.teams[t.team].alive && !(this.teams[t.team].shieldT > 0);
    return t.alive;
  };

  World.prototype.targetDist = function (u, t) {
    if (t.kind === 'hq') return CC.pointBoxDist(u.x, u.z, t);
    return CC.dist(u.x, u.z, t.x, t.z) - t.radius;
  };

  /** Range of a unit's weapon against a target, with the high-ground bonus. */
  World.prototype.rangeTo = function (u, tx, tz) {
    var w = CC.WEAPONS[u.weapon];
    return w.range * (w.melee ? 1 : CC.highGroundFactor(u.x, u.z, tx, tz));
  };

  World.prototype.canHit = function (u, t, range) {
    if (!this.targetAlive(t)) return false;
    var w = CC.WEAPONS[u.weapon];
    if (this.targetDist(u, t) > range * (w.melee ? 1 : CC.highGroundFactor(u.x, u.z, t.x, t.z))) return false;
    if (w.arc) return true;
    return this.lineOfSight(u.x, u.z, t.x, t.z, t.kind === 'hq' ? t : null);
  };

  /** Does this unit pick targets smartly (focus fire, counters, finishing off) or just shoot the nearest? */
  World.prototype.smartAim = function (u) {
    return this.teamOf(u.team).isPlayer || this.difficulty.focus;
  };

  /**
   * Lower is better. Smart units prefer targets their weapon counters, targets that are nearly
   * dead, targets their teammates are already shooting, and crate carriers; they leave turrets
   * for later unless they carry something that breaks buildings.
   */
  World.prototype.targetScore = function (u, e, d, range) {
    var s = d / range;
    if (!this.smartAim(u)) return s;
    var mult = CC.damageMult(u.weapon, e.armor);
    s += (e.hp / e.maxHp) * 0.8;
    s -= (mult - 1) * 1.2;
    if (e.carrying) s -= 0.3;
    if (e.static && mult <= 1) s += 0.4;
    var focus = 0;
    for (var i = 0; i < this.units.length && focus < 3; i++) {
      var a = this.units[i];
      if (a !== u && a.alive && a.team === u.team && a.target === e) focus++;
    }
    return s - focus * 0.25;
  };

  /** Would healing acid thrown by this team do this unit any good? */
  World.prototype.needsMending = function (teamId, u) {
    return u.alive && u.hp < u.maxHp * CC.ACID.hurtBelow && !this.hostile(teamId, u.team);
  };

  /** Seconds left on the longest-lasting puddle a unit of this radius at (x, z) stands in that heals (or, with `foe`, burns) the team, or 0. */
  World.prototype.acidAt = function (teamId, x, z, radius, foe) {
    var left = 0;
    for (var i = 0; i < this.acid.length; i++) {
      var a = this.acid[i];
      if (this.hostile(a.team, teamId) === !!foe && a.t > left && CC.dist(x, z, a.x, a.z) - radius <= a.r) left = a.t;
    }
    return left;
  };

  /**
   * Who a medic throws at: the hurt friend (itself included) in reach where one flask does the most good, counting
   * the hurt friends standing beside it. Someone already standing in a fresh puddle can wait.
   */
  World.prototype.findPatient = function (u) {
    var A = CC.ACID, best = null, bestS = 0, sight = this.sight(), self = this;
    var full = A.splashHeal + A.heal * A.secs / A.pulse;
    var hurt = this.units.filter(function (f) { return self.needsMending(u.team, f); });
    for (var i = 0; i < hurt.length; i++) {
      var f = hurt[i], d = CC.dist(u.x, u.z, f.x, f.z) - f.radius;
      if (f !== u && (d > this.rangeTo(u, f.x, f.z) || d > sight)) continue;
      var good = 0;
      for (var j = 0; j < hurt.length; j++) {
        var h = hurt[j];
        if (h !== f && CC.dist(f.x, f.z, h.x, h.z) > A.r) continue;
        good += Math.min(full, h.maxHp - h.hp) * (this.acidAt(h.team, h.x, h.z, h.radius) > 1 ? 0.2 : 1) * (1.5 - h.hp / h.maxHp);
      }
      if (good > bestS) { bestS = good; best = f; }
    }
    return best;
  };

  /** Best enemy unit in range and sight, else an enemy HQ in range. A medic looks for a hurt friend first and leaves bases alone. */
  World.prototype.findTarget = function (u) {
    var w = CC.WEAPONS[u.weapon];
    var patient = w.mend ? this.findPatient(u) : null;
    if (patient) return patient;
    var best = null, bestS = Infinity;
    var sight = this.sight();
    var maxD = sight;
    // sieging units hit the base they were sent to unless someone is right on top of them
    var sieging = !w.mend && u.siege != null && this.teams[u.siege] && this.canHit(u, this.teams[u.siege].hq, w.range) &&
      CC.pointBoxDist(u.x, u.z, this.teams[u.siege].hq) <= sight;
    if (sieging) maxD = Math.min(5, sight);
    for (var i = 0; i < this.units.length; i++) {
      var e = this.units[i];
      if (!e.alive || !this.hostile(u.team, e.team)) continue;
      var d = CC.dist(u.x, u.z, e.x, e.z) - e.radius;
      var range = this.rangeTo(u, e.x, e.z);
      if (d > range || d >= maxD) continue;
      var sc = this.targetScore(u, e, d, range);
      if (sc >= bestS) continue;
      if (!w.arc && !this.lineOfSight(u.x, u.z, e.x, e.z, null)) continue;
      best = e; bestS = sc;
    }
    if (best || w.mend) return best;
    if (sieging) return this.teams[u.siege].hq;
    for (var t = 0; t < this.teams.length; t++) {
      var team = this.teams[t];
      if (!this.hostile(u.team, team.id) || !team.alive) continue;
      if (this.canHit(u, team.hq, w.range) && CC.pointBoxDist(u.x, u.z, team.hq) <= sight) return team.hq;
    }
    return null;
  };

  /**
   * Auto aim's pick: the closest enemy unit your weapon can reach and see (the boss counts), else the closest
   * enemy base in reach. Distance alone decides, so it is easy to predict. A medic aims at hurt friends first.
   */
  World.prototype.autoAimTarget = function (u) {
    var w = CC.WEAPONS[u.weapon];
    var patient = w.mend ? this.findPatient(u) : null;
    if (patient) return patient;
    var best = null, bestD = Infinity, sight = this.sight();
    for (var i = 0; i < this.units.length; i++) {
      var e = this.units[i];
      if (!e.alive || !this.hostile(u.team, e.team)) continue;
      var d = CC.dist(u.x, u.z, e.x, e.z) - e.radius;
      if (d >= bestD || d > this.rangeTo(u, e.x, e.z) || d > sight) continue;
      if (!w.arc && !this.lineOfSight(u.x, u.z, e.x, e.z, null)) continue;
      best = e; bestD = d;
    }
    if (best || w.mend) return best;
    for (var t = 0; t < this.teams.length; t++) {
      var team = this.teams[t];
      if (!this.hostile(u.team, team.id) || !team.alive || team.hq.hp <= 0) continue;
      var dh = CC.pointBoxDist(u.x, u.z, team.hq);
      if (dh < bestD && dh <= sight && this.canHit(u, team.hq, w.range)) { best = team.hq; bestD = dh; }
    }
    return best;
  };

  /** Your unit with auto aim on: turn to the closest enemy and shoot when the gun is ready, never through an ally. */
  World.prototype.autoFire = function (u, dt) {
    u.autoScanT = (u.autoScanT || 0) - dt;
    if (u.autoScanT <= 0 || !this.targetAlive(u.autoTargetRef) || !this.canHit(u, u.autoTargetRef, CC.WEAPONS[u.weapon].range)) {
      u.autoScanT = CC.AUTO_AIM.scan;
      var nt = this.autoAimTarget(u);
      // a new target takes a moment to line up, like a person turning to it
      if (nt !== u.autoTargetRef) u.autoReadyT = this.time + CC.AUTO_AIM.settle;
      u.autoTargetRef = nt;
    }
    var t = u.autoTargetRef;
    u.autoTarget = t ? (t.kind === 'hq' ? { hq: t.team } : { unit: t.id }) : null;
    if (!t) {
      // nobody to aim at: face the way you walk, like the rest of the squad
      if (Math.abs(u.vx) + Math.abs(u.vz) > 0.3) u.facing += CC.angleDiff(u.facing, Math.atan2(u.vx, u.vz)) * Math.min(1, dt * 10);
      return;
    }
    var w = CC.WEAPONS[u.weapon];
    var tx = t.x, tz = t.z;
    if (t.kind === 'hq') {
      tx = CC.clamp(u.x, t.x - t.w / 2 + 0.3, t.x + t.w / 2 - 0.3);
      tz = CC.clamp(u.z, t.z - t.d / 2 + 0.3, t.z + t.d / 2 - 0.3);
    } else {
      // leads a moving target only part of the way, the same as the AI, so enemies can still dodge
      var lead = Math.min(0.6, CC.dist(u.x, u.z, t.x, t.z) / (w.speed || 20)) * this.leadFor(u);
      tx += (t.vx || 0) * lead; tz += (t.vz || 0) * lead;
    }
    if (t !== u) u.facing = Math.atan2(tx - u.x, tz - u.z);
    if (u.carrying || u.cooldown > 0 || this.time < (u.autoReadyT || 0)) return;
    if (this.raid && this.allyInLine(u, tx, tz)) { u.cooldown = 0.15; return; }
    this.fireAt(u, tx, tz);
  };

  /** Weather (CC.Disaster): how far anyone can pick a target, and how rain slows and scatters. */
  World.prototype.sight = function () { return this.disaster && CC.Disaster ? CC.Disaster.sight(this) : Infinity; };
  World.prototype.weatherSpeed = function () { return this.disaster && CC.Disaster ? CC.Disaster.speed(this) : 1; };
  World.prototype.weatherSpread = function () { return this.disaster && CC.Disaster ? CC.Disaster.spread(this) : 1; };

  /**
   * Boss Raid: would a shot from u at (tx, tz) likely hit an ally? Checks allied units near the line
   * of fire (or near where a lobbed or exploding shot lands) and allied bases in the way.
   * Your own team is never in the way: its shots pass through its own units.
   */
  World.prototype.allyInLine = function (u, tx, tz) {
    if (!this.raid) return null;
    var w = CC.WEAPONS[u.weapon];
    if (w.mend) return null; // healing acid does allies good
    if (w.melee) {
      // a stab only finds enemies; a sweep or slam hits every ally in its reach
      if (w.melee === 'stab') return null;
      var hits = this.meleeVictims(u, u.weapon, Math.atan2(tx - u.x, tz - u.z));
      for (var m = 0; m < hits.length; m++) if (!this.hostile(u.team, hits[m].team)) return hits[m];
      return null;
    }
    var dx = tx - u.x, dz = tz - u.z;
    var len = Math.sqrt(dx * dx + dz * dz) || 1;
    var splash = w.splash || 0;
    for (var i = 0; i < this.units.length; i++) {
      var a = this.units[i];
      if (!a.alive || a.team === u.team || a.team === CC.BOSS_TEAM) continue;
      // where the shot lands: anything with splash hurts allies close to the target
      if (splash && CC.dist(a.x, a.z, tx, tz) < splash + a.radius + 0.6) return a;
      if (w.arc) continue; // lobbed shots fly over
      var t = ((a.x - u.x) * dx + (a.z - u.z) * dz) / (len * len);
      if (t <= 0 || t >= 1) continue;
      var px = u.x + dx * t, pz = u.z + dz * t;
      if (CC.dist(a.x, a.z, px, pz) < a.radius + 0.35 + (w.spread || 0) * len * t) return a;
    }
    if (!w.arc) {
      for (var k = 0; k < this.teams.length; k++) {
        var tm = this.teams[k];
        if (tm.id === u.team || !tm.alive || tm.hq.hp <= 0) continue;
        var hit = CC.segmentHitsBox(u.x, u.z, tx, tz, tm.hq);
        if (hit >= 0 && hit < 1) return tm.hq;
      }
    }
    return null;
  };

  /**
   * Fire the unit's weapon toward a point on the ground (aiming at chest height there).
   * Shots from higher ground reach farther, scatter less and hit harder.
   */
  World.prototype.fireAt = function (u, tx, tz, aimY) {
    var w = CC.WEAPONS[u.weapon];
    if (w.melee) return this.swing(u, tx, tz);
    var edge = CC.highGroundFactor(u.x, u.z, tx, tz);
    var ground = CC.heightAt(u.x, u.z);
    var targetGround = CC.heightAt(tx, tz);
    if (aimY == null) aimY = targetGround + 1.0;
    var dx = tx - u.x, dz = tz - u.z;
    var d = Math.sqrt(dx * dx + dz * dz);
    if (d < 0.05) {
      if (!w.mend) return null;
      dx = Math.sin(u.facing); dz = Math.cos(u.facing); // a medic mending itself throws at its own feet
    }
    u.facing = Math.atan2(dx, dz);
    u.aimAt = Math.atan2(dx, dz);
    var spread = w.spread * this.aimSpread(u) * this.weatherSpread() / edge;
    var pellets = w.pellets || 1;
    var p = null;
    for (var k = 0; k < pellets; k++) {
      var ang = u.facing + (this.rng.next() - 0.5) * 2 * spread;
      var sin = Math.sin(ang), cos = Math.cos(ang);
      var sx = u.x + sin * (u.radius + 0.3), sz = u.z + cos * (u.radius + 0.3);
      var sy = ground + (u.type === 'tank' || u.type === 'turret' ? 1.3 : 1.1);
      var range = w.range * edge;
      var flight = Math.max(0.05, Math.min(d, range) / w.speed);
      p = {
        id: this.nextId++, team: u.team, owner: u.id, weapon: u.weapon,
        x: sx, y: sy, z: sz, vx: sin * w.speed, vy: (aimY - sy) / flight, vz: cos * w.speed,
        dmg: w.dmg * (1 + (edge - 1) * 0.5) * (u.dmgMult || 1), splash: w.splash, arc: !!w.arc, shell: !!w.shell,
        ttl: range / w.speed * 1.15
      };
      if (w.arc || w.shell) {
        // lobbed: grenades fly over walls, tank shells drop a little on the way
        var hand = w.mend ? u.radius + 0.3 : 0; // a flask is measured from the hand, so the puddle lands where it is aimed
        var dd = CC.clamp(d - hand, hand ? 1 : 2, range);
        var time = dd / w.speed;
        var landY = w.arc ? targetGround : aimY;
        p.vy = (landY - sy + 0.5 * CC.GRAVITY * time * time) / time;
        p.ttl = time + (w.arc ? 1 : 0.6);
        p.tx = u.x + Math.sin(ang) * (dd + hand); p.tz = u.z + Math.cos(ang) * (dd + hand);
      }
      this.projectiles.push(p);
    }
    u.cooldown = w.cd;
    u.aimHold = w.cd - 0.5;
    if (w.ammo) {
      u.ammo--;
      if (u.ammo <= 0) { u.weapon = u.baseWeapon; u.ammo = 0; this.emit('outOfAmmo', { unit: u.id, team: u.team }); }
    }
    this.emit('shot', { weapon: p.weapon, team: u.team, unit: u.id, x: p.x, z: p.z, y: p.y });
    return p;
  };

  // ---------------------------------------------------------------- melee

  /**
   * Who a melee strike would hit: units and bases within reach of the wielder's centre
   * (counted to the target's edge) and, for a stab or sweep, inside the cone in front.
   * A stab only ever finds enemies. Sweeps and slams find every other team too, so in
   * Boss Raid they hurt allies. Your own team is never hit.
   */
  World.prototype.meleeVictims = function (u, wkey, facing) {
    var w = CC.WEAPONS[wkey];
    var out = [];
    var self = this;
    function inCone(x, z) {
      if (w.melee === 'slam') return true;
      return Math.abs(CC.angleDiff(facing, Math.atan2(x - u.x, z - u.z))) <= w.sweep;
    }
    for (var i = 0; i < this.units.length; i++) {
      var e = this.units[i];
      if (!e.alive || e === u || e.team === u.team || this.alliedNoFire(e.team, u.team)) continue;
      if (w.melee === 'stab' && !this.hostile(u.team, e.team)) continue;
      var d = CC.dist(u.x, u.z, e.x, e.z);
      if (d - e.radius > w.range) continue;
      // big targets: aim at the nearest part of them, not their middle
      var nx = e.x, nz = e.z;
      if (d > 1e-6 && e.radius > 1) { nx = e.x - (e.x - u.x) / d * e.radius * 0.8; nz = e.z - (e.z - u.z) / d * e.radius * 0.8; }
      if (d > u.radius && !inCone(nx, nz)) continue;
      out.push(e);
    }
    this.teams.forEach(function (t) {
      if (t.id === u.team || !t.alive || t.hq.hp <= 0 || self.alliedNoFire(t.id, u.team)) return;
      if (w.melee === 'stab' && !self.hostile(u.team, t.id)) return;
      var hq = t.hq;
      if (CC.pointBoxDist(u.x, u.z, hq) > w.range) return;
      var px = CC.clamp(u.x, hq.x - hq.w / 2, hq.x + hq.w / 2), pz = CC.clamp(u.z, hq.z - hq.d / 2, hq.z + hq.d / 2);
      if (!inCone(px, pz)) return;
      out.push(hq);
    });
    if (w.melee === 'stab' && out.length > 1) {
      // the one closest in front
      out.sort(function (a, b) { return self.targetDist(u, a) - self.targetDist(u, b); });
      out.length = 1;
    }
    return out;
  };

  /** Hit everything a melee strike finds, now. A slam throws units back. */
  World.prototype.strike = function (u, wkey, facing) {
    var w = CC.WEAPONS[wkey];
    var hits = this.meleeVictims(u, wkey, facing);
    var dmg = w.dmg * (u.dmgMult || 1);
    for (var i = 0; i < hits.length; i++) {
      var h = hits[i];
      if (h.kind === 'hq') { this.damageHq(this.teams[h.team], dmg, u.team, wkey); continue; }
      this.damageUnit(h, dmg, u.team, wkey, u);
      if (w.knock && h.alive && !h.static && h.type !== 'boss') {
        var d = CC.dist(u.x, u.z, h.x, h.z) || 1;
        h.x += (h.x - u.x) / d * w.knock;
        h.z += (h.z - u.z) / d * w.knock;
        this.resolveSolids(h);
      }
    }
    u.swingT = 0.25;
    this.emit('melee', {
      kind: w.melee, weapon: wkey, unit: u.id, team: u.team, x: u.x, z: u.z, facing: facing,
      r: w.range, sweep: w.sweep || 0, hits: hits.length
    });
    return hits;
  };

  /**
   * Swing a melee weapon toward a point. A slam winds up first (see updateCombat), the rest hit at once.
   * Like ammo, a melee weapon from an armory crate breaks after its swings.
   */
  World.prototype.swing = function (u, tx, tz) {
    var w = CC.WEAPONS[u.weapon];
    var dx = tx - u.x, dz = tz - u.z;
    if (dx * dx + dz * dz > 0.0025) u.facing = Math.atan2(dx, dz);
    u.aimAt = u.facing;
    var wkey = u.weapon;
    if (w.melee === 'slam') {
      u.slam = { t: w.windup, weapon: wkey };
      this.emit('slamWindup', { unit: u.id, team: u.team, x: u.x, z: u.z, r: w.range, t: w.windup });
    } else this.strike(u, wkey, u.facing);
    u.cooldown = w.cd;
    u.aimHold = w.cd - 0.5;
    if (w.ammo) {
      u.ammo--;
      if (u.ammo <= 0 && !u.slam) { u.weapon = u.baseWeapon; u.ammo = 0; this.emit('outOfAmmo', { unit: u.id, team: u.team, broke: true }); }
    }
    return null;
  };

  /** F key: stab with your knife. */
  World.prototype.playerStab = function () {
    var u = this.playerUnit();
    if (!u) return false;
    this.input.stab = true;
    return true;
  };

  /** The nearest enemy unit within knife reach, in any direction (the AI turns to stab it). */
  World.prototype.knifeTarget = function (u) {
    var reach = CC.WEAPONS.knife.range, best = null, bestD = Infinity;
    for (var i = 0; i < this.units.length; i++) {
      var e = this.units[i];
      if (!e.alive || !this.hostile(u.team, e.team)) continue;
      var d = CC.dist(u.x, u.z, e.x, e.z) - e.radius;
      if (d <= reach && d < bestD) { best = e; bestD = d; }
    }
    return best;
  };

  /**
   * The enemy a player's stab locks on to: the closest one within reach plus a short lunge,
   * anywhere in the front half (so you need not aim exactly), or null.
   */
  World.prototype.lungeTarget = function (u) {
    var k = CC.WEAPONS.knife, best = null, bestD = Infinity;
    for (var i = 0; i < this.units.length; i++) {
      var e = this.units[i];
      if (!e.alive || e === u || !this.hostile(u.team, e.team)) continue;
      var d = CC.dist(u.x, u.z, e.x, e.z), edge = d - e.radius;
      if (edge > k.range + k.lunge) continue;
      if (d > u.radius + e.radius && Math.abs(CC.angleDiff(u.facing, Math.atan2(e.x - u.x, e.z - u.z))) > 1.75) continue;
      if (!this.lineOfSight(u.x, u.z, e.x, e.z, null)) continue;
      if (edge < bestD) { bestD = edge; best = e; }
    }
    return best;
  };

  /**
   * Knife stab in the direction the unit faces; returns what it hit. With lunge (the player's F),
   * the stab turns to the nearest enemy in front and, if it is a step away, jumps in to reach it.
   * It still hits one enemy only.
   */
  World.prototype.stab = function (u, lunge) {
    if (!u.alive || !u.knife || u.knifeCd > 0 || u.carrying || u.slam) return null;
    var k = CC.WEAPONS.knife;
    if (lunge) {
      var t = this.lungeTarget(u);
      if (t) {
        var d = CC.dist(u.x, u.z, t.x, t.z);
        u.facing = Math.atan2(t.x - u.x, t.z - u.z);
        var gap = d - t.radius - k.range * 0.6;
        if (gap > 0) {
          var step = Math.min(gap, k.lunge);
          var ox = u.x, oz = u.z;
          u.x += Math.sin(u.facing) * step; u.z += Math.cos(u.facing) * step;
          this.resolveSolids(u);
          if (this.grid.isBlocked(u.x, u.z) && !this.grid.isBlocked(ox, oz)) { u.x = ox; u.z = oz; }
          this.emit('lunge', { unit: u.id, team: u.team, fromX: ox, fromZ: oz, x: u.x, z: u.z });
        }
      }
    }
    u.knifeCd = k.cd;
    // a stab takes a moment, so the gun waits a little too
    u.cooldown = Math.max(u.cooldown, 0.25);
    return this.strike(u, 'knife', u.facing);
  };

  /** Spread multiplier for a unit's aim: AI teams aim better or worse with the difficulty. */
  World.prototype.aimSpread = function (u) {
    return this.teamOf(u.team).isPlayer ? 1 : this.difficulty.aim;
  };

  /** Share of a target's motion the unit aims ahead for: the player's squad aims like Normal AI. */
  World.prototype.leadFor = function (u) {
    var d = this.teamOf(u.team).isPlayer ? CC.DIFFICULTY.normal : this.difficulty;
    return d.lead == null ? 0.45 : d.lead;
  };

  /** Every HQ has a small gun on its roof that shoots the nearest enemy in range. */
  World.prototype.updateHqGun = function (team, dt) {
    var hq = team.hq;
    if (!team.alive || hq.hp <= 0) return;
    if (hq.cooldown > 0) { hq.cooldown -= dt; return; }
    var w = CC.WEAPONS.hqGun;
    var best = null, bestD = Math.min(w.range, this.sight() + 2);
    for (var i = 0; i < this.units.length; i++) {
      var e = this.units[i];
      if (!e.alive || !this.hostile(team.id, e.team)) continue;
      var d = CC.dist(hq.x, hq.z, e.x, e.z);
      if (d < bestD && this.lineOfSight(hq.x, hq.z, e.x, e.z, hq)) { bestD = d; best = e; }
    }
    if (!best) { hq.cooldown = 0.25; return; }
    if (this.raid && this.allyInLine({ x: hq.x, z: hq.z, team: team.id, weapon: 'hqGun' }, best.x, best.z)) { hq.cooldown = 0.25; return; }
    var dx = best.x - hq.x, dz = best.z - hq.z, len = Math.sqrt(dx * dx + dz * dz) || 1;
    var ang = Math.atan2(dx, dz) + (this.rng.next() - 0.5) * 2 * w.spread * this.weatherSpread();
    hq.aim = Math.atan2(dx, dz);
    var sx = hq.x + dx / len * 0.6, sz = hq.z + dz / len * 0.6;
    this.projectiles.push({
      id: this.nextId++, team: team.id, owner: null, weapon: 'hqGun', fromHq: true,
      x: sx, y: 3.4, z: sz, vx: Math.sin(ang) * w.speed, vy: (CC.heightAt(best.x, best.z) + 1 - 3.4) / (bestD / w.speed), vz: Math.cos(ang) * w.speed,
      dmg: w.dmg, splash: 0, arc: false, ttl: w.range / w.speed * 1.2
    });
    hq.cooldown = w.cd;
    this.emit('shot', { weapon: 'hqGun', team: team.id, x: sx, z: sz, y: 3.4 });
  };

  World.prototype.updateCombat = function (u, dt) {
    if (u.cooldown > 0) u.cooldown -= dt;
    if (u.flash > 0) u.flash -= dt;
    if (u.knifeCd > 0) u.knifeCd -= dt;
    if (u.swingT > 0) u.swingT -= dt;
    if (u.slam) {
      // the slam hammer comes down after its wind-up
      u.slam.t -= dt;
      if (u.slam.t <= 0) {
        var sw = u.slam.weapon;
        u.slam = null;
        this.strike(u, sw, u.facing);
        if (CC.WEAPONS[u.weapon].ammo && u.ammo <= 0) { u.weapon = u.baseWeapon; u.ammo = 0; this.emit('outOfAmmo', { unit: u.id, team: u.team, broke: true }); }
      }
      return;
    }
    if (this.isPlayerControlled(u)) {
      // auto aim: while you are not clicking, your gun turns to the closest enemy and fires on its own
      if (this.autoAim && !this.input.fire) {
        this.autoFire(u, dt);
        if (this.input.stab) { this.input.stab = false; this.stab(u, true); }
        return;
      }
      u.autoTarget = null;
      var aimDx = this.input.aimX - u.x, aimDz = this.input.aimZ - u.z;
      if (aimDx * aimDx + aimDz * aimDz > 0.04) u.facing = Math.atan2(aimDx, aimDz);
      if (this.input.stab) { this.input.stab = false; this.stab(u, true); }
      if (this.input.fire && !u.carrying && u.cooldown <= 0) this.fireAt(u, this.input.aimX, this.input.aimZ);
      return;
    }
    if (u.carrying) { u.target = null; return; }
    var w = CC.WEAPONS[u.weapon];
    // anything hostile right next to an infantry unit gets the knife (never an ally: a stab only finds enemies)
    if (u.knife && u.knifeCd <= 0 && !w.melee) {
      var close = this.knifeTarget(u);
      if (close) {
        u.facing = Math.atan2(close.x - u.x, close.z - u.z);
        this.stab(u);
        return;
      }
    }
    u.scanT -= dt;
    if (u.scanT <= 0 || !this.targetAlive(u.target)) {
      u.scanT = 0.2 + this.rng.next() * 0.1;
      u.target = this.findTarget(u);
    }
    var t = u.target;
    if (!t) return;
    if (!this.canHit(u, t, w.range)) { u.target = null; return; }
    // a friend who has been healed since the last look needs no flask
    if (w.mend && t.team != null && !this.hostile(u.team, t.team) && !this.needsMending(u.team, t)) { u.target = null; return; }
    var want = t === u ? u.facing : Math.atan2(t.x - u.x, t.z - u.z);
    u.facing += CC.angleDiff(u.facing, want) * Math.min(1, dt * 14);
    if (u.cooldown <= 0) {
      // lead moving targets only part of the way, so a unit that keeps moving or changes direction can dodge
      var lead = t.kind === 'hq' ? 0 : Math.min(0.6, CC.dist(u.x, u.z, t.x, t.z) / w.speed) * this.leadFor(u);
      var tx = t.x + (t.vx || 0) * lead, tz = t.z + (t.vz || 0) * lead;
      if (t.kind === 'hq') {
        // aim at the nearest face of the building
        tx = CC.clamp(u.x, t.x - t.w / 2 + 0.3, t.x + t.w / 2 - 0.3);
        tz = CC.clamp(u.z, t.z - t.d / 2 + 0.3, t.z + t.d / 2 - 0.3);
      }
      if (this.raid && u.team !== CC.BOSS_TEAM && this.allyInLine(u, tx, tz)) {
        // hold fire and let the AI find a clear angle
        u.blockedT = this.time;
        u.cooldown = 0.15;
        return;
      }
      this.fireAt(u, tx, tz);
    }
  };

  /**
   * src: the unit that dealt the damage, or its id (for a shot), if any: it gets the credit for a knockout.
   * drip: a puddle wearing the unit down, which does not count as a hit on a crate carrier.
   */
  World.prototype.damageUnit = function (u, amount, byTeam, weapon, src, drip) {
    if (!u.alive) return;
    if (weapon) amount *= CC.damageMult(weapon, u.armor);
    if (this.raid && byTeam != null && byTeam !== u.team) {
      if (u.team === CC.BOSS_TEAM) {
        if (this.teams[byTeam]) this.teams[byTeam].stats.bossDmg += Math.min(amount, u.hp);
        if (u.type === 'boss' && CC.Boss) CC.Boss.noteHurt(this, byTeam, amount, src);
      }
      else if (byTeam !== CC.BOSS_TEAM) this.friendlyFire(byTeam, u.team, Math.min(amount, u.hp));
    }
    u.hp -= amount;
    u.hurtT = this.time;
    u.flash = 0.15;
    if (u.hp <= 0) { this.killUnit(u, byTeam, src); return; }
    // an AI crate carrier that keeps getting hit drops the crate and fights back (see AI.carrierHit)
    if (u.carrying && !drip && CC.AI && !this.noAI && byTeam != null && this.hostile(u.team, byTeam) && !this.isPlayerControlled(u)) CC.AI.carrierHit(this, u, amount);
  };

  World.prototype.damageHq = function (team, amount, byTeam, weapon) {
    var hq = team.hq;
    if (hq.hp <= 0 || !team.alive) return;
    if (team.shieldT > 0) { this.emit('shieldHit', { team: team.id, x: hq.x, z: hq.z }); return; } // Endless War: just back up
    if (weapon) amount *= CC.damageMult(weapon, 'structure');
    if (this.raid && byTeam != null && byTeam !== CC.BOSS_TEAM && byTeam !== team.id) this.friendlyFire(byTeam, team.id, Math.min(amount, hq.hp));
    hq.hp -= amount;
    hq.hurtT = this.time;
    this.emit('hqHit', { team: team.id, by: byTeam });
    // Endless War: a base under attack calls backup now and then instead of at set marks
    if (this.endless) { if (hq.hp > 0 && team.backupCd <= 0) this.callEndlessBackup(team); }
    // each quarter of health lost calls backup once; repairs never re-arm it
    else while (hq.hp > 0 && team.backupsCalled < CC.BASE_BACKUP.at.length && hq.hp <= hq.maxHp * CC.BASE_BACKUP.at[team.backupsCalled]) this.callBaseBackup(team);
    if (hq.hp <= 0) {
      hq.hp = 0;
      if (byTeam != null) { this.teamOf(byTeam).stats.kills++; this.teamOf(byTeam).stats.basesDown++; }
      if (this.endless) team.downT = CC.ENDLESS.downTime;
      this.emit('hqDestroyed', { team: team.id, by: byTeam, x: hq.x, z: hq.z, endless: this.endless });
    }
  };

  /** A base that has lost another quarter of its health calls backup: fresh troopers at the base. */
  World.prototype.callBaseBackup = function (team) {
    team.backupsCalled++;
    var ids = [];
    // backup arrives seasoned, so it can stand up to veterans: rank 1 at 75% and 50%, rank 2 at 25%
    var rank = CC.BASE_BACKUP.ranks[team.backupsCalled - 1];
    for (var i = 0; i < CC.BASE_BACKUP.units.length; i++) {
      var b = this.spawnAtBase(team, CC.BASE_BACKUP.units[i]);
      this.setRank(b, rank);
      ids.push(b.id);
    }
    this.emit('baseBackup', { team: team.id, units: ids, rank: rank, x: team.hq.x, z: team.hq.z, left: Math.round(CC.BASE_BACKUP.at[team.backupsCalled - 1] * 100) });
  };

  /** Endless War: units a team may still add before it reaches the cap. */
  World.prototype.roomFor = function (team) {
    return this.endless ? Math.max(0, CC.ENDLESS.unitCap - this.teamUnits(team.id, true).length) : Infinity;
  };

  /** Endless War: a base under attack sends out fresh troopers, at most every backupCd seconds. */
  World.prototype.callEndlessBackup = function (team) {
    team.backupCd = CC.ENDLESS.backupCd;
    var n = Math.min(CC.ENDLESS.backup.length, this.roomFor(team)), ids = [];
    // the same ranks as in a normal match: rank 2 once the base is at a quarter or less, rank 1 otherwise
    var rank = team.hq.hp <= team.hq.maxHp * CC.BASE_BACKUP.at[CC.BASE_BACKUP.at.length - 1] ? CC.BASE_BACKUP.ranks[CC.BASE_BACKUP.ranks.length - 1] : CC.BASE_BACKUP.ranks[0];
    for (var i = 0; i < n; i++) {
      var b = this.spawnAtBase(team, CC.ENDLESS.backup[i]);
      this.setRank(b, rank);
      ids.push(b.id);
    }
    if (ids.length) this.emit('baseBackup', { team: team.id, units: ids, rank: rank, x: team.hq.x, z: team.hq.z, left: Math.round(team.hq.hp / team.hq.maxHp * 100) });
  };

  /** Endless War: count down knocked-out bases and bring them back at full health. */
  World.prototype.updateEndlessBases = function (dt) {
    for (var i = 0; i < this.teams.length; i++) {
      var t = this.teams[i];
      if (t.backupCd > 0) t.backupCd -= dt;
      if (t.shieldT > 0) t.shieldT = Math.max(0, t.shieldT - dt);
      if (t.hq.hp > 0 || t.downT <= 0) continue;
      t.downT -= dt;
      if (t.downT <= 0) {
        t.downT = 0;
        t.hq.hp = t.hq.maxHp;
        t.backupsCalled = 0;
        t.shieldT = CC.ENDLESS.shield;
        this.emit('hqOnline', { team: t.id, x: t.hq.x, z: t.hq.z });
        this.callEndlessBackup(t);
      }
    }
  };

  World.prototype.killUnit = function (u, byTeam, src) {
    if (!u.alive) return;
    u.alive = false;
    if (u.static) this.routes = null;
    u.hp = 0;
    if (u.carrying) {
      var c = u.carrying;
      u.carrying = null;
      this.placeOnGround(c, u.x, u.z);
    }
    this.teamOf(u.team).stats.lost++;
    if (byTeam != null && byTeam !== u.team) {
      var killer = this.teamOf(byTeam);
      if (this.raid && byTeam !== CC.BOSS_TEAM && u.team !== CC.BOSS_TEAM) {
        killer.stats.allyKills++;
        this.ff.kills++;
        this.emit('allyKill', { team: byTeam, victim: u.team, unitType: u.type, x: u.x, z: u.z });
      } else {
        killer.stats.kills++;
        this.creditKill(src, byTeam);
      }
    }
    this.emit('death', { unit: u.id, team: u.team, unitType: u.type, x: u.x, z: u.z, by: byTeam });
    if (u.type === 'boss') this.emit('bossDown', { by: byTeam, x: u.x, z: u.z });
  };

  /**
   * Squad veterans: the unit that knocked out an enemy unit counts it, and ranks up at 2, 5 and 10.
   * Each rank adds CC.VETERAN.bonus of its starting health (and heals that much) and of its damage.
   * A shot whose shooter has died credits nobody.
   */
  World.prototype.creditKill = function (src, byTeam) {
    var s = typeof src === 'number' ? this.unitById(src) : src;
    if (!s || !s.alive || s.team !== byTeam || !CC.canRankUp(s.type)) return;
    s.kills++;
    var r = CC.rankFor(s.kills);
    if (r <= s.rank) return;
    this.setRank(s, r);
    this.emit('promoted', { unit: s.id, team: s.team, unitType: s.type, rank: r, x: s.x, z: s.z });
  };

  /** Give a unit a rank: more health (healed by the same amount) and harder hits. Its knockouts count from that rank on. */
  World.prototype.setRank = function (u, r) {
    if (!CC.canRankUp(u.type) || r <= u.rank) return;
    var gain = (r - u.rank) * CC.VETERAN.bonus * u.baseHp;
    u.rank = r;
    u.maxHp += gain;
    u.hp = Math.min(u.maxHp, u.hp + gain);
    u.dmgMult = 1 + r * CC.VETERAN.bonus;
    u.kills = Math.max(u.kills, r > 0 ? CC.VETERAN.kills[r - 1] : 0);
  };

  /** Boss Raid bookkeeping: one allied team hurt another. */
  World.prototype.friendlyFire = function (byTeam, victim, amount) {
    this.ff.hits++;
    this.ff.dmg += amount;
    if (this.teams[byTeam]) this.teams[byTeam].stats.allyHurt += amount;
    if (this.time - (this.lastFfEvent || -99) > 3) {
      this.lastFfEvent = this.time;
      this.emit('friendlyFire', { team: byTeam, victim: victim });
    }
  };

  /** Everyone healing acid at (x, z) touches: friends of the team are healed, enemies burnt. */
  World.prototype.acidTouch = function (p, x, z, heal, burn) {
    for (var i = 0; i < this.units.length; i++) {
      var u = this.units[i];
      if (!u.alive || CC.dist(x, z, u.x, u.z) - u.radius > CC.ACID.r) continue;
      if (this.hostile(p.team, u.team)) this.damageUnit(u, burn, p.team, 'flask', p.owner);
      else u.hp = Math.min(u.maxHp, u.hp + heal);
    }
  };

  /** A medic's flask bursts: a splash at once, and a puddle that goes on healing and burning. */
  World.prototype.spillAcid = function (p, x, z) {
    var A = CC.ACID, power = p.dmg / CC.WEAPONS.flask.dmg; // high ground and a veteran's rank make it stronger
    this.acidTouch(p, x, z, A.splashHeal * power, A.splashBurn * power);
    this.acid.push({ id: this.nextId++, team: p.team, owner: p.owner, x: x, z: z, r: A.r, t: A.secs, power: power });
    this.emit('acid', { team: p.team, x: x, z: z, y: CC.heightAt(x, z), r: A.r });
  };

  /** Puddles dry up, and every pulse each unit standing in one feels the strongest that heals it and the strongest that burns it. */
  World.prototype.updateAcid = function (dt) {
    var A = CC.ACID;
    if (!this.acid.length) { this.acidT = A.pulse; return; }
    this.acidT -= dt;
    if (this.acidT <= 0) {
      this.acidT += A.pulse;
      for (var i = 0; i < this.units.length; i++) {
        var u = this.units[i], mend = 0, sting = null;
        for (var k = 0; k < this.acid.length; k++) {
          var a = this.acid[k];
          if (CC.dist(u.x, u.z, a.x, a.z) - u.radius > a.r) continue;
          if (!this.hostile(a.team, u.team)) mend = Math.max(mend, a.power);
          else if (!sting || a.power > sting.power) sting = a;
        }
        if (mend && u.alive) u.hp = Math.min(u.maxHp, u.hp + A.heal * mend);
        if (sting) this.damageUnit(u, A.burn * sting.power, sting.team, 'flask', sting.owner, true);
      }
    }
    this.acid = this.acid.filter(function (a) { a.t -= dt; return a.t > 0; });
  };

  World.prototype.explode = function (p, x, z) {
    if (CC.WEAPONS[p.weapon].mend) { this.spillAcid(p, x, z); return; }
    var r = p.splash;
    for (var i = 0; i < this.units.length; i++) {
      var u = this.units[i];
      if (!u.alive || u.team === p.team || this.alliedNoFire(u.team, p.team)) continue;
      var d = CC.dist(x, z, u.x, u.z) - u.radius;
      if (d <= r) this.damageUnit(u, p.dmg * (1 - 0.5 * CC.clamp(d / r, 0, 1)), p.team, p.weapon, p.owner);
    }
    for (var t = 0; t < this.teams.length; t++) {
      var team = this.teams[t];
      if (team.id === p.team || !team.alive || this.alliedNoFire(team.id, p.team)) continue;
      var hd = CC.pointBoxDist(x, z, team.hq);
      if (hd <= r) this.damageHq(team, p.dmg * (1 - 0.5 * CC.clamp(hd / r, 0, 1)), p.team, p.weapon);
    }
    this.emit('explosion', { x: x, z: z, y: CC.heightAt(x, z), r: r, weapon: p.weapon });
  };

  World.prototype.updateProjectiles = function (dt) {
    var keep = [];
    for (var i = 0; i < this.projectiles.length; i++) {
      var p = this.projectiles[i];
      var speed = Math.sqrt(p.vx * p.vx + p.vz * p.vz + p.vy * p.vy);
      var steps = Math.max(1, Math.ceil(speed * dt / 0.25));
      var sub = dt / steps;
      var dead = false;
      for (var s = 0; s < steps && !dead; s++) {
        p.x += p.vx * sub; p.y += p.vy * sub; p.z += p.vz * sub;
        if (p.arc || p.shell) p.vy -= CC.GRAVITY * sub;
        p.ttl -= sub;
        var floor = CC.heightAt(p.x, p.z);
        if (p.arc) {
          if (p.y <= floor + 0.05) { p.y = floor; this.explode(p, p.x, p.z); dead = true; }
          else if (p.ttl <= 0) dead = true;
          continue;
        }
        // hills soak up low shots
        if (p.y < floor) {
          p.y = floor;
          if (p.splash > 0) this.explode(p, p.x, p.z);
          else this.emit('impact', { x: p.x, z: p.z, y: p.y });
          dead = true;
          break;
        }
        // walls and buildings
        for (var k = 0; k < this.solids.length && !dead; k++) {
          var b = this.solids[k];
          if (b.kind === 'hq' && (b.hp <= 0 || b.team === p.team || this.alliedNoFire(b.team, p.team))) continue;
          if (p.y > CC.solidTop(b) || !CC.pointInBox(p.x, p.z, b, 0.02)) continue;
          if (b.kind === 'hq' && b.team !== p.team) {
            if (p.splash > 0) this.explode(p, p.x, p.z);
            else { this.damageHq(this.teams[b.team], p.dmg, p.team, p.weapon); this.emit('impact', { x: p.x, z: p.z, y: p.y }); }
          } else if (p.splash > 0) {
            this.explode(p, p.x, p.z);
          } else {
            this.emit('impact', { x: p.x, z: p.z, y: p.y });
          }
          dead = true;
        }
        // units
        for (var j = 0; j < this.units.length && !dead; j++) {
          var u = this.units[j];
          if (!u.alive || u.team === p.team || this.alliedNoFire(u.team, p.team)) continue;
          var ug = CC.heightAt(u.x, u.z);
          if (p.y > ug + u.height + 0.2 || p.y < ug - 0.3) continue;
          var hr = u.radius + 0.1;
          var dx = u.x - p.x, dz = u.z - p.z;
          if (dx * dx + dz * dz > hr * hr) continue;
          if (p.splash > 0) this.explode(p, p.x, p.z);
          else { this.damageUnit(u, p.dmg, p.team, p.weapon, p.owner); this.emit('impact', { x: p.x, z: p.z, y: p.y }); }
          dead = true;
        }
        if (!dead && p.ttl <= 0) {
          if (p.splash > 0) this.explode(p, p.x, p.z);
          dead = true;
        }
        if (!dead && (Math.abs(p.x) > CC.WORLD.half + 2 || Math.abs(p.z) > CC.WORLD.half + 2)) dead = true;
      }
      if (!dead) keep.push(p);
    }
    this.projectiles = keep;
  };

  // ---------------------------------------------------------------- player

  World.prototype.setInput = function (inp) {
    for (var k in inp) if (Object.prototype.hasOwnProperty.call(inp, k)) this.input[k] = inp[k];
  };

  /** E key: drop what you carry, or pick something up. */
  World.prototype.playerToggleCarry = function () {
    var u = this.playerUnit();
    if (!u) return false;
    if (u.carrying) return this.tryDrop(u);
    if (!u.canCarry) { this.emit('notice', { text: CC.UNIT_TYPES[u.type].name + 's cannot carry crates' }); return false; }
    var ok = this.tryPickup(u);
    if (!ok) this.emit('notice', { text: 'No crate in reach' });
    return ok;
  };

  World.prototype.playerBuild = function () {
    var u = this.playerUnit();
    if (!u) return null;
    if (u.carrying && this.padAt(u.x, u.z) === this.teams[u.team].pad) this.tryDrop(u);
    var r = this.tryBuild(u);
    if (!r.ok) this.emit('notice', { text: r.reason });
    return r;
  };

  /** Tab: take control of the next unit in your squad. */
  World.prototype.cyclePlayerUnit = function () {
    if (this.spectator) return null;
    var mine = this.teamUnits(0, true);
    if (!mine.length) return null;
    var idx = -1;
    for (var i = 0; i < mine.length; i++) if (mine[i].id === this.playerUnitId) idx = i;
    var next = mine[(idx + 1) % mine.length];
    this.takeControl(next);
    return next;
  };

  World.prototype.takeControl = function (u) {
    var old = this.playerUnit();
    if (old && old !== u) { old.role = null; old.moveTo = null; }
    this.playerUnitId = u.id;
    u.moveTo = null; u.path = null; u.target = null;
    this.emit('switched', { unit: u.id });
  };

  /**
   * Why the team cannot build this recipe right now ('Squad is full', no turret room,
   * nobody to carry the weapon), or null when it can.
   */
  World.prototype.buildBlocked = function (team, n) {
    var recipe = CC.RECIPES[n];
    if (!recipe) return 'No such recipe';
    var self = this;
    if (recipe.kind === 'weapon') {
      var holder = this.teamUnits(team.id, true).some(function (u) { return u.canCarry && u.weapon === u.baseWeapon && !self.isPlayerControlled(u); });
      return holder ? null : 'Nobody free to take the ' + recipe.name;
    }
    if (recipe.unit === 'turret') {
      var free = team.turretSlots.some(function (sl) { return !sl.used || !sl.used.alive; });
      return free ? null : 'No room for another turret';
    }
    if (this.teamUnits(team.id, true).length >= CC.MOBILE_CAP) return 'Squad is full (' + CC.MOBILE_CAP + ')';
    return null;
  };

  /**
   * Who on a team would take a Rocket Launcher built with nobody on the pad: the closest carrier
   * with empty hands, else the closest one already holding rockets (a refill). Never you.
   */
  World.prototype.weaponTaker = function (team) {
    var self = this, best = null, bd = Infinity;
    this.teamUnits(team.id, true).forEach(function (u) {
      if (!u.canCarry || self.isPlayerControlled(u)) return;
      if (u.weapon !== u.baseWeapon && u.weapon !== CC.RECIPES[1].weapon) return;
      var d = CC.dist(u.x, u.z, team.pad.x, team.pad.z) + (u.weapon === u.baseWeapon ? 0 : 1000);
      if (d < bd) { bd = d; best = u; }
    });
    return best;
  };

  /**
   * A full pad builds at once, with nobody needing to walk over. It makes the first thing on your
   * build list (or the AI's pick), else the biggest thing the team has room for. A weapon goes to the
   * closest free squadmate. Only when nothing at all fits does the stack wait.
   */
  World.prototype.popFullPad = function (team) {
    var pad = team.pad;
    if (!team.alive || pad.crates.length < CC.MAX_STACK || team.buildCd > 0) return null;
    var tries = [];
    if (team.isPlayer && !this.autoPlayer) { if (team.buildQueue.length) tries.push(team.buildQueue[0]); }
    else if (team.brain && team.brain.targetSize) tries.push(team.brain.targetSize);
    for (var n = CC.MAX_STACK; n >= 1; n--) tries.push(n);
    for (var i = 0; i < tries.length; i++) {
      var k = tries[i];
      if (!CC.RECIPES[k] || CC.costOf(k) > pad.crates.length) continue;
      var weapon = CC.RECIPES[k].kind === 'weapon';
      if (!weapon && this.buildBlocked(team, k)) continue;
      var holder = weapon ? this.weaponTaker(team) : null;
      if (weapon && !holder) continue;
      return this.buildStack(team, k, holder, true);
    }
    return null;
  };

  CC.QUEUE_MAX = 6;

  /** Number keys: add a build (a CC.RECIPES key) to the end of your queue. A squadmate builds it once the pad has the crates for it. */
  World.prototype.queueBuild = function (n) {
    var team = this.teams[0];
    if (this.spectator || !team.alive || !CC.RECIPES[n]) return false;
    if (team.buildQueue.length >= CC.QUEUE_MAX) { this.emit('notice', { text: 'Build list is full (' + CC.QUEUE_MAX + ')' }); return false; }
    team.buildQueue.push(n);
    this.emit('queue', { team: 0, queue: team.buildQueue.slice(), added: n });
    return true;
  };

  /** Take a build off your queue: the first (~ key), or the one at place i (a click on it). */
  World.prototype.unqueueBuild = function (i) {
    var team = this.teams[0];
    i = i || 0;
    if (this.spectator || !team.alive || !(i in team.buildQueue)) return false;
    var n = team.buildQueue.splice(i, 1)[0];
    this.emit('queue', { team: 0, queue: team.buildQueue.slice(), removed: n });
    return true;
  };

  World.prototype.setSquadOrder = function (order) {
    if (this.spectator || CC.ORDERS.indexOf(order) < 0) return false;
    if (this.sides && !this.teams[0].alive) { this.emit('notice', { text: 'Your squad fights for your ally now' }); return false; }
    this.teams[0].squadOrder = order;
    this.emit('order', { order: order });
    return true;
  };

  // ---------------------------------------------------------------- teams

  World.prototype.eliminate = function (team, byTeam) {
    if (!team.alive) return;
    team.alive = false;
    if (this.raid) this.fightOn(team);
    else if (this.sides && this.joinAlly(team)) { /* its units fight on with the ally */ }
    else {
      for (var i = 0; i < this.units.length; i++) {
        var u = this.units[i];
        if (u.alive && u.team === team.id) this.killUnit(u, byTeam);
      }
    }
    var pad = team.pad;
    for (var k = 0; k < pad.crates.length; k++) {
      var a = (k / Math.max(1, pad.crates.length)) * Math.PI * 2;
      this.placeOnGround(pad.crates[k], pad.x + Math.cos(a) * 1.6, pad.z + Math.sin(a) * 1.6);
    }
    pad.crates.length = 0;
    this.emit('eliminated', { team: team.id });
  };

  /**
   * Boss Raid: a team whose base falls is out of the building game (no pad, no backup troopers),
   * but its units fight on beside the allies until the boss falls or every base does.
   */
  World.prototype.fightOn = function (team) {
    if (team.brain) {
      team.brain.mode = 'attack';
      team.brain.wave = 'go';
      team.brain.attackTeam = CC.BOSS_TEAM;
    }
    for (var i = 0; i < this.units.length; i++) {
      var u = this.units[i];
      if (!u.alive || u.team !== team.id || u.static) continue;
      if (u.carrying) { var c = u.carrying; u.carrying = null; c.carrier = null; this.placeOnGround(c, u.x, u.z); }
      if (u.role !== 'follow') u.role = 'attack';
    }
  };

  /** 2 vs 2: a team whose base falls hands its units to a standing ally. Your own unit stays under your control. */
  World.prototype.joinAlly = function (team) {
    var self = this;
    var ally = this.teams.filter(function (t) { return t.alive && t.id !== team.id && !self.hostile(t.id, team.id); })[0];
    if (!ally) return false;
    for (var i = 0; i < this.units.length; i++) {
      var u = this.units[i];
      if (!u.alive || u.team !== team.id) continue;
      if (u.static) { this.killUnit(u, null); continue; }
      if (u.carrying) { var c = u.carrying; u.carrying = null; c.carrier = null; this.placeOnGround(c, u.x, u.z); }
      if (this.isPlayerControlled(u)) continue;
      u.team = ally.id; u.role = null; u.target = null;
    }
    this.emit('joinAlly', { team: team.id, ally: ally.id });
    return true;
  };

  World.prototype.checkTeams = function () {
    for (var i = 0; i < this.teams.length; i++) {
      var t = this.teams[i];
      if (!t.alive) continue;
      if (t.hq.hp <= 0 && !this.endless) { this.eliminate(t, null); continue; }
      if (this.teamUnits(t.id, true).length === 0) {
        // squad wiped out: the HQ sends a backup trooper right away if its backup is ready;
        // otherwise the team waits for the slow trickle. Only a destroyed HQ knocks a team out.
        if (t.reinforceCd <= 0) {
          var u = this.spawnAtBase(t, 'trooper');
          t.reinforceCd = CC.REINFORCE_COOLDOWN;
          t.reinforceT = 0;
          this.emit('reinforce', { team: t.id, unit: u.id });
        }
      }
    }
    if (this.endless) return; // Endless War never ends by itself
    if (this.raid) {
      // the raid is won when the boss falls and lost only when every base has fallen;
      // a team without a base fights on with the units it has left
      var bossDown = this.boss && !this.boss.alive;
      var anyLeft = this.teams.some(function (t) { return t.alive; });
      if (bossDown) this.raidResult = 'win';
      else if (!anyLeft) this.raidResult = 'lose';
      if (this.raidResult) this.result = this.spectator ? 'over' : this.raidResult;
    } else if (this.sides) {
      // 2 vs 2: a side wins when both enemy bases have fallen
      var sides = this.sides, alive = {};
      this.teams.forEach(function (t) { if (t.alive) alive[sides[t.id]] = true; });
      var left = Object.keys(alive);
      if (left.length <= 1) {
        this.winnerSide = left.length ? +left[0] : null;
        var first = this.teams.filter(function (t) { return t.alive; })[0];
        this.winner = first ? first.id : null;
        this.result = this.spectator ? 'over' : (this.winnerSide === sides[0] ? 'win' : 'lose');
      }
    } else if (this.spectator) {
      var standing = this.teams.filter(function (t) { return t.alive; });
      if (standing.length <= 1) { this.result = 'over'; this.winner = standing.length ? standing[0].id : null; }
    } else if (!this.teams[0].alive) this.result = 'lose';
    else {
      var others = 0;
      for (var j = 1; j < this.teams.length; j++) if (this.teams[j].alive) others++;
      if (others === 0) this.result = 'win';
    }
    if (this.result) this.emit('gameOver', { result: this.result, winner: this.winner, raid: this.raidResult });
  };

  /** A team with only a few units left gets a free trooper from its HQ every so often. */
  World.prototype.updateReinforcements = function (team, dt) {
    if (!team.alive) return;
    if (team.reinforceCd > 0) team.reinforceCd -= dt;
    if (this.teamUnits(team.id, true).length < CC.REINFORCE_BELOW) {
      team.reinforceT += dt;
      if (team.reinforceT >= CC.REINFORCE_DELAY) {
        var u = this.spawnAtBase(team, 'trooper');
        team.reinforceT = 0;
        this.emit('reinforce', { team: team.id, unit: u.id });
      }
    } else team.reinforceT = 0;
  };

  /** Is this unit healing right now, by resting at its base or standing in a friendly puddle of healing acid? */
  World.prototype.isHealing = function (u) {
    return this.isResting(u) || u.alive && u.hp < u.maxHp && this.acidAt(u.team, u.x, u.z, u.radius) > 0;
  };

  /** Units rest near their own standing base: hurt, and not hit for a moment. They heal slowly. */
  World.prototype.isResting = function (u) {
    if (!u.alive || u.hp >= u.maxHp || this.time - u.hurtT < CC.BASE_HEAL_DELAY || u.team === CC.BOSS_TEAM) return false;
    var hq = this.teams[u.team].hq;
    return hq.hp > 0 && CC.dist(u.x, u.z, hq.x, hq.z) <= CC.BASE_HEAL_RADIUS;
  };

  World.prototype.updateBaseHealing = function (dt) {
    for (var i = 0; i < this.units.length; i++) {
      var u = this.units[i];
      if (this.isResting(u)) u.hp = Math.min(u.maxHp, u.hp + CC.BASE_HEAL * dt);
    }
  };

  // ---------------------------------------------------------------- tick

  World.prototype.update = function (dt) {
    if (this.result) return;
    this.time += dt;
    this.updateCrates(dt);
    if (this.disaster && CC.Disaster) CC.Disaster.update(this, dt);
    if (CC.AI && !this.noAI) CC.AI.update(this, dt);
    if (this.raid && CC.Boss && !this.noAI) CC.Boss.update(this, dt);
    var i, u;
    for (i = 0; i < this.units.length; i++) {
      u = this.units[i];
      if (!u.alive) continue;
      if (u.type === 'boss') CC.Boss.move(this, u, dt); else this.moveUnit(u, dt);
    }
    this.separate();
    for (i = 0; i < this.units.length; i++) {
      u = this.units[i];
      if (!u.alive) continue;
      // units shoving past the boss must not push it into a wall or base either
      if (u.type === 'boss') { if (!(u.jumpY > 0)) CC.Boss.resolve(this, u); } else this.resolveSolids(u);
    }
    for (i = 0; i < this.units.length; i++) {
      u = this.units[i];
      if (u.alive && u.type !== 'boss') this.updateCombat(u, dt);
    }
    for (i = 0; i < this.teams.length; i++) this.updateHqGun(this.teams[i], dt);
    this.updateProjectiles(dt);
    this.updateAcid(dt);
    for (i = 0; i < this.teams.length; i++) {
      if (this.teams[i].buildCd > 0) this.teams[i].buildCd -= dt;
      this.popFullPad(this.teams[i]);
      this.updateReinforcements(this.teams[i], dt);
    }
    this.updateBaseHealing(dt);
    if (this.endless) this.updateEndlessBases(dt);
    if (this.spectator && !this.raid && !this.endless && this.time >= CC.OVERTIME) {
      if (!this.overtime) { this.overtime = true; this.emit('overtime', {}); }
      for (i = 0; i < this.teams.length; i++) {
        var worn = this.teams[i];
        if (!worn.alive || worn.hq.hp <= 0) continue; // already knocked out this tick
        worn.hq.hp -= CC.OVERTIME_DECAY * dt;
        if (worn.hq.hp <= 0) { worn.hq.hp = 0; this.emit('hqDestroyed', { team: worn.id, by: null, x: worn.hq.x, z: worn.hq.z, crumbled: true }); }
      }
    }

    var last = this.unitById(this.playerUnitId);
    this.units = this.units.filter(function (x) { return x.alive; });
    if (!this.spectator && (this.teams[0].alive || this.raid) && !this.playerUnit()) {
      var mine = this.teamUnits(0, true);
      if (mine.length) {
        mine.sort(function (a, b) {
          return (last ? CC.dist(a.x, a.z, last.x, last.z) - CC.dist(b.x, b.z, last.x, last.z) : 0);
        });
        this.takeControl(mine[0]);
      }
    }
    this.checkTeams();
  };

  CC.World = World;
})(typeof globalThis !== 'undefined' ? globalThis : this);
