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
  CC.HQ_HP = 1000;
  CC.REINFORCE_DELAY = 20;    // a team with fewer than REINFORCE_BELOW units gets a free trooper this often
  CC.REINFORCE_BELOW = 3;
  CC.REINFORCE_COOLDOWN = 30; // backup for a team that just lost its last unit
  CC.AI_ATTACK_AFTER = 75;    // AI teams do not launch attacks before this time
  CC.START_UNITS = 4;

  /** Player is team 0. Bases sit 30 units from the center. */
  CC.TEAMS = [
    { id: 0, name: 'Blue', color: 0x3b82f6, css: '#3b82f6', isPlayer: true, base: { x: 0, z: 30 } },
    { id: 1, name: 'Red', color: 0xe5484d, css: '#e5484d', isPlayer: false, base: { x: -24, z: -18 }, attackAt: 5 },
    { id: 2, name: 'Gold', color: 0xf5a524, css: '#f5a524', isPlayer: false, base: { x: 24, z: -18 }, attackAt: 6 }
  ];

  /** Rock walls. Boxes are centered at x,z with width w (x) and depth d (z). */
  CC.MAP = {
    obstacles: [
      { x: 0, z: 0, w: 4, d: 4, h: 3.2 },
      { x: -12, z: 6, w: 2, d: 7, h: 2.6 },
      { x: 12, z: 6, w: 2, d: 7, h: 2.6 },
      { x: -6, z: -11, w: 7, d: 2, h: 2.6 },
      { x: 6, z: -11, w: 7, d: 2, h: 2.6 },
      { x: -20, z: 14, w: 5, d: 2, h: 2.4 },
      { x: 20, z: 14, w: 5, d: 2, h: 2.4 },
      { x: 0, z: -27, w: 8, d: 2, h: 2.4 },
      { x: -30, z: 2, w: 2, d: 6, h: 2.4 },
      { x: 30, z: 2, w: 2, d: 6, h: 2.4 },
      { x: -8, z: 20, w: 3, d: 3, h: 2.2 },
      { x: 8, z: 20, w: 3, d: 3, h: 2.2 }
    ]
  };

  /**
   * Weapons. range in world units, cd = seconds between shots, speed of the shot,
   * splash = blast radius (0 = single target), arc = lobbed over walls.
   */
  CC.WEAPONS = {
    blaster: { name: 'Blaster', dmg: 7, cd: 0.45, range: 15, speed: 34, splash: 0, spread: 0.07 },
    grenade: { name: 'Grenades', dmg: 30, cd: 1.4, range: 13, speed: 13, splash: 3, spread: 0.02, arc: true },
    minigun: { name: 'Minigun', dmg: 4, cd: 0.1, range: 14, speed: 40, splash: 0, spread: 0.1 },
    rocket: { name: 'Rocket Launcher', dmg: 50, cd: 0.9, range: 18, speed: 22, splash: 2.6, spread: 0.02, ammo: 10 },
    turretGun: { name: 'Turret Gun', dmg: 12, cd: 0.4, range: 20, speed: 40, splash: 0, spread: 0.03 },
    hqGun: { name: 'Base Gun', dmg: 9, cd: 0.5, range: 16, speed: 38, splash: 0, spread: 0.05 },
    cannon: { name: 'Cannon', dmg: 60, cd: 1.8, range: 17, speed: 26, splash: 3, spread: 0.02 }
  };

  /** Unit types. canCarry = can pick up crates. static = never moves. */
  CC.UNIT_TYPES = {
    trooper: { name: 'Trooper', hp: 100, speed: 6, radius: 0.45, height: 1.8, weapon: 'blaster', canCarry: true },
    grenadier: { name: 'Grenadier', hp: 110, speed: 5.5, radius: 0.45, height: 1.8, weapon: 'grenade', canCarry: true },
    heavy: { name: 'Heavy', hp: 220, speed: 4.6, radius: 0.6, height: 2.2, weapon: 'minigun', canCarry: true },
    turret: { name: 'Turret', hp: 300, speed: 0, radius: 0.8, height: 1.8, weapon: 'turretGun', canCarry: false, static: true },
    tank: { name: 'Tank', hp: 600, speed: 3.6, radius: 1.25, height: 1.8, weapon: 'cannon', canCarry: false }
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

  CC.ORDERS = ['follow', 'defend', 'attack', 'gather'];
  CC.ORDER_NAMES = { follow: 'Follow me', defend: 'Defend base', attack: 'Attack', gather: 'Gather crates' };
})(typeof globalThis !== 'undefined' ? globalThis : this);
