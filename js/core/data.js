/* Crate Clash - game data: arena, teams, units, weapons and the crate recipes. */
(function (root) {
  'use strict';
  var CC = root.CC || (root.CC = {});

  CC.WORLD = { size: 72, half: 36 };

  CC.GRAVITY = 18;
  CC.UNIT_INFLATE = 0.55;     // how far paths keep from walls
  CC.PAD_RADIUS = 2.4;        // stand this close to a pad to stack, take or build
  CC.PICKUP_RANGE = 1.5;      // reach for a crate on the ground
  CC.MAX_STACK = 6;           // crates a pad can hold
  CC.CRATE_SIZE = 0.9;
  CC.CRATE_FALL_SPEED = 4.5;
  CC.CRATE_DROP_HEIGHT = 16;
  CC.CRATE_INTERVAL = 2.0;    // seconds between crate drops
  CC.MAX_FREE_CRATES = 15;    // crates allowed in the field (not on pads)
  CC.START_CRATES = 2;          // in the middle, plus HOME_CRATES near each base
  CC.HOME_CRATES = 2;
  CC.CRATE_ZONE = 27;         // crates land within this radius of the center
  CC.CARRY_SLOW = 0.8;        // carrying a crate: 20% slower
  CC.FOLLOW_KEEP = 0.2;
  // a thief carrying a crate stolen from our pad is chased by up to `chasers` units while within `range` of our base
  CC.THIEF_CHASE = { chasers: 2, range: 34 };
  // auto aim for your unit: how often it looks for the closest enemy, how long a new target takes to line up
  // (it leads a moving target as much as the AI does on Normal)
  CC.AUTO_AIM = { scan: 0.15, settle: 0.25 };
  // an AI carrier drops its crate and fights back after this many hits in `secs` seconds, or after losing
  // this share of its health while carrying; not within `nearPad` of its own pad, where it finishes the delivery
  CC.CARRIER_FIGHT = { hits: 3, secs: 4, hurt: 0.25, nearPad: 4, fightFor: 8 };       // share of your squad that keeps fetching crates while the rest follow you
  CC.MOBILE_CAP = 10;         // mobile units per team
  CC.TURRET_CAP = 3;
  CC.BUILD_COOLDOWN = 1.0;
  CC.HQ_HP = 1000;            // base health in a versus match (lower keeps 1-on-1 near 4-5 minutes)
  CC.RAID_HQ_HP = 2000;       // base health in Boss Raid, where the Titan has to be held off
  CC.REINFORCE_DELAY = 20;    // a team with fewer than REINFORCE_BELOW units gets a free trooper this often
  CC.REINFORCE_BELOW = 3;
  CC.REINFORCE_COOLDOWN = 30; // backup for a team that just lost its last unit
  // a base calls backup each time it falls past another quarter of its health (75%, 50%, 25%), once each
  CC.BASE_BACKUP = { at: [0.75, 0.5, 0.25], units: ['trooper', 'trooper'], ranks: [1, 1, 2] };
  // Endless War: no winner. A base knocked out goes offline for downTime seconds, then comes back
  // at full health; a base under attack calls backup at most every backupCd seconds; no team may
  // field more than unitCap units, so a long session stays playable.
  // A base that comes back is shielded for shield seconds and sends out its backup at once, so a
  // team camping outside cannot knock it straight back down.
  CC.ENDLESS = { downTime: 20, backupCd: 20, backup: ['trooper', 'trooper'], unitCap: 20, shield: 15 };
  // how hard every AI squad (yours included) fights: earlier and bolder waves, a wider eye for enemies,
  // fewer called-off attacks, and later retreats to heal
  CC.AGGRO = { firstAttack: 0.7, edge: 0.8, regroup: 8, rallyMax: 10, giveUp: 0.45, engage: 1.3, retreatAt: 0.75, pileOn: 1.6 };
  CC.AI_ATTACK_AFTER = 100;   // AI teams do not launch attacks before this time (Normal; see DIFFICULTY.firstAttack)
  CC.START_UNITS = 4;
  CC.OVERTIME = 600;          // watched matches: after 10 minutes every base crumbles ...
  CC.OVERTIME_DECAY = 6;      // ... by this many hp a second, so every match ends
  CC.REPAIR_CHANCE = 0.1;     // share of dropped crates that are repair kits
  CC.ARMORY_CHANCE = 0.08;    // ... and armory crates, which hand the unit that grabs them a special gun
  CC.REPAIR_HQ = 300;         // a repair kit dropped on your own pad fixes this much of your base
  CC.REPAIR_HEAL = 0.6;       // ... and heals units near the base by this share of their max health
  CC.REPAIR_RADIUS = 12;
  CC.BASE_HEAL = 5;           // hp per second for units resting near their own base
  CC.BASE_HEAL_RADIUS = 10;
  CC.BASE_HEAL_DELAY = 3;     // seconds without being hit before resting heals

  /** Player is team 0. Bases sit 30 units from the center. */
  CC.TEAMS = [
    { id: 0, name: 'Blue', color: 0x3b82f6, css: '#3b82f6', isPlayer: true, base: { x: 0, z: 30 } },
    { id: 1, name: 'Red', color: 0xe5484d, css: '#e5484d', isPlayer: false, base: { x: -24, z: -18 }, style: 'raider' },
    { id: 2, name: 'Gold', color: 0xf5a524, css: '#f5a524', isPlayer: false, base: { x: 24, z: -18 }, style: 'builder' }
  ];

  // Arena layouts live in maps.js (CC.MAPS); CC.MAP is the one in play.

  CC.HIGH_GROUND = { per: 0.1, max: 2.4 }; // +10% range, tighter aim and more damage per unit of height over the target

  /*
   * vs = damage multiplier against each armor class (see UNIT_TYPES.armor; bases are 'structure').
   * Guns shred light infantry, rockets and cannons crack heavy armor, grenades and rockets break buildings.
   */
  CC.WEAPONS = {
    blaster: { name: 'Blaster', dmg: 7, cd: 0.45, range: 15, speed: 21, splash: 0, spread: 0.07, vs: { light: 1, heavy: 0.6, structure: 0.4 } },
    grenade: { name: 'Grenades', dmg: 30, cd: 1.4, range: 13, speed: 13, splash: 3, spread: 0.02, arc: true, vs: { light: 1, heavy: 0.8, structure: 1.25 } },
    minigun: { name: 'Minigun', dmg: 3, cd: 0.1, range: 14, speed: 24, splash: 0, spread: 0.05, vs: { light: 1.3, heavy: 0.6, structure: 0.3 } },
    rocket: { name: 'Rocket Launcher', dmg: 50, cd: 0.9, range: 18, speed: 17, splash: 2.6, spread: 0.02, ammo: 10, vs: { light: 0.6, heavy: 1.6, structure: 1.2 } },
    turretGun: { name: 'Turret Gun', dmg: 12, cd: 0.4, range: 20, speed: 25, splash: 0, spread: 0.03, vs: { light: 1, heavy: 0.8, structure: 0.5 } },
    hqGun: { name: 'Base Gun', dmg: 12, cd: 0.5, range: 18, speed: 23, splash: 0, spread: 0.05, vs: { light: 1, heavy: 0.8, structure: 0.5 } },
    cannon: { name: 'Tank Cannon', dmg: 60, cd: 1.8, range: 17, speed: 19, splash: 3, spread: 0.02, shell: true, vs: { light: 0.8, heavy: 1.3, structure: 1.2 } },
    // the medic's flask: lobbed over walls, it bursts into a puddle of healing acid (CC.ACID). dmg = what a whole puddle does to an enemy
    flask: { name: 'Healing Acid', dmg: 24, cd: 2.5, range: 13, speed: 13, splash: 3, spread: 0.02, arc: true, mend: true, vs: { light: 1, heavy: 0.6, structure: 0 } },
    // the raid boss's guns
    bossCannon: { name: 'Titan Mortar', dmg: 70, cd: 1.6, range: 24, speed: 15, splash: 3.5, spread: 0.05, arc: true, vs: { light: 1, heavy: 0.9, structure: 1.4 } },
    bossRocket: { name: 'Titan Rockets', dmg: 40, cd: 9, range: 26, speed: 18, splash: 2.2, spread: 0.08, vs: { light: 1, heavy: 1, structure: 1.2 } },
    droneGun: { name: 'Drone Zapper', dmg: 6, cd: 0.6, range: 11, speed: 20, splash: 0, spread: 0.09, vs: { light: 1, heavy: 0.7, structure: 0.6 } },
    // special guns from armory crates
    sniper: { name: 'Long Rifle', dmg: 55, cd: 1.7, range: 26, speed: 55, splash: 0, spread: 0.004, ammo: 8, vs: { light: 1.3, heavy: 0.7, structure: 0.3 } },
    scatter: { name: 'Scattergun', dmg: 7, cd: 0.85, range: 8.5, speed: 24, splash: 0, spread: 0.2, pellets: 7, ammo: 14, vs: { light: 1.2, heavy: 1, structure: 0.5 } },
    /*
     * Melee: range is the reach past the edge of the target. 'stab' hits the one enemy in front,
     * 'sweep' hits everyone in a cone in front (sweep = half-angle), 'slam' winds up and then hits
     * everyone in a circle around the wielder and throws them back. Sweeps and slams hit allies in Boss Raid.
     * ammo on a melee weapon is how many swings it lasts before it breaks.
     */
    sword: { name: 'Sword', dmg: 34, cd: 0.6, range: 2.4, speed: 1, splash: 0, spread: 0, melee: 'sweep', sweep: 0.9, ammo: 30, vs: { light: 1.15, heavy: 0.85, structure: 0.35 } },
    hammer: { name: 'Slam Hammer', dmg: 58, cd: 1.5, range: 3.2, speed: 1, splash: 0, spread: 0, melee: 'slam', windup: 0.4, knock: 2.4, ammo: 14, vs: { light: 1, heavy: 1.15, structure: 0.9 } },
    // every infantry unit also carries a knife: F to stab (the AI stabs whatever comes close)
    knife: { name: 'Knife', dmg: 40, cd: 0.7, range: 1.5, speed: 1, splash: 0, spread: 0, melee: 'stab', sweep: 1.4, lunge: 1.2, vs: { light: 1, heavy: 0.7, structure: 0.15 } }
  };

  /*
   * Healing acid: mends the thrower's side (allied teams too) and stings enemies; bases feel nothing. splashHeal and
   * splashBurn on landing, then heal and burn every `pulse` seconds while the puddle lasts. Puddles on top of each
   * other do not add up. A medic throws at friends below hurtBelow of their health.
   */
  CC.ACID = { r: 3, secs: 4, pulse: 0.5, splashHeal: 20, heal: 5, splashBurn: 8, burn: 2, hurtBelow: 0.9 };

  CC.ARMORY_GUNS = ['sniper', 'scatter', 'sword', 'hammer'];

  /** Damage multiplier of a weapon against an armor class. */
  CC.damageMult = function (weapon, armor) {
    var w = CC.WEAPONS[weapon];
    return w && w.vs && w.vs[armor] != null ? w.vs[armor] : 1;
  };

  /** Rough damage per second of a weapon against an armor class (used by the AI to size up fights). */
  CC.dps = function (weapon, armor) {
    var w = CC.WEAPONS[weapon];
    return w.dmg * (w.pellets ? w.pellets * 0.6 : 1) / w.cd * CC.damageMult(weapon, armor) * (w.splash || w.melee === 'slam' || w.melee === 'sweep' ? 1.25 : 1);
  };

  /** Unit types. canCarry = can pick up crates (and special guns). knife = has a knife all the same. static = never moves. */
  CC.UNIT_TYPES = {
    trooper: { name: 'Trooper', hp: 100, speed: 6, radius: 0.45, height: 1.8, weapon: 'blaster', canCarry: true, armor: 'light' },
    grenadier: { name: 'Grenadier', hp: 110, speed: 5.5, radius: 0.45, height: 1.8, weapon: 'grenade', canCarry: true, armor: 'light' },
    heavy: { name: 'Heavy', hp: 220, speed: 4.6, radius: 0.6, height: 2.2, weapon: 'minigun', canCarry: true, armor: 'heavy' },
    medic: { name: 'Medic', hp: 100, speed: 5.8, radius: 0.45, height: 1.8, weapon: 'flask', canCarry: false, knife: true, armor: 'light' },
    turret: { name: 'Turret', hp: 300, speed: 0, radius: 0.8, height: 1.8, weapon: 'turretGun', canCarry: false, static: true, armor: 'structure' },
    tank: { name: 'Tank', hp: 600, speed: 3.6, radius: 1.25, height: 1.8, weapon: 'cannon', canCarry: false, armor: 'heavy' },
    // Boss Raid only: the boss and the drones it calls in
    boss: { name: 'Junk Titan', hp: 4000, speed: 2.3, radius: 2.3, height: 5, weapon: 'bossCannon', canCarry: false, armor: 'heavy', boss: true },
    drone: { name: 'Scrap Drone', hp: 90, speed: 6.5, radius: 0.4, height: 1.3, weapon: 'droneGun', canCarry: false, armor: 'light' }
  };

  /*
   * Boss Raid: every team is on the same side against the Junk Titan, and friendly fire is on.
   * hp = base + perTeam x teams. It walks in at arriveAt, changes phase at 66% and 33% health,
   * and grows angrier after enrageAt so a raid always ends.
   */
  CC.BOSS_TEAM = 8;              // team id of the boss and its drones (never a real team)
  CC.BOSS = { name: 'Junk Titan', color: 0x6b6f78, css: '#ff7a3d', hpByTeams: { 1: 7000, 2: 11500, 3: 22000, 4: 52000 }, levels: { easy: { hp: 0.85, dmg: 0.9 }, normal: { hp: 1, dmg: 1 }, hard: { hp: 1.05, dmg: 1.0 } }, arriveAt: 75, phases: [0.66, 0.33], stompRange: 6, stompDmg: 120, stompWindup: 1.1, stompCd: 5, salvoCd: 7, salvoRockets: 6, drones: 2, dronesPerTeam: 1, droneCap: 10, droneEvery: 25, enrageAt: 720,
    // v4.8 moves: picked at random every few seconds, each with about a second of warning
    moveGap: [3, 7], tell: 1, chargeSpeed: 13, chargeLen: 22, chargeDmg: 60, leapTime: 0.8, leapR: 5, leapDmg: 75,
    rainShells: 7, rainR: 2.6, rainDmg: 35, rainSpread: 7, rainGap: 0.18,
    // v4.9: left alone for boredAfter seconds it turns on a base; and now and then it leaps onto one (a base smash)
    boredAfter: 10, smashR: 5.5, smashDmg: 70, smashBaseDmg: 350, smashWeight: 2, smashWeightBase: 4 };

  /**
   * Squad veterans: units that cost 1 to 4 crates (troopers, grenadiers, heavies) rank up by knocking out
   * enemy units. Each rank adds a share of the unit's health and damage. Turrets and tanks never rank up,
   * and a rank is lost with the unit.
   */
  CC.VETERAN = { kills: [2, 5, 10], bonus: 0.15, maxCrates: 4 };

  // What a stack of N crates on your pad builds, by its key on the build list. 1 to 6 cost that many crates. A build
  // with its own cost (the medic) shares its stack with another one, so it is only made when the list asks for it.
  // blurb: what each build is and what it is good at, shown as a hint when you add it to your build list and in the help panel
  CC.RECIPES = {
    1: { kind: 'weapon', weapon: 'rocket', name: 'Rocket Launcher', short: 'Rockets', blurb: 'Not a troop: a squadmate swaps their gun for 10 rockets. Splash; strong vs tanks, heavies and bases.' },
    2: { kind: 'unit', unit: 'trooper', name: 'Trooper', blurb: 'Quick, cheap rifleman who carries crates. Good vs other troops, weak vs armor.' },
    3: { kind: 'unit', unit: 'grenadier', name: 'Grenadier', blurb: 'Lobs grenades over cover and carries crates. Best at breaking bases and groups of troops.' },
    4: { kind: 'unit', unit: 'heavy', name: 'Heavy', blurb: 'Tough and slower, with a fast minigun; carries crates. Shreds troops, only scratches armor.' },
    5: { kind: 'unit', unit: 'turret', name: 'Turret', blurb: 'A long-range gun that never moves. Guards your base and pad.' },
    6: { kind: 'unit', unit: 'tank', name: 'Tank', blurb: 'Slow and very tough, with a big splash cannon; cannot carry crates. Breaks armor, turrets and bases.' },
    7: { kind: 'unit', unit: 'medic', cost: 3, name: 'Medic', blurb: 'Costs 3 crates. Throws healing acid: its puddle mends your side and stings enemies. Cannot carry crates.' }
  };

  CC.MEDIC = 7;               // the medic's key on the build list
  CC.RECIPE_COUNT = 7;

  /** How many crates a build uses. */
  CC.costOf = function (n) { return CC.RECIPES[n].cost || +n; };

  /** Whether a unit type can become a veteran: only units built from 4 crates or fewer. */
  CC.canRankUp = function (type) {
    for (var n = 1; n <= CC.RECIPE_COUNT; n++) if (CC.RECIPES[n].kind === 'unit' && CC.RECIPES[n].unit === type) return CC.costOf(n) <= CC.VETERAN.maxCrates;
    return false;
  };

  /** The rank (0 to 3) for a number of knockouts. */
  CC.rankFor = function (kills) {
    var r = 0;
    while (r < CC.VETERAN.kills.length && kills >= CC.VETERAN.kills[r]) r++;
    return r;
  };

  /**
   * Difficulty for the AI teams. aim = spread multiplier, think = seconds between unit decisions,
   * attackEdge = how much stronger than the defenders an AI wave wants to be before it attacks,
   * steal = chance an AI gatherer raids an enemy pad when it has no free crate,
   * lead = how much of a moving target's motion the AI aims ahead for (1 = perfect, so a strafe never helps).
   */
  CC.DIFFICULTY = {
    easy: { name: 'Easy', aim: 2.2, think: 0.5, attackEdge: 2, steal: 0.1, focus: false, firstAttack: 150, lead: 0.45 },
    normal: { name: 'Normal', aim: 1, think: 0.25, attackEdge: 1.5, steal: 0.3, focus: true, firstAttack: 100, lead: 0.75 },
    hard: { name: 'Hard', aim: 0.6, think: 0.15, attackEdge: 1.2, steal: 0.5, focus: true, firstAttack: 70, lead: 0.9 }
  };

  CC.ORDERS = ['follow', 'defend', 'attack', 'gather'];
  CC.ORDER_NAMES = { follow: 'Follow me', defend: 'Defend base', attack: 'Attack', gather: 'Gather crates' };
})(typeof globalThis !== 'undefined' ? globalThis : this);
