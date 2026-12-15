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
  CC.CARRY_SLOW = 0.8;
  CC.MOBILE_CAP = 10;         // mobile units per team
  CC.TURRET_CAP = 3;
  CC.BUILD_COOLDOWN = 1.0;
  CC.HQ_HP = 2000;
  CC.REINFORCE_DELAY = 20;    // a team with fewer than REINFORCE_BELOW units gets a free trooper this often
  CC.REINFORCE_BELOW = 3;
  CC.REINFORCE_COOLDOWN = 30; // backup for a team that just lost its last unit
  CC.AI_ATTACK_AFTER = 100;   // AI teams do not launch attacks before this time (Normal; see DIFFICULTY.firstAttack)
  CC.START_UNITS = 4;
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

  /**
   * Arena layout. obstacles are boxes centered at x,z with width w (x) and depth d (z) and height h:
   * rocks are low cover, mountains are tall walls that funnel the fighting between the bases.
   * hills are walkable high ground: flat on top within r, sloping down to the ground at r2, h tall.
   */
  CC.MAP = {
    obstacles: [
      { x: -12, z: 6, w: 2, d: 7, h: 2.6 },
      { x: 12, z: 6, w: 2, d: 7, h: 2.6 },
      { x: -6, z: -11, w: 7, d: 2, h: 2.6 },
      { x: 6, z: -11, w: 7, d: 2, h: 2.6 },
      { x: -8, z: 20, w: 3, d: 3, h: 2.2 },
      { x: 8, z: 20, w: 3, d: 3, h: 2.2 },
      { x: -3.5, z: 9.5, w: 2.4, d: 1.2, h: 1.6 },
      { x: 3.5, z: 9.5, w: 2.4, d: 1.2, h: 1.6 },
      { x: -31, z: 6, w: 5, d: 11, h: 7, kind: 'mountain' },
      { x: 31, z: 6, w: 5, d: 11, h: 7, kind: 'mountain' },
      { x: 0, z: -30, w: 13, d: 5, h: 7, kind: 'mountain' },
      { x: -24, z: 26, w: 7, d: 6, h: 6, kind: 'mountain' },
      { x: 24, z: 26, w: 7, d: 6, h: 6, kind: 'mountain' }
    ],
    hills: [
      { x: 0, z: 1, r: 3.2, r2: 8, h: 2.4 },
      { x: -19, z: 12, r: 2.5, r2: 7, h: 2.2 },
      { x: 19, z: 12, r: 2.5, r2: 7, h: 2.2 },
      { x: 0, z: -19, r: 2.5, r2: 7, h: 2.2 }
    ]
  };

  CC.HIGH_GROUND = { per: 0.1, max: 2.4 }; // +10% range, tighter aim and more damage per unit of height over the target

  /*
   * vs = damage multiplier against each armor class (see UNIT_TYPES.armor; bases are 'structure').
   * Guns shred light infantry, rockets and cannons crack heavy armor, grenades and rockets break buildings.
   */
  CC.WEAPONS = {
    blaster: { name: 'Blaster', dmg: 7, cd: 0.45, range: 15, speed: 34, splash: 0, spread: 0.07, vs: { light: 1, heavy: 0.6, structure: 0.4 } },
    grenade: { name: 'Grenades', dmg: 30, cd: 1.4, range: 13, speed: 13, splash: 3, spread: 0.02, arc: true, vs: { light: 1, heavy: 0.8, structure: 1.25 } },
    minigun: { name: 'Minigun', dmg: 4, cd: 0.1, range: 14, speed: 40, splash: 0, spread: 0.1, vs: { light: 1.3, heavy: 0.6, structure: 0.3 } },
    rocket: { name: 'Rocket Launcher', dmg: 50, cd: 0.9, range: 18, speed: 22, splash: 2.6, spread: 0.02, ammo: 10, vs: { light: 0.6, heavy: 1.6, structure: 1.2 } },
    turretGun: { name: 'Turret Gun', dmg: 12, cd: 0.4, range: 20, speed: 40, splash: 0, spread: 0.03, vs: { light: 1, heavy: 0.8, structure: 0.5 } },
    hqGun: { name: 'Base Gun', dmg: 12, cd: 0.5, range: 18, speed: 38, splash: 0, spread: 0.05, vs: { light: 1, heavy: 0.8, structure: 0.5 } },
    cannon: { name: 'Tank Cannon', dmg: 60, cd: 1.8, range: 17, speed: 26, splash: 3, spread: 0.02, shell: true, vs: { light: 0.8, heavy: 1.3, structure: 1.2 } },
    // special guns from armory crates
    sniper: { name: 'Long Rifle', dmg: 55, cd: 1.7, range: 26, speed: 75, splash: 0, spread: 0.004, ammo: 8, vs: { light: 1.3, heavy: 0.7, structure: 0.3 } },
    scatter: { name: 'Scattergun', dmg: 7, cd: 0.85, range: 8.5, speed: 30, splash: 0, spread: 0.2, pellets: 7, ammo: 14, vs: { light: 1.2, heavy: 1, structure: 0.5 } }
  };

  CC.ARMORY_GUNS = ['sniper', 'scatter'];

  /** Damage multiplier of a weapon against an armor class. */
  CC.damageMult = function (weapon, armor) {
    var w = CC.WEAPONS[weapon];
    return w && w.vs && w.vs[armor] != null ? w.vs[armor] : 1;
  };

  /** Rough damage per second of a weapon against an armor class (used by the AI to size up fights). */
  CC.dps = function (weapon, armor) {
    var w = CC.WEAPONS[weapon];
    return w.dmg * (w.pellets ? w.pellets * 0.6 : 1) / w.cd * CC.damageMult(weapon, armor) * (w.splash ? 1.25 : 1);
  };

  /** Unit types. canCarry = can pick up crates. static = never moves. */
  CC.UNIT_TYPES = {
    trooper: { name: 'Trooper', hp: 100, speed: 6, radius: 0.45, height: 1.8, weapon: 'blaster', canCarry: true, armor: 'light' },
    grenadier: { name: 'Grenadier', hp: 110, speed: 5.5, radius: 0.45, height: 1.8, weapon: 'grenade', canCarry: true, armor: 'light' },
    heavy: { name: 'Heavy', hp: 220, speed: 4.6, radius: 0.6, height: 2.2, weapon: 'minigun', canCarry: true, armor: 'heavy' },
    turret: { name: 'Turret', hp: 300, speed: 0, radius: 0.8, height: 1.8, weapon: 'turretGun', canCarry: false, static: true, armor: 'structure' },
    tank: { name: 'Tank', hp: 600, speed: 3.6, radius: 1.25, height: 1.8, weapon: 'cannon', canCarry: false, armor: 'heavy' }
  };

  /** What a stack of N crates on your pad builds when you press Build. */
  CC.RECIPES = {
    1: { kind: 'weapon', weapon: 'rocket', name: 'Rocket Launcher' },
    2: { kind: 'unit', unit: 'trooper', name: 'Trooper' },
    3: { kind: 'unit', unit: 'grenadier', name: 'Grenadier' },
    4: { kind: 'unit', unit: 'heavy', name: 'Heavy' },
    5: { kind: 'unit', unit: 'turret', name: 'Turret' },
    6: { kind: 'unit', unit: 'tank', name: 'Tank' }
  };

  /**
   * Difficulty for the AI teams. aim = spread multiplier, think = seconds between unit decisions,
   * attackEdge = how much stronger than the defenders an AI wave wants to be before it attacks,
   * steal = chance an AI gatherer raids an enemy pad when it has no free crate.
   */
  CC.DIFFICULTY = {
    easy: { name: 'Easy', aim: 2.2, think: 0.5, attackEdge: 2, steal: 0.1, focus: false, firstAttack: 150 },
    normal: { name: 'Normal', aim: 1, think: 0.25, attackEdge: 1.5, steal: 0.3, focus: true, firstAttack: 100 },
    hard: { name: 'Hard', aim: 0.6, think: 0.15, attackEdge: 1.2, steal: 0.5, focus: true, firstAttack: 70 }
  };

  CC.ORDERS = ['follow', 'defend', 'attack', 'gather'];
  CC.ORDER_NAMES = { follow: 'Follow me', defend: 'Defend base', attack: 'Attack', gather: 'Gather crates' };
})(typeof globalThis !== 'undefined' ? globalThis : this);
