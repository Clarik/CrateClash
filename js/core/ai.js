/*
 * Crate Clash - team brains for the AI teams and for your own squadmates.
 *
 * Team level (every THINK seconds): size up every army, decide whether to build up, defend or
 * attack, pick the weakest target, choose what to build to counter the enemy, and call off an
 * attack that is going badly.
 * Unit level (every few tenths of a second): gather, build, defend, follow or attack; on top of
 * that every unit dodges incoming grenades and shells, falls back to base to heal when badly hurt,
 * and picks firing spots on high ground or behind cover. Medics stay behind the fighters and go to whoever is hurt.
 */
(function (root) {
  'use strict';
  var CC = root.CC || (root.CC = {});

  var THINK = 0.3;     // team decisions

  /**
   * Strategies (team personalities). Each changes when a team attacks, what it builds, how much it
   * gathers and steals. edge: power advantage wanted before attacking; first: delay before the first
   * attack (x difficulty); minWave: units needed for a wave; gather: share of carriers on crate duty;
   * bias: build score multipliers by stack size; flank: attack from the side and pick on hurt bases.
   */
  var STYLES = {
    balanced: { key: 'balanced', name: 'Balanced', edge: 1, steal: 1, turret: 1, minWave: 4, first: 1, gather: 0.6, bias: {},
      about: 'a bit of everything' },
    rusher: { key: 'rusher', name: 'Rusher', edge: 0.85, steal: 1.4, turret: 0.5, minWave: 3, first: 0.65, gather: 0.5, bias: { 2: 1.4, 3: 1.1, 6: 0.6 },
      about: 'attacks early and often with cheap troopers' },
    turtle: { key: 'turtle', name: 'Turtle', edge: 1.3, steal: 0.6, turret: 2.2, minWave: 6, first: 1.4, gather: 0.6, bias: { 4: 1.2, 5: 1.3, 6: 1.1 },
      about: 'digs in behind turrets, then hits hard' },
    hoarder: { key: 'hoarder', name: 'Hoarder', edge: 1.1, steal: 3, turret: 0.8, minWave: 5, first: 1.1, gather: 0.8, bias: { 4: 1.2, 6: 1.4 },
      about: 'grabs every crate and raids enemy pads' },
    tanker: { key: 'tanker', name: 'Armored', edge: 1.05, steal: 1, turret: 0.7, minWave: 4, first: 1.15, gather: 0.6, bias: { 1: 1.3, 2: 0.7, 6: 2.2 },
      about: 'saves up for tanks and rockets' },
    flanker: { key: 'flanker', name: 'Flanker', edge: 0.95, steal: 1, turret: 0.8, minWave: 4, first: 0.9, gather: 0.6, bias: { 3: 1.3 }, flank: true,
      about: 'swings round the side and picks on weakened bases' }
  };
  STYLES.raider = STYLES.rusher;   // older names
  STYLES.builder = STYLES.turtle;
  CC.AI_STYLES = STYLES;
  CC.STRATEGY_KEYS = ['balanced', 'rusher', 'turtle', 'hoarder', 'tanker', 'flanker'];

  var AI = {};

  AI.init = function (world) {
    world.teams.forEach(function (t) {
      var style = STYLES[t.style] || STYLES.balanced;
      t.strategy = style.key;
      t.brain = {
        thinkT: world.rng.next() * THINK,
        mode: 'build',
        style: style,
        temper: world.rng.range(0.92, 1.1), // a little boldness or caution of its own each match
        adapt: 'steady',                    // steady, press, dig in, rebuild: changes with how the match goes
        failedWaves: 0,
        targetSize: 2,
        attackTeam: null,
        threat: null,
        threatPower: 0,
        sized: null,
        lastAttackEnd: -99,
        stealChance: world.raid ? 0 : CC.clamp(world.difficulty.steal * style.steal, 0, 0.9)
      };
    });
  };

  /** Edge wanted before attacking, after strategy, difficulty, mood and how the match is going. */
  function wantedEdge(world, b) {
    var e = b.style.edge * world.difficulty.attackEdge * b.temper;
    if (b.adapt === 'press') e *= 0.8;
    else if (b.adapt === 'dig in') e *= 1.3;
    else if (b.adapt === 'rebuild') e *= 1.15;
    if (world.overtime) e *= 0.7;
    // a long quiet spell makes a team less picky, so a crowded match doesn't stall with everyone waiting
    var quiet = world.time - Math.max(b.lastAttackEnd, 0) - 150;
    if (quiet > 0 && b.adapt !== 'dig in') e *= Math.max(0.65, 1 - quiet / 400);
    return e;
  }

  /**
   * Read how the match is going and shift posture: press when far ahead, dig in when the base is hurt,
   * rebuild when the army is much smaller than the enemies'. After two failed waves in a row the team
   * drops its strategy for another one.
   */
  AI.adapt = function (world, team, s) {
    var b = team.brain;
    var hqFrac = team.hq.hp / team.hq.maxHp;
    var strongest = 0, avg = 0;
    s.enemies.forEach(function (en) { strongest = Math.max(strongest, en.army); avg += en.army; });
    avg = s.enemies.length ? avg / s.enemies.length : 0;
    var mood = 'steady';
    if (hqFrac < 0.45) mood = 'dig in';
    else if (s.own > strongest * 1.6 && s.own > 80 && hqFrac > 0.6) mood = 'press';
    else if (avg > 60 && s.own < avg * 0.6) mood = 'rebuild';
    // a new mood has to hold for a few seconds before the team acts on it, so it doesn't flip back and forth
    if (mood !== b.moodWant) { b.moodWant = mood; b.moodSince = world.time; }
    if (mood !== b.adapt && world.time - b.moodSince >= 8) {
      b.adapt = mood;
      world.emit('adapt', { team: team.id, mood: mood });
    }
    if (b.failedWaves >= 2) {
      var options = CC.STRATEGY_KEYS.filter(function (k) { return k !== b.style.key; });
      var next = STYLES[options[Math.floor(world.rng.next() * options.length)]];
      b.style = next;
      team.strategy = next.key;
      b.stealChance = world.raid ? 0 : CC.clamp(world.difficulty.steal * next.steal, 0, 0.9);
      b.failedWaves = 0;
      world.emit('strategy', { team: team.id, strategy: next.key });
    }
  };

  /** Does this team's squad run on the AI brain? (AI teams always; you only in autoPlayer mode.) */
  function aiControlled(world, team) {
    return !team.isPlayer || world.autoPlayer;
  }

  function enemiesNear(world, team, x, z, r) {
    var best = null, bestD = r;
    for (var i = 0; i < world.units.length; i++) {
      var e = world.units[i];
      if (!e.alive || !world.hostile(team, e.team)) continue;
      var d = CC.dist(x, z, e.x, e.z);
      if (d <= bestD) { bestD = d; best = e; }
    }
    return best;
  }
  AI.enemiesNear = enemiesNear;

  // ------------------------------------------------------------ sizing up armies

  /** Fighting strength of one unit: roughly sqrt(health x damage per second), so armies add up. */
  AI.power = function (u) {
    var dps = (CC.dps(u.weapon, 'light') + CC.dps(u.weapon, 'heavy')) / 2;
    // melee has to walk up to its target first, so it counts for less than its damage
    if (CC.WEAPONS[u.weapon].melee) dps *= 0.55;
    return Math.sqrt(Math.max(0, u.hp) * dps);
  };
  var HQ_GUN_POWER = 40;
  var TROOPER_POWER = null;
  function trooperPower() {
    if (!TROOPER_POWER) { var t = CC.UNIT_TYPES.trooper; TROOPER_POWER = AI.power({ hp: t.hp, weapon: t.weapon }); }
    return TROOPER_POWER;
  }

  /** Total strength of a team's units within r of (x, z); turrets count, and so does a standing base gun in reach. */
  AI.powerNear = function (world, teamId, x, z, r) {
    var sum = 0;
    for (var i = 0; i < world.units.length; i++) {
      var u = world.units[i];
      if (u.alive && u.team === teamId && CC.dist(u.x, u.z, x, z) <= r) sum += AI.power(u);
    }
    var hq = world.teams[teamId].hq;
    if (hq.hp > 0 && CC.dist(hq.x, hq.z, x, z) <= r + 6) sum += HQ_GUN_POWER;
    return sum;
  };

  /** Strength of every enemy unit within r of (x, z). */
  AI.enemyPowerNear = function (world, teamId, x, z, r) {
    var sum = 0;
    for (var i = 0; i < world.units.length; i++) {
      var u = world.units[i];
      if (u.alive && world.hostile(teamId, u.team) && CC.dist(u.x, u.z, x, z) <= r) sum += AI.power(u);
    }
    return sum;
  };

  /** What the team knows about the battlefield this moment. */
  AI.sizeUp = function (world, team) {
    var hq = team.hq, pad = team.pad;
    var s = { own: 0, threat: 0, threatUnits: 0, enemies: [], enemyArmor: { light: 0, heavy: 0, structure: 0 } };
    world.teamUnits(team.id, true).forEach(function (u) { s.own += AI.power(u); });
    for (var i = 0; i < world.units.length; i++) {
      var e = world.units[i];
      if (!e.alive || !world.hostile(team.id, e.team)) continue;
      if (CC.dist(e.x, e.z, hq.x, hq.z) < 18 || CC.dist(e.x, e.z, pad.x, pad.z) < 14) { s.threat += AI.power(e); s.threatUnits++; }
      s.enemyArmor[e.armor] += AI.power(e);
    }
    world.teams.forEach(function (t) {
      if (!world.hostile(team.id, t.id) || !t.alive) return;
      var army = 0;
      world.teamUnits(t.id, true).forEach(function (u) { army += AI.power(u); });
      s.enemies.push({
        id: t.id,
        army: army,
        defense: AI.powerNear(world, t.id, t.hq.x, t.hq.z, 20),
        hqFrac: t.hq.hp / t.hq.maxHp,
        dist: CC.dist(hq.x, hq.z, t.hq.x, t.hq.z),
        isPlayer: t.isPlayer
      });
    });
    var total = s.enemyArmor.light + s.enemyArmor.heavy + s.enemyArmor.structure || 1;
    s.share = { light: s.enemyArmor.light / total, heavy: s.enemyArmor.heavy / total, structure: s.enemyArmor.structure / total };
    return s;
  };

  /**
   * Choose which enemy base to push toward: the one whose defense is weakest for the reward.
   * A damaged base, a nearby base and a base whose army is away fighting elsewhere all look better.
   */
  AI.chooseAttackTeam = function (world, team, sized) {
    if (world.raid) return world.boss && world.boss.alive ? CC.BOSS_TEAM : null;
    var s = sized || AI.sizeUp(world, team);
    var b = team.brain || { style: STYLES.balanced };
    var best = null, bestScore = Infinity;
    // the team with by far the biggest army is everyone's problem: AI teams gang up on a runaway leader
    var armies = world.teams.filter(function (t) { return t.alive; }).map(function (t) {
      var a = 0; world.teamUnits(t.id, true).forEach(function (u) { a += AI.power(u); }); return { id: t.id, a: a };
    });
    var leader = null;
    armies.forEach(function (x) {
      var others = armies.filter(function (y) { return y !== x; });
      var mean = others.reduce(function (m, y) { return m + y.a; }, 0) / Math.max(1, others.length);
      if (x.a > 120 && x.a > mean * 1.6) leader = x.id;
    });
    s.enemies.forEach(function (en) {
      var hurt = b.style.flank ? (0.25 + en.hqFrac * 0.75) : (0.45 + en.hqFrac * 0.55);
      var score = (en.defense + 25) * hurt * (0.7 + en.dist / 100) * world.rng.range(0.9, 1.1);
      if (en.id === leader) score *= 0.7;
      // free-for-all: a base another team is already attacking looks less tempting, so rivals don't all pile
      // onto one team (usually you, whose squad is out with you) and fight each other too; a runaway leader is the exception
      else {
        world.teams.forEach(function (o) {
          if (o.id !== team.id && o.id !== en.id && o.alive && o.brain && world.hostile(o.id, team.id) && o.brain.mode === 'attack' && o.brain.attackTeam === en.id) score *= CC.AGGRO.pileOn;
        });
      }
      if (score < bestScore) { bestScore = score; best = en; }
    });
    return best ? best.id : null;
  };

  /** Where a wave gathers before it pushes in. Flankers gather off to the side nearer their target. */
  AI.rallyPoint = function (team, world) {
    var p = { x: team.pad.x + team.dir.x * 7, z: team.pad.z + team.dir.z * 7 };
    var b = team.brain;
    if (world && b && b.style.flank && b.attackTeam != null && !world.raid) {
      var t = world.teams[b.attackTeam].hq;
      var dx = t.x - p.x, dz = t.z - p.z, len = Math.sqrt(dx * dx + dz * dz) || 1;
      // a point to one side of the straight line, about a third of the way there
      var side = (team.id % 2 ? 1 : -1) * 9;
      var fx = p.x + dx * 0.35 - dz / len * side, fz = p.z + dz * 0.35 + dx / len * side;
      if (!world.grid.isBlocked(fx, fz) && Math.abs(fx) < CC.WORLD.half - 3 && Math.abs(fz) < CC.WORLD.half - 3) return { x: fx, z: fz };
    }
    return p;
  };

  // ------------------------------------------------------------ what to build

  /**
   * Scores for each build (CC.RECIPES key), from what the enemy fields and what the team needs:
   * rockets and tanks against heavy armor, heavies against swarms of troopers, grenadiers and
   * tanks to crack turrets, turrets when the base keeps getting hit, a medic for a squad that keeps
   * getting hurt. 0 means "not now".
   */
  AI.buildScores = function (world, team, mobile, sized) {
    var s = sized || AI.sizeUp(world, team);
    var b = team.brain || { style: STYLES.balanced, threatPower: 0 };
    var sh = s.share;
    var scores = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 };
    var full = mobile.length >= CC.MOBILE_CAP;
    var freeSlot = team.turretSlots.some(function (sl) { return !sl.used || !sl.used.alive; });
    var noRocket = mobile.some(function (u) { return u.canCarry && u.weapon === u.baseWeapon; });
    if (!full) {
      scores[2] = 1 + sh.light * 0.3 + (mobile.length < 4 ? 2 : 0);
      scores[3] = 0.8 + sh.structure * 1.4 + sh.light * 0.4;
      scores[4] = 0.6 + sh.light * 1.6;
      scores[6] = world.time < 60 ? 0 : 0.4 + sh.heavy * 1.8 + sh.structure * 0.8;
    }
    if (noRocket) scores[1] = (full ? 2.2 : 0.2) + sh.heavy * 1.6 + sh.structure * 0.5;
    var turret = b.style.turret * (b.adapt === 'dig in' ? 2 : 1);
    if (freeSlot) scores[5] = 0.25 * turret + Math.min(1.5, (b.threatPower || 0) / 120) * turret;
    // a medic pays off once there is a squad to look after, and more the more hurt it is
    var medics = mobile.filter(isMedic).length;
    if (!full && mobile.length >= 4 && medics < (mobile.length >= 8 ? 2 : 1)) {
      var hp = 0, most = 0;
      mobile.forEach(function (u) { hp += u.hp; most += u.maxHp; });
      scores[CC.MEDIC] = 0.5 + 3 * (1 - hp / most);
    }
    var bias = b.style.bias || {};
    for (var k in bias) scores[k] *= bias[k];
    if (b.adapt === 'rebuild') scores[2] *= 1.3;
    if (world.time < 60) { scores[4] = scores[6] = scores[CC.MEDIC] = 0; scores[5] *= 0.3; }
    return scores;
  };

  /** Next build the AI saves up for, as a CC.RECIPES key (a weighted pick that leans hard toward the best score). */
  AI.chooseSize = function (world, team, mobile, sized) {
    if (mobile.length < 3) return 2;
    var scores = AI.buildScores(world, team, mobile, sized);
    var options = [];
    for (var k = 1; k <= CC.RECIPE_COUNT; k++) if (scores[k] > 0) options.push([k, scores[k] * scores[k]]);
    if (!options.length) return 1;
    return world.rng.weighted(options);
  };

  // ------------------------------------------------------------ team decisions

  function centroid(units) {
    var x = 0, z = 0;
    units.forEach(function (u) { x += u.x; z += u.z; });
    return { x: x / units.length, z: z / units.length };
  }

  /** The attackers that are really on their way: those that went home to heal don't count, so nobody waits for them. */
  function onTheWay(attackers) {
    var fit = attackers.filter(function (u) { return !u.retreating; });
    return fit.length ? fit : attackers;
  }

  AI.thinkTeam = function (world, team) {
    var b = team.brain;
    var mobile = world.teamUnits(team.id, true);
    if (!mobile.length) return;
    var pad = team.pad;
    var n = pad.crates.length;
    var ai = aiControlled(world, team);
    var s = AI.sizeUp(world, team);
    b.sized = s;
    b.threatPower = s.threat;
    b.threat = s.threatUnits ? (enemiesNear(world, team.id, team.hq.x, team.hq.z, 18) || enemiesNear(world, team.id, pad.x, pad.z, 14)) : null;
    var threat = b.threat;

    if (ai) AI.strategy(world, team, mobile, s);
    if (!world.raid) AI.assignChasers(world, team, mobile);

    var player = world.playerUnit();
    var carriers = mobile.filter(function (u) { return u.canCarry && !world.isPlayerControlled(u); });
    var others = mobile.filter(function (u) { return !world.isPlayerControlled(u); });
    var builder = null;

    if (ai) {
      // a medic only takes some of a taller stack, so a new pick follows it at once
      if (n === 0 && b.lastCount !== 0 || b.targetSize === CC.MEDIC && team.stats.built !== b.builtAtPick) {
        b.targetSize = AI.chooseSize(world, team, mobile, s);
        b.builtAtPick = team.stats.built;
      }
      // a full squad saves for rockets or turrets only
      if (mobile.length >= CC.MOBILE_CAP && CC.RECIPES[b.targetSize].kind === 'unit' && b.targetSize !== 5) b.targetSize = 1;
      b.lastCount = n;
      // build the pick from the top of the stack; a pick there is no room for waits
      // (a full pad builds by itself, see World.popFullPad)
      if (n >= CC.costOf(b.targetSize) && n > 0 && !world.buildBlocked(team, b.targetSize)) {
        var bestD = Infinity;
        var weaponRecipe = CC.RECIPES[b.targetSize].kind === 'weapon';
        others.forEach(function (u) {
          if (u.retreating) return;
          if (weaponRecipe && (!u.canCarry || u.weapon !== u.baseWeapon)) return;
          var d = CC.dist(u.x, u.z, pad.x, pad.z);
          if (d < bestD) { bestD = d; builder = u; }
        });
        if (builder) builder.role = 'build';
      }
    }

    if (!ai) {
      // one squadmate builds the first thing on your list once the pad has enough crates,
      // and a full pad always gets built, so nobody stands around waiting
      var want = team.buildQueue.length ? team.buildQueue[0] : 0;
      if (n >= CC.MAX_STACK && (!want || world.buildBlocked(team, want))) want = CC.MAX_STACK;
      b.buildCount = 0;
      if (want && n >= CC.costOf(want) && team.alive && !world.buildBlocked(team, want)) {
        var weaponJob = CC.RECIPES[want].kind === 'weapon';
        var bd = Infinity;
        others.forEach(function (u) {
          if (u.retreating || u.static) return;
          if (weaponJob && (!u.canCarry || u.weapon !== u.baseWeapon)) return;
          // keep the same builder, and prefer someone with empty hands
          var d = CC.dist(u.x, u.z, pad.x, pad.z) - (u.role === 'build' ? 100 : 0) + (u.carrying ? 15 : 0);
          if (d < bd) { bd = d; builder = u; }
        });
        if (builder) { builder.role = 'build'; b.buildCount = want; }
      }
      // your squadmates follow your order
      var order = team.squadOrder;
      if (b.attackTeam == null || !attackAlive(world, b.attackTeam)) b.attackTeam = AI.chooseAttackTeam(world, team, s);
      // following you still leaves about a fifth of the squad (at least one) fetching crates
      var keepers = [];
      if (order === 'follow' && player) {
        var squad = others.filter(function (u) { return u !== builder; });
        var keep = squad.length >= 2 ? Math.max(1, Math.round(squad.length * CC.FOLLOW_KEEP)) : 0;
        squad.filter(function (u) { return u.canCarry; }).sort(function (a, c) {
          function score(u) { return (u.carrying ? 0 : 20) + (u.role === 'gather' ? 0 : 10) + CC.dist(u.x, u.z, pad.x, pad.z) / 10; }
          return score(a) - score(c);
        }).forEach(function (u) { if (keepers.length < keep) keepers.push(u); });
      }
      others.forEach(function (u) {
        if (u === builder) return;
        if (u.carrying || keepers.indexOf(u) >= 0) { u.role = 'gather'; return; }
        // gatherers drop what they are doing to fight off raiders at home
        if (order === 'gather') u.role = u.canCarry && !s.threatUnits ? 'gather' : 'defend';
        else if (order === 'follow') u.role = player ? 'follow' : 'defend';
        else if (order === 'attack') u.role = b.attackTeam != null ? 'attack' : 'defend';
        else u.role = 'defend';
      });
      return;
    }

    var wantGather;
    if (threat) wantGather = 1;
    else if (b.mode === 'attack') wantGather = Math.min(2, carriers.length);
    else wantGather = Math.max(1, Math.ceil(carriers.length * (b.style.gather || 0.6)));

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

    // under threat: send the closest fighters home until they outgun the raiders
    var defenders = [];
    if (s.threat > 0) {
      var need = s.threat * 1.3;
      var have = (team.hq.hp > 0 ? HQ_GUN_POWER : 0);
      world.teamUnits(team.id).forEach(function (u) { if (u.static) have += AI.power(u); });
      others.filter(function (u) { return u !== builder && gatherers.indexOf(u) < 0; })
        .sort(function (a, c) { return CC.dist(a.x, a.z, team.hq.x, team.hq.z) - CC.dist(c.x, c.z, team.hq.x, team.hq.z); })
        .forEach(function (u) { if (have < need) { defenders.push(u); have += AI.power(u); } });
    }
    // an attacking team still leaves one guard at home once it is big enough
    if (b.mode === 'attack' && !defenders.length && others.length >= 6) {
      var guard = others.filter(function (u) { return u !== builder && gatherers.indexOf(u) < 0 && !isMedic(u); })
        .sort(function (a, c) { return CC.dist(a.x, a.z, team.hq.x, team.hq.z) - CC.dist(c.x, c.z, team.hq.x, team.hq.z); })[0];
      if (guard) defenders.push(guard);
    }

    others.forEach(function (u) {
      if (u === builder) return;
      if (gatherers.indexOf(u) >= 0) u.role = 'gather';
      else if (defenders.indexOf(u) >= 0) u.role = 'defend';
      else u.role = b.mode === 'attack' ? 'attack' : 'defend';
    });
  };

  /**
   * Boss Raid, your base has fallen: with no base or pad left, Follow me keeps your squad beside you and
   * every other order sends it at the boss.
   */
  AI.fallenOrders = function (world, team) {
    var follow = team.squadOrder === 'follow' && world.playerUnit();
    var role = follow ? 'follow' : (attackAlive(world, CC.BOSS_TEAM) ? 'attack' : 'defend');
    world.teamUnits(team.id, true).forEach(function (u) { if (!world.isPlayerControlled(u)) u.role = role; });
  };

  /** Is the side a wave is aimed at still there? (In Boss Raid that is the boss.) */
  function attackAlive(world, id) {
    if (id === CC.BOSS_TEAM) return !!(world.boss && world.boss.alive);
    return world.teams[id].alive;
  }

  /**
   * Boss Raid: build up until the boss shows, then go at it once the squad is a real fighting force,
   * or at once when it comes for our base. Pull back to rebuild when the squad is nearly gone.
   */
  AI.raidStrategy = function (world, team, mobile, s) {
    var b = team.brain;
    var boss = world.boss;
    var bossAlive = !!(boss && boss.alive);
    if (b.mode === 'build') {
      if (!bossAlive) return;
      var waveSize = 0;
      mobile.forEach(function (u) { waveSize += Math.max(1, AI.power(u) / trooperPower()); });
      var near = CC.dist(boss.x, boss.z, team.hq.x, team.hq.z) < 30;
      var minWave = Math.max(3, b.style.minWave - 1);
      if (world.time - b.lastAttackEnd < 10 && !near) return;
      if (waveSize >= minWave || near || mobile.length >= CC.MOBILE_CAP - 1) {
        b.mode = 'attack';
        b.wave = near ? 'go' : 'rally';
        b.rallyT = 0;
        b.attackTeam = CC.BOSS_TEAM;
        world.emit('attackStart', { team: team.id, target: CC.BOSS_TEAM });
      }
      return;
    }
    b.rallyT += THINK;
    b.attackTeam = CC.BOSS_TEAM;
    var attackers = mobile.filter(function (u) { return u.role === 'attack'; });
    if (b.wave === 'rally') {
      var rp = AI.rallyPoint(team, world);
      var ready = attackers.filter(function (u) { return CC.dist(u.x, u.z, rp.x, rp.z) < 7; }).length;
      if (b.rallyT > 10 || (attackers.length > 0 && ready >= attackers.length * 0.7)) b.wave = 'go';
    }
    if (attackers.length) b.waveCenter = centroid(attackers);
    var homeDefense = AI.powerNear(world, team.id, team.hq.x, team.hq.z, 18);
    var bossNear = bossAlive && CC.dist(boss.x, boss.z, team.hq.x, team.hq.z) < 30;
    var callOff = null;
    if (!bossAlive || mobile.length <= 1) callOff = 'small';
    // drones raiding home while the boss is far away: deal with them first
    else if (!bossNear && s.threat > homeDefense * 1.1 && s.threat > 60) callOff = 'home';
    if (callOff) {
      b.mode = 'build';
      b.wave = null;
      b.lastAttackEnd = world.time;
      if (callOff !== 'small') world.emit('retreatWave', { team: team.id, reason: callOff });
    }
  };

  /** Build up, attack, or call an attack off, from the size-up. */
  AI.strategy = function (world, team, mobile, s) {
    if (world.raid) { AI.raidStrategy(world, team, mobile, s); return; }
    var b = team.brain;
    // one-on-one: the AI has no other team to distract it and gets half the crates, so it waits longer and wants a bigger edge
    var duel = world.teams.length === 2;
    AI.adapt(world, team, s);
    var edge = wantedEdge(world, b) * (duel ? 1.1 : 1) * CC.AGGRO.edge;
    if (b.mode === 'build') {
      var firstAttack = (world.difficulty.firstAttack || CC.AI_ATTACK_AFTER) * (b.style.first || 1) * (duel ? 1.8 : 1) * CC.AGGRO.firstAttack;
      var minWave = b.style.minWave + (duel ? 1 : 0) - (b.adapt === 'press' ? 1 : 0);
      // a tank counts for several troopers, so an army of a few big units can still go
      var waveSize = 0;
      mobile.forEach(function (u) { waveSize += Math.max(1, AI.power(u) / trooperPower()); });
      if (world.time < firstAttack || waveSize < minWave) return;
      if (world.time - b.lastAttackEnd < CC.AGGRO.regroup) return; // regroup a moment after a wave
      var target = AI.chooseAttackTeam(world, team, s);
      if (target == null) return;
      var en = s.enemies.filter(function (e) { return e.id === target; })[0];
      // keep a gatherer and the home defense out of the sum
      var spare = s.own * Math.max(0.4, 1 - 1.6 / mobile.length) - s.threat;
      var go = spare >= en.defense * edge || mobile.length >= CC.MOBILE_CAP - 1;
      if (go) {
        b.mode = 'attack';
        b.wave = 'rally';
        b.rallyT = 0;
        b.attackTeam = target;
        world.emit('attackStart', { team: team.id, target: target });
      }
      return;
    }
    // attacking
    b.rallyT += THINK;
    var attackers = mobile.filter(function (u) { return u.role === 'attack'; });
    if (b.attackTeam == null || !world.teams[b.attackTeam].alive) {
      b.failedWaves = 0; // a base fell: the plan works
      b.attackTeam = AI.chooseAttackTeam(world, team, s);
      if (b.attackTeam == null) { b.mode = 'build'; return; }
    }
    if (b.wave === 'rally') {
      var rp = AI.rallyPoint(team, world);
      var coming = onTheWay(attackers);
      var ready = coming.filter(function (u) { return CC.dist(u.x, u.z, rp.x, rp.z) < 7; }).length;
      if (b.rallyT > CC.AGGRO.rallyMax || (coming.length > 0 && ready >= coming.length * 0.7)) b.wave = 'go';
    }
    var homeDefense = AI.powerNear(world, team.id, team.hq.x, team.hq.z, 18);
    var callOff = null;
    if (mobile.length <= 2) callOff = 'small';
    else if (s.threat > homeDefense * 1.1 && s.threat > 60) callOff = 'home';
    else if (b.wave === 'go' && attackers.length) {
      var c = centroid(attackers);
      b.waveCenter = centroid(onTheWay(attackers));
      var ours = 0;
      attackers.forEach(function (u) { ours += AI.power(u); });
      var theirs = AI.enemyPowerNear(world, team.id, c.x, c.z, 15);
      var thq = world.teams[b.attackTeam].hq;
      if (thq.hp > 0 && CC.pointBoxDist(c.x, c.z, thq) < 16) theirs += HQ_GUN_POWER;
      var nearlyDown = thq.hp < thq.maxHp * 0.25 && CC.pointBoxDist(c.x, c.z, thq) < 20;
      if (ours < theirs * CC.AGGRO.giveUp && !nearlyDown) callOff = 'losing';
    }
    if (callOff) {
      if (callOff === 'losing') b.failedWaves++;
      b.mode = 'build';
      b.wave = null;
      b.lastAttackEnd = world.time;
      if (callOff !== 'small') world.emit('retreatWave', { team: team.id, reason: callOff });
    }
  };

  // ------------------------------------------------------------ unit behavior

  /** An enemy grenade or shell about to land near the unit, or null. */
  AI.incomingBlast = function (world, u) {
    for (var i = 0; i < world.projectiles.length; i++) {
      var p = world.projectiles[i];
      if (p.team === u.team || !p.splash || p.tx == null || p.ttl > 1.4) continue;
      if (CC.WEAPONS[p.weapon].mend && !world.hostile(p.team, u.team)) continue; // an ally's healing acid is welcome
      if (CC.dist(u.x, u.z, p.tx, p.tz) < p.splash + u.radius + 0.4) return p;
    }
    return null;
  };

  /**
   * Best firing spot near the unit against an enemy at (ex, ez): somewhere it can hit from,
   * preferring high ground, and cover that blocks the enemy's view when it is hurt.
   * Returns null when staying put is about as good.
   */
  AI.firingSpot = function (world, u, ex, ez) {
    var w = CC.WEAPONS[u.weapon];
    var hurt = u.hp < u.maxHp * 0.55;
    function score(x, z) {
      if (world.grid.isBlocked(x, z)) return -Infinity;
      var d = CC.dist(x, z, ex, ez);
      var reach = w.range * CC.highGroundFactor(x, z, ex, ez);
      var sees = w.arc || world.lineOfSight(x, z, ex, ez, null);
      var s = 0;
      if (d <= reach * 0.9 && sees) s += 3;
      else if (!hurt) return -Infinity;
      s += CC.heightEdge(x, z, ex, ez) * 1.2;
      if (hurt && !world.lineOfSight(ex, ez, x, z, null)) s += w.arc ? 2.5 : 1.5;
      s -= CC.dist(u.x, u.z, x, z) * 0.12;
      if (world.acid.length && world.acidAt(u.team, x, z, u.radius, true) > 0.5) s -= 1.5; // not in an enemy medic's acid
      return s;
    }
    var here = score(u.x, u.z);
    var best = null, bestS = here + 0.6;
    for (var ring = 3; ring <= 7; ring += 4) {
      for (var k = 0; k < 8; k++) {
        var a = k / 8 * Math.PI * 2 + u.id;
        var x = u.x + Math.sin(a) * ring, z = u.z + Math.cos(a) * ring;
        var sc = score(x, z);
        if (sc > bestS) { bestS = sc; best = { x: x, z: z }; }
      }
    }
    return best;
  };

  /**
   * Fight the nearest enemy: hold a good firing spot, keep range against shorter-ranged enemies,
   * close in with a scattergun. leash (optional {x,z,r}) ignores enemies farther than r from that point.
   * True when engaging.
   */
  function engage(world, u, radius, leash) {
    radius *= CC.AGGRO.engage;
    var e = enemiesNear(world, u.team, u.x, u.z, radius);
    if (!e) return false;
    if (leash && CC.dist(leash.x, leash.z, e.x, e.z) > leash.r) return false;
    if (isMedic(u)) { keepBehind(world, u, e); return true; }
    var w = CC.WEAPONS[u.weapon];
    var d = CC.dist(u.x, u.z, e.x, e.z);
    var reach = world.rangeTo(u, e.x, e.z);
    var theirReach = CC.WEAPONS[e.weapon].range * CC.highGroundFactor(e.x, e.z, u.x, u.z);
    var inSight = w.arc || world.lineOfSight(u.x, u.z, e.x, e.z, null);

    if (w.melee) {
      // melee: walk right up to it (keep a step back from the boss's stomp when it crouches; survive() handles that)
      var edge = d - e.radius;
      if (world.raid && u.blockedT != null && world.time - u.blockedT < 0.5 && (u.sideT || 0) <= world.time) {
        // an ally is in the swing: circle round the target for a clear one
        u.sideT = world.time + 1;
        var ca = Math.atan2(u.x - e.x, u.z - e.z) + (u.id % 2 ? 1 : -1) * 1.2;
        var cr = e.radius + reach * 0.7;
        world.setMove(u, e.x + Math.sin(ca) * cr, e.z + Math.cos(ca) * cr, 0.3);
        return true;
      }
      if ((u.sideT || 0) > world.time && u.moveTo) return true;
      if (edge <= reach * 0.8 && inSight) { u.moveTo = null; return true; }
      world.setMove(u, e.x, e.z, e.radius + reach * 0.6);
      return true;
    }
    if (!u.static && (u.spotT || 0) <= world.time) {
      u.spotT = world.time + 1.2;
      u.spot = AI.firingSpot(world, u, e.x, e.z);
    }
    if (u.spot) {
      if (CC.dist(u.x, u.z, u.spot.x, u.spot.z) > 0.6) { world.setMove(u, u.spot.x, u.spot.z, 0.4); return true; }
      u.spot = null;
    }
    if (world.raid && !u.static) {
      // an ally is in the way: step sideways for a clear shot
      if (u.blockedT != null && world.time - u.blockedT < 0.5 && (u.sideT || 0) <= world.time) {
        u.sideT = world.time + 1.2;
        var ang = Math.atan2(e.x - u.x, e.z - u.z) + (u.id % 2 ? 1 : -1) * Math.PI / 2;
        var sx = u.x + Math.sin(ang) * 2.5, sz = u.z + Math.cos(ang) * 2.5;
        if (world.grid.isBlocked(sx, sz)) { ang += Math.PI; sx = u.x + Math.sin(ang) * 2.5; sz = u.z + Math.cos(ang) * 2.5; }
        world.setMove(u, sx, sz, 0.3);
        return true;
      }
      if ((u.sideT || 0) > world.time && u.moveTo) return true;
      // the boss stomps whatever stands close: keep out of reach unless a scattergun needs to be close
      if (e.type === 'boss' && !w.pellets && d < CC.BOSS.stompRange + u.radius + 0.5) {
        var aw = Math.atan2(u.x - e.x, u.z - e.z);
        var keep = Math.min(reach * 0.85, CC.BOSS.stompRange + 3);
        world.setMove(u, e.x + Math.sin(aw) * keep, e.z + Math.cos(aw) * keep, 0.4);
        return true;
      }
    }
    // kite: outranged enemies never get close
    if (reach > theirReach + 2 && d < theirReach + 0.5 && !w.pellets) {
      var away = Math.atan2(u.x - e.x, u.z - e.z);
      world.setMove(u, u.x + Math.sin(away) * 3, u.z + Math.cos(away) * 3, 0.3);
      return true;
    }
    var want = w.pellets ? reach * 0.55 : reach * 0.8;
    if (d <= want && inSight) { u.moveTo = null; return true; }
    world.setMove(u, e.x, e.z, w.pellets ? reach * 0.45 : reach * 0.7);
    return true;
  }

  // ------------------------------------------------------------ medics

  // look: how far a medic goes for a hurt friend; reach: share of its throwing range it closes in to;
  // shy: enemies closer than this make it step back; behind: how far behind a fighter it stands
  var CARE = { look: 18, reach: 0.75, shy: 8, behind: 4 };

  function isMedic(u) { return !!CC.WEAPONS[u.weapon].mend; }

  /** The closest squadmate a medic can shelter behind (never another medic, or someone on the way home), or null. */
  function shelter(world, u, r, ok) {
    var best = null, bestD = r;
    world.teamUnits(u.team).forEach(function (f) {
      if (f === u || isMedic(f) || f.retreating || ok && !ok(f)) return;
      var d = CC.dist(u.x, u.z, f.x, f.z);
      if (d < bestD) { bestD = d; best = f; }
    });
    return best;
  }

  /** Walk to the far side of a friend, seen from (x, z). */
  function standBehind(world, u, f, x, z) {
    var a = Math.atan2(f.x - x, f.z - z), r = CARE.behind + f.radius;
    var bx = f.x + Math.sin(a) * r, bz = f.z + Math.cos(a) * r;
    if (CC.dist(u.x, u.z, bx, bz) > 1.2) world.setMove(u, bx, bz, 0.8); else u.moveTo = null;
  }

  /** A medic with an enemy about: behind the nearest fighter, or backing off when it is on its own. */
  function keepBehind(world, u, e) {
    var f = shelter(world, u, 14);
    if (f) { standBehind(world, u, f, e.x, e.z); return; }
    if (CC.dist(u.x, u.z, e.x, e.z) > CARE.shy + 2) { u.moveTo = null; return; }
    var a = Math.atan2(u.x - e.x, u.z - e.z);
    world.setMove(u, u.x + Math.sin(a) * 3, u.z + Math.cos(a) * 3, 0.3);
  }

  /** The hurt friend a medic goes to: badly hurt, under fire and close by come first. It leaves home only with the squad. */
  AI.pickPatient = function (world, u) {
    var hq = world.teams[u.team].hq, leader = u.role === 'follow' ? world.playerUnit() : null;
    var reach = CC.WEAPONS[u.weapon].range * CARE.reach;
    var best = null, bestS = 0;
    for (var i = 0; i < world.units.length; i++) {
      var f = world.units[i];
      if (f === u || !world.needsMending(u.team, f)) continue;
      var d = CC.dist(u.x, u.z, f.x, f.z);
      if (d > CARE.look) continue;
      if (d > reach) {
        if (f.retreating && CC.dist(f.x, f.z, hq.x, hq.z) > CC.BASE_HEAL_RADIUS) continue; // it is coming home anyway
        if (u.role === 'defend' && CC.dist(f.x, f.z, hq.x, hq.z) > 24) continue;
        if (leader && CC.dist(f.x, f.z, leader.x, leader.z) > 14) continue;
      }
      var s = 1.2 - f.hp / f.maxHp + (world.time - f.hurtT < 3 ? 0.3 : 0) + (f.team === u.team ? 0.2 : 0) + (f.id === u.patient ? 0.2 : 0) - d / CARE.look * 0.4;
      if (s > bestS) { bestS = s; best = f; }
    }
    u.patient = best ? best.id : null;
    return best;
  };

  /**
   * A medic's own work, before its role: get within throwing range of a hurt friend, and on an attack walk behind the
   * others instead of leading. (World.findPatient picks who it throws at.) True when it is busy with that.
   */
  AI.tend = function (world, u) {
    var team = world.teams[u.team], b = team.brain;
    var p = AI.pickPatient(world, u);
    if (p) {
      var reach = CC.WEAPONS[u.weapon].range * CARE.reach;
      var e = enemiesNear(world, u.team, u.x, u.z, CARE.shy);
      if (e) standBehind(world, u, p, e.x, e.z);
      else if (CC.dist(u.x, u.z, p.x, p.z) > reach) world.setMove(u, p.x, p.z, reach * 0.8);
      else u.moveTo = null;
      return true;
    }
    if (u.role === 'follow') return false;
    var boss = world.raid && world.boss && world.boss.alive ? world.boss : null;
    var goal = boss || (u.role === 'attack' && b.attackTeam != null && attackAlive(world, b.attackTeam) ? world.teams[b.attackTeam].hq : null);
    if (!goal || b.wave === 'rally' && u.role === 'attack' && aiControlled(world, team)) return false;
    var f = shelter(world, u, Infinity, function (o) { return !o.static && !o.carrying && (o.role === 'attack' || boss && o.role !== 'gather'); });
    if (f) { standBehind(world, u, f, goal.x, goal.z); return true; }
    // nobody to go with: a medic does not take on a base or the boss by itself
    var home = defendSlot(world, u);
    if (CC.dist(u.x, u.z, home.x, home.z) > 1.2) world.setMove(u, home.x, home.z, 0.8);
    return true;
  };

  /** A friendly puddle close by for someone hurt to stand in, or null. Never in a fight: standing still there costs more than it heals. */
  function puddleNear(world, u) {
    if (!world.acid.length || !world.needsMending(u.team, u) || enemiesNear(world, u.team, u.x, u.z, 14)) return null;
    var best = null, bestD = 6;
    world.acid.forEach(function (a) {
      var d = CC.dist(u.x, u.z, a.x, a.z);
      if (a.t > 1 && d < bestD && !world.hostile(a.team, u.team)) { bestD = d; best = a; }
    });
    return best;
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

  /** Does the team need a repair kit? (base hurt, or several hurt units at home) */
  AI.wantsRepair = function (world, team) {
    if (team.hq.hp <= 0) return false;
    if (team.hq.hp < team.hq.maxHp * 0.75) return true;
    var hurt = 0;
    world.teamUnits(team.id).forEach(function (u) { if (u.hp < u.maxHp * 0.5) hurt++; });
    return hurt >= 3;
  };

  function pickCrate(world, u, allowSteal) {
    var best = null, bestD = Infinity;
    var team = world.teams[u.team];
    var home = team.pad;
    var wantKit = AI.wantsRepair(world, team);
    var wantGun = u.weapon === u.baseWeapon;
    for (var i = 0; i < world.crates.length; i++) {
      var c = world.crates[i];
      if (c.state !== 'ground' && !(c.state === 'falling' && c.y < 9)) continue;
      if (c.kind === 'repair' && !wantKit) continue;
      if (crateTaken(world, u, c)) continue;
      // prefer crates near us and near home, and keep away from enemy bases
      var d = CC.dist(u.x, u.z, c.x, c.z) + CC.dist(c.x, c.z, home.x, home.z);
      if (c.kind === 'repair') d -= 25;
      else if (c.kind === 'armory') d += wantGun ? -15 : 10;
      var ownD = CC.dist(c.x, c.z, team.hq.x, team.hq.z);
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
      var et2 = world.teams[t];
      // never an ally's pad (2 vs 2): its crates can't be taken, so the thief would just stand there
      if (!world.hostile(u.team, et2.id) || !et2.alive || !et2.pad.crates.length) continue;
      var top = et2.pad.crates[et2.pad.crates.length - 1];
      if (crateTaken(world, u, top)) continue;
      var dd = CC.dist(u.x, u.z, et2.pad.x, et2.pad.z);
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

  /**
   * A squadmate out fetching a crate on the team's own side of the field that nobody else is guarding,
   * or null. Guards never leave home while raiders are there.
   */
  function escortFor(world, u) {
    var team = world.teams[u.team];
    if (team.brain && team.brain.threat) return null;
    var cur = u.escorting != null ? world.unitById(u.escorting) : null;
    var best = null, bestD = Infinity;
    var mates = world.teamUnits(u.team, true);
    for (var i = 0; i < mates.length; i++) {
      var c = mates[i];
      if (c === u || !c.canCarry || c.role !== 'gather' || world.isPlayerControlled(c) && !c.carrying) continue;
      if (CC.dist(c.x, c.z, team.pad.x, team.pad.z) < 7) continue;          // nearly home already
      if (!c.carrying && !c.crateTarget) continue;                          // going nowhere: nothing to guard
      if (world.sideOf(c.x, c.z) !== u.team) continue;                      // stay on our side of the field
      var taken = false;
      for (var j = 0; j < mates.length && !taken; j++) {
        var o = mates[j];
        if (o !== u && o.escorting === c.id && (o.role === 'defend' || o.role === 'gather')) taken = true;
      }
      if (taken) continue;
      var d = CC.dist(u.x, u.z, c.x, c.z) - (c === cur ? 8 : 0) - (c.carrying ? 4 : 0);
      if (d < bestD) { bestD = d; best = c; }
    }
    return best;
  }

  /**
   * Nothing to shoot and no crate to fetch: keep busy instead of standing still. Tanks and every
   * other guard walk beside a squadmate carrying crates on our side of the field; the rest walk a
   * slow beat around the base, ready to turn on anyone who comes close.
   */
  /**
   * A carrier was hit. After CC.CARRIER_FIGHT.hits hits in a few seconds, or a quarter of its health lost since it
   * picked the crate up, it drops the crate and fights back, then goes back for the crate.
   * Close to its own pad it carries on and delivers instead.
   */
  AI.carrierHit = function (world, u, amount) {
    var cf = CC.CARRIER_FIGHT, c = u.carrying;
    if (!c) return;
    if (u.carryFrom !== c.id) { u.carryFrom = c.id; u.carryHits = []; u.carryHurt = 0; }
    u.carryHits = u.carryHits.filter(function (t) { return world.time - t <= cf.secs; });
    u.carryHits.push(world.time);
    u.carryHurt += amount;
    if (u.carryHits.length < cf.hits && u.carryHurt < u.maxHp * cf.hurt) return;
    var pad = world.teams[u.team].pad;
    if (CC.dist(u.x, u.z, pad.x, pad.z) <= pad.r + cf.nearPad) return;
    if (world.padAt(u.x, u.z)) return; // never drop it onto someone else's pad
    world.tryDrop(u);
    u.carryFrom = null;
    u.fightBackUntil = world.time + cf.fightFor;
    u.crateTarget = c.state === 'ground' ? c : null;
    u.moveTo = null;
    world.emit('carrierFights', { unit: u.id, team: u.team, x: u.x, z: u.z });
  };

  /**
   * Thieves: an enemy carrying a crate stolen from our pad. Each team sends its two closest free fighters after it
   * (see thinkTeam) while it is still on our half of the field.
   */
  AI.findThieves = function (world, team) {
    var out = [];
    for (var i = 0; i < world.units.length; i++) {
      var e = world.units[i];
      if (!e.alive || !e.carrying || e.carrying.stolenFrom !== team.id || !world.hostile(team.id, e.team)) continue;
      if (CC.dist(e.x, e.z, team.hq.x, team.hq.z) > CC.THIEF_CHASE.range) continue;
      out.push(e);
    }
    return out;
  };

  AI.assignChasers = function (world, team, mobile) {
    var thieves = AI.findThieves(world, team);
    mobile.forEach(function (u) { if (u.chase != null && !thieves.some(function (t) { return t.id === u.chase; })) u.chase = null; });
    thieves.forEach(function (th) {
      var have = mobile.filter(function (u) { return u.chase === th.id; }).length;
      var free = mobile.filter(function (u) { return u.chase == null && !u.carrying && !u.static && !isMedic(u) && !world.isPlayerControlled(u) && u.role !== 'build'; });
      free.sort(function (a, c) { return CC.dist(a.x, a.z, th.x, th.z) - CC.dist(c.x, c.z, th.x, th.z); });
      for (var k = 0; k < free.length && have < CC.THIEF_CHASE.chasers; k++, have++) free[k].chase = th.id;
    });
  };

  /** A unit sent after a thief runs it down and shoots it; true while it is busy with that. */
  AI.chaseThief = function (world, u) {
    if (u.chase == null) return false;
    var th = world.unitById(u.chase);
    if (!th || !th.alive || !th.carrying || th.carrying.stolenFrom !== u.team) { u.chase = null; return false; }
    if (engage(world, u, 16)) return true;
    world.setMove(u, th.x, th.z, 2);
    return true;
  };

  AI.guardDuty = function (world, u) {
    var team = world.teams[u.team];
    // Boss Raid: with the boss up there is only one enemy worth guarding against, so spare hands go and fight it
    var boss = world.raid && world.boss;
    if (boss && boss.alive) {
      u.escorting = null;
      if (engage(world, u, 12)) return 'fight';
      var wr = CC.WEAPONS[u.weapon] || CC.WEAPONS.blaster;
      world.setMove(u, boss.x, boss.z, Math.max(CC.BOSS.stompRange + 1.5, (wr.range || 10) * 0.7));
      return 'boss';
    }
    var spot = defendSlot(world, u);
    var escortOk = u.type === 'tank' || u.id % 2 === 0;
    var c = escortOk ? escortFor(world, u) : null;
    if (c) {
      u.escorting = c.id;
      if (engage(world, u, 14, { x: c.x, z: c.z, r: 14 })) return 'escort';
      // walk a few steps to the side of the carrier, between it and the middle of the field
      var a = Math.atan2(-c.x, -c.z) + (u.id % 2 ? 0.7 : -0.7);
      var off = 2.2 + u.radius;
      var fx = c.x + Math.sin(a) * off, fz = c.z + Math.cos(a) * off;
      if (CC.dist(u.x, u.z, fx, fz) > 1.2) world.setMove(u, fx, fz, 0.8);
      return 'escort';
    }
    u.escorting = null;
    if (engage(world, u, 18, { x: spot.x, z: spot.z, r: 16 })) return 'fight';
    // hurt, and a medic has just thrown a puddle here: stand in it
    var pool = puddleNear(world, u);
    if (pool) { world.setMove(u, pool.x, pool.z, 1); return 'heal'; }
    // a beat of five points around the base, a new one every few seconds
    var step = Math.floor(world.time / 5 + u.id * 0.7) % 5;
    var ba = Math.atan2(team.dir.x, team.dir.z) + (step - 2) * 0.55;
    var br = 7 + (u.id % 3) * 1.5;
    var cx = (team.hq.x + team.pad.x) / 2, cz = (team.hq.z + team.pad.z) / 2;
    var px = cx + Math.sin(ba) * br, pz = cz + Math.cos(ba) * br;
    if (world.grid.isBlocked(px, pz)) { px = spot.x; pz = spot.z; }
    if (CC.dist(u.x, u.z, px, pz) > 1) world.setMove(u, px, pz, 0.8);
    return 'patrol';
  };

  /** Healing spot behind the base, away from the pad. */
  function restSpot(team, u) {
    var side = (u.id % 2 ? 1 : -1) * 2.5;
    return { x: team.hq.x - team.dir.x * 4 - team.dir.z * side, z: team.hq.z - team.dir.z * 4 + team.dir.x * side };
  }

  // a round of the base for the hurt: angles from the way it faces, leaving out the pad in front
  var HEAL_ROUND = [0.25, 0.5, 0.75, 1.25, 1.5, 1.75];

  /**
   * Where a unit that came home to heal goes. Foot soldiers walk a round of the base, close enough to keep healing,
   * instead of standing still. Tanks stay parked behind it, and so does everyone while raiders are near.
   * A medic's puddle close by beats both.
   */
  AI.healSpot = function (world, u) {
    var pool = puddleNear(world, u);
    if (pool) return pool;
    var team = world.teams[u.team], rest = restSpot(team, u);
    if (u.type === 'tank' || (team.brain && team.brain.threat)) return rest;
    var a = Math.atan2(team.dir.x, team.dir.z) + HEAL_ROUND[Math.floor(world.time / 3 + u.id * 1.7) % HEAL_ROUND.length] * Math.PI;
    var x = team.hq.x + Math.sin(a) * 6, z = team.hq.z + Math.cos(a) * 6;
    return world.grid.isBlocked(x, z) ? rest : { x: x, z: z };
  };

  /**
   * A marked lightning bolt this unit stands in and has noticed (it takes the AI a moment to react,
   * and it reacts the same way for every team), or null.
   */
  AI.boltOver = function (world, u) {
    var d = world.disaster;
    if (!d || !d.bolts.length) return null;
    var seen = CC.DISASTER.lightning.warn - AI.BOLT_REACT;
    for (var i = 0; i < d.bolts.length; i++) {
      var b = d.bolts[i];
      if (b.t <= seen && CC.dist(u.x, u.z, b.x, b.z) - u.radius <= b.r + 0.3) return b;
    }
    return null;
  };
  AI.BOLT_REACT = 0.35;

  /**
   * A boss warning (charge lane or landing circle) this unit stands in and has noticed, or null.
   * react: how long a warning must have shown before it counts (the AI's reaction time by default).
   */
  AI.bossDangerAt = function (world, u, react) {
    if (react == null) react = AI.BOLT_REACT;
    var b = world.raid && world.bossBrain;
    if (!b || !b.dangers || !b.dangers.length) return null;
    for (var i = 0; i < b.dangers.length; i++) {
      var z = b.dangers[i];
      if (world.time - z.born < react) continue;
      if (z.kind === 'circle') {
        if (CC.dist(u.x, u.z, z.x, z.z) - u.radius <= z.r + 0.3) return z;
      } else {
        var rx = u.x - z.x, rz = u.z - z.z;
        var along = rx * z.dx + rz * z.dz;
        var off = Math.abs(rx * z.dz - rz * z.dx);
        if (along > -1 && along < z.len + 1 && off - u.radius <= z.w + 0.3) return z;
      }
    }
    return null;
  };

  /** Dodging and falling back come before any role. True when the unit is busy with them. */
  AI.survive = function (world, u) {
    if (u.static) return false;
    var blast = AI.incomingBlast(world, u);
    if (blast) {
      var a = Math.atan2(u.x - blast.tx, u.z - blast.tz);
      if (CC.dist(u.x, u.z, blast.tx, blast.tz) < 0.2) a = u.facing + Math.PI / 2;
      var r = blast.splash + u.radius + 1.2;
      world.setMove(u, blast.tx + Math.sin(a) * r, blast.tz + Math.cos(a) * r, 0.3);
      u.dodging = true;
      return true;
    }
    u.dodging = false;
    // Boss Raid: get clear of a stomp that is winding up
    if (world.raid && world.boss && world.boss.alive && world.bossBrain && world.bossBrain.windup) {
      var bo = world.boss, rr = CC.BOSS.stompRange + u.radius + 1;
      var bd = CC.dist(u.x, u.z, bo.x, bo.z);
      if (bd < rr) {
        var ba = Math.atan2(u.x - bo.x, u.z - bo.z);
        world.setMove(u, bo.x + Math.sin(ba) * (rr + 0.8), bo.z + Math.cos(ba) * (rr + 0.8), 0.3);
        u.dodging = true;
        return true;
      }
    }
    // Boss Raid: get out of a charge lane or a marked landing circle once it has been noticed
    var zone = AI.bossDangerAt(world, u);
    if (zone) {
      var ox, oz;
      if (zone.kind === 'lane') {
        // step sideways out of the lane, to whichever side is closer
        var rx = u.x - zone.x, rz = u.z - zone.z;
        var side = rx * zone.dz - rz * zone.dx >= 0 ? 1 : -1;
        var along = CC.clamp(rx * zone.dx + rz * zone.dz, 0, zone.len);
        var out = zone.w + u.radius + 1.2;
        ox = zone.x + zone.dx * along + zone.dz * side * out; oz = zone.z + zone.dz * along - zone.dx * side * out;
      } else {
        var za = Math.atan2(u.x - zone.x, u.z - zone.z);
        if (CC.dist(u.x, u.z, zone.x, zone.z) < 0.2) za = u.facing + Math.PI / 2;
        var zr = zone.r + u.radius + 1;
        ox = zone.x + Math.sin(za) * zr; oz = zone.z + Math.cos(za) * zr;
      }
      world.setMove(u, ox, oz, 0.3);
      u.dodging = true;
      return true;
    }
    // Disasters: step out of a circle where lightning is about to strike
    var bolt = AI.boltOver(world, u);
    if (bolt) {
      var la = Math.atan2(u.x - bolt.x, u.z - bolt.z);
      if (CC.dist(u.x, u.z, bolt.x, bolt.z) < 0.2) la = u.facing + Math.PI / 2;
      var lr = bolt.r + u.radius + 1;
      world.setMove(u, bolt.x + Math.sin(la) * lr, bolt.z + Math.cos(la) * lr, 0.3);
      u.dodging = true;
      return true;
    }
    var team = world.teams[u.team];
    var frac = u.hp / u.maxHp;
    var low = (u.type === 'tank' ? 0.25 : 0.3) * CC.AGGRO.retreatAt;
    if (u.retreating && (frac >= 0.8 || team.hq.hp <= 0)) u.retreating = false;
    if (!u.retreating && frac < low && !u.carrying && u.role !== 'build' && team.hq.hp > 0 &&
        CC.dist(u.x, u.z, team.hq.x, team.hq.z) > CC.BASE_HEAL_RADIUS - 2 && enemiesNear(world, u.team, u.x, u.z, 16)) {
      u.retreating = true;
      world.emit('unitRetreat', { unit: u.id, team: u.team });
    }
    if (u.retreating) {
      var s = AI.healSpot(world, u);
      world.setMove(u, s.x, s.z, 1);
      return true;
    }
    return false;
  };

  AI.act = function (world, u) {
    if (u.role !== 'attack') u.siege = null;
    if (AI.survive(world, u)) return;
    if (AI.chaseThief(world, u)) return;
    if (isMedic(u) && u.role !== 'build' && AI.tend(world, u)) return;
    var team = world.teams[u.team];
    var b = team.brain;
    var pad = team.pad;
    var w = CC.WEAPONS[u.weapon];
    var d;
    switch (u.role) {
      case 'build': {
        d = CC.dist(u.x, u.z, pad.x, pad.z);
        // AI: the whole stack, or just its pick from the top when that is a medic or there is no room for the bigger build
        var count = team.isPlayer && !world.autoPlayer ? b.buildCount :
          (b.targetSize === CC.MEDIC || world.buildBlocked(team, pad.crates.length) ? b.targetSize : 0);
        if (count && pad.crates.length < CC.costOf(count) && !u.carrying) { u.role = null; return; }
        if (d <= pad.r - 0.4) {
          if (u.carrying && (u.carrying.kind === 'repair' || pad.crates.length < CC.MAX_STACK)) world.tryDrop(u);
          var r = world.tryBuild(u, count || undefined);
          if (r.ok || pad.crates.length === 0 || /first/.test(r.reason || '')) u.role = null;
          u.moveTo = null;
        } else world.setMove(u, pad.x, pad.z, 0.8);
        return;
      }
      case 'gather': {
        // just dropped a crate under fire: fight back first, then go back for the crate
        if (u.fightBackUntil > world.time && !u.carrying) {
          if (engage(world, u, 14)) return;
          u.fightBackUntil = 0;
        }
        if (u.carrying) {
          d = CC.dist(u.x, u.z, pad.x, pad.z);
          if (d <= pad.r - 0.4) {
            if (u.carrying.kind === 'repair' || pad.crates.length < CC.MAX_STACK) { world.tryDrop(u); u.crateTarget = null; }
            u.moveTo = null;
          } else world.setMove(u, pad.x, pad.z, 0.8);
          return;
        }
        var playerSquad = team.isPlayer && !world.autoPlayer;
        var padFull = pad.crates.length >= CC.MAX_STACK || (!playerSquad && pad.crates.length >= CC.costOf(b.targetSize));
        if (!validCrateTarget(world, u, u.crateTarget)) {
          var steal = !padFull && !playerSquad && world.time > CC.AI_ATTACK_AFTER && world.rng.next() < b.stealChance;
          u.crateTarget = pickCrate(world, u, steal);
          // with a full pad only kits and armory crates are worth a trip
          if (padFull && u.crateTarget && u.crateTarget.kind === 'normal') u.crateTarget = null;
        }
        var c = u.crateTarget;
        if (!c) {
          if (!engage(world, u, 11)) AI.guardDuty(world, u);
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
        if (b.attackTeam === CC.BOSS_TEAM) {
          var boss = world.boss;
          if (!boss || !boss.alive) { u.role = 'defend'; return; }
          if (b.wave === 'rally' && aiControlled(world, team)) {
            if (engage(world, u, 8)) return;
            var rp0 = AI.rallyPoint(team, world);
            world.setMove(u, rp0.x, rp0.z, 2.5);
            return;
          }
          if (engage(world, u, 12)) return;
          world.setMove(u, boss.x, boss.z, Math.max(CC.BOSS.stompRange + 1.5, w.range * 0.7));
          return;
        }
        var tt = b.attackTeam != null ? world.teams[b.attackTeam] : null;
        if (!tt || !tt.alive) { u.role = 'defend'; u.siege = null; return; }
        var hq = tt.hq;
        if (b.wave === 'rally' && aiControlled(world, team)) {
          if (engage(world, u, 8)) return;
          var rp = AI.rallyPoint(team, world);
          world.setMove(u, rp.x, rp.z, 2.5);
          return;
        }
        // close to the target base: hit the building; otherwise fight back and keep pushing
        u.siege = CC.pointBoxDist(u.x, u.z, hq) < 20 ? tt.id : null;
        if (engage(world, u, u.siege != null ? 6 : 10)) return;
        // stay with the wave: whoever runs ahead waits for the rest
        if (b.waveCenter && aiControlled(world, team)) {
          var ahead = CC.dist(b.waveCenter.x, b.waveCenter.z, hq.x, hq.z) - CC.dist(u.x, u.z, hq.x, hq.z);
          if (ahead > 6 && u.siege == null) { u.moveTo = null; return; }
        }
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
        if (engage(world, u, 18, leash)) { u.escorting = null; return; }
        // raiders at home: hold the base; otherwise guard a carrier or walk the base
        if (b.threat) { u.escorting = null; if (CC.dist(u.x, u.z, spot.x, spot.z) > 1.2) world.setMove(u, spot.x, spot.z, 0.8); return; }
        AI.guardDuty(world, u);
        return;
      }
    }
  };

  AI.update = function (world, dt) {
    for (var t = 0; t < world.teams.length; t++) {
      var team = world.teams[t];
      if (!team.brain) continue;
      // your squad still listens to you after your base has fallen in a raid
      var fallen = !team.alive;
      if (fallen && !(world.raid && !aiControlled(world, team))) continue;
      team.brain.thinkT -= dt;
      if (team.brain.thinkT <= 0) {
        team.brain.thinkT = THINK;
        if (fallen) AI.fallenOrders(world, team); else AI.thinkTeam(world, team);
      }
    }
    for (var i = 0; i < world.units.length; i++) {
      var u = world.units[i];
      if (!u.alive || u.static || u.team === CC.BOSS_TEAM || world.isPlayerControlled(u)) continue;
      u.aiT -= dt;
      if (u.aiT > 0) continue;
      // AI teams react as fast as the difficulty allows; your squadmates at normal speed
      u.aiT = world.teams[u.team].isPlayer ? CC.DIFFICULTY.normal.think : world.difficulty.think;
      AI.act(world, u);
    }
  };

  CC.AI = AI;
})(typeof globalThis !== 'undefined' ? globalThis : this);
