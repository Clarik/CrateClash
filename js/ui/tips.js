/* Crate Clash - the always-visible shortcut bar and the one-line tip for what you can do right now (no DOM, so tests can run it). */
(function (root) {
  'use strict';
  var CC = root.CC || (root.CC = {});

  /**
   * The keys along the bottom, short enough for one line. Each entry is [keys, what they do].
   * The simple screen shows only the few keys you need all the time: the tip line above it names
   * the rest (F to stab, E to pick up) the moment they matter, and H lists everything.
   */
  CC.keyBar = function (watching, detailed) {
    if (watching) {
      if (!detailed) return [['Tab', 'next team'], ['F', 'follow action'], ['WASD', 'camera'], ['H', 'help']];
      return [['1-4', 'speed'], ['Space', 'hold'], ['Tab', 'next team'], ['F', 'follow action'], ['WASD', 'camera'], ['H', 'help'], ['K', 'hide bar']];
    }
    if (!detailed) return [['WASD', 'move'], ['Click', 'shoot'], ['E', 'carry'], ['B', 'build'], ['1-7', 'build list'], ['H', 'help']];
    return [['WASD', 'move'], ['Click', 'shoot'], ['F', 'knife'], ['E', 'carry'], ['B', 'build'], ['1-7 ~', 'build list'], ['⇧1-4', 'orders'], ['Tab', 'switch'], ['H', 'help']];
  };

  /**
   * What the player can do this moment, most urgent first, as { key, text } (key may be null),
   * or null when there is nothing worth saying.
   */
  CC.contextTip = function (world) {
    if (world.spectator || world.result) return null;
    var u = world.playerUnit();
    var team = world.teams[0];
    if (!u) {
      if (world.raid && !team.alive) return { key: null, text: 'Your base and squad are gone. Watching your allies.' };
      return null;
    }
    var boss = world.boss;
    if (boss && boss.alive && world.bossBrain && world.bossBrain.windup && CC.dist(u.x, u.z, boss.x, boss.z) < CC.BOSS.stompRange + 2) {
      return { key: null, text: 'Step back! The boss is about to stomp.' };
    }
    // standing in one of the boss's warnings: its charge lane or where it will land or a shell will fall
    if (world.raid && CC.AI && CC.AI.bossDangerAt) {
      var zone = CC.AI.bossDangerAt(world, u, 0);
      if (zone) return { key: null, text: zone.kind === 'lane' ? 'Sidestep! The boss is about to charge through here.' : 'Move! Something heavy is about to land here.' };
    }
    // lightning is about to strike where you stand
    var dz = world.disaster;
    if (dz && dz.bolts) {
      for (var b = 0; b < dz.bolts.length; b++) {
        if (CC.dist(u.x, u.z, dz.bolts[b].x, dz.bolts[b].z) - u.radius <= dz.bolts[b].r + 0.3) return { key: null, text: 'Move! Lightning is about to strike here.' };
      }
    }
    var w = CC.WEAPONS[u.weapon];
    if (u.slam) return { key: null, text: 'Hammer coming down...' };
    // an enemy at arm's length: the knife
    if (u.knife && !w.melee && !u.carrying && (world.lungeTarget ? world.lungeTarget(u) : world.knifeTarget(u))) return { key: 'F', text: 'stab with your knife' };
    var onPad = team.alive && CC.dist(u.x, u.z, team.pad.x, team.pad.z) <= team.pad.r;
    if (u.carrying) {
      if (u.carrying.kind === 'repair') return onPad ? { key: 'E', text: 'drop the kit to repair your base' } : { key: null, text: 'Take the repair kit to your pad' };
      if (!team.alive) return { key: 'E', text: 'drop the crate (your pad is gone)' };
      if (u.carrying.stolenFrom != null && !onPad) return { key: null, text: 'Stolen crate! Get it home before ' + world.teams[u.carrying.stolenFrom].name + ' catches you' };
      return onPad ? { key: 'E', text: 'stack the crate on your pad' } : { key: null, text: 'Carry the crate to your pad, then press E' };
    }
    if (onPad && team.pad.crates.length > 0) {
      return { key: 'B', text: 'build a ' + world.padRecipe(team).name + ' (' + team.pad.crates.length + ' crates)' };
    }
    if (u.canCarry) {
      // standing on an enemy pad with crates on it: steal the top one
      var foe = world.padAt ? world.padAt(u.x, u.z) : null;
      if (foe && foe.team !== u.team && foe.crates.length && world.hostile(u.team, foe.team)) {
        return { key: 'E', text: "steal a crate from " + world.teams[foe.team].name + "'s pad (carry it home)" };
      }
      for (var i = 0; i < world.crates.length; i++) {
        var c = world.crates[i];
        if (c.state === 'ground' && CC.dist(u.x, u.z, c.x, c.z) <= CC.PICKUP_RANGE + 0.6) {
          return { key: 'E', text: c.kind === 'armory' ? 'open the armory crate (a special weapon)' : (c.kind === 'repair' ? 'pick up the repair kit' : 'pick up the crate') };
        }
      }
    }
    if (w.mend && !world.autoAim && world.findPatient(u)) return { key: 'Click', text: 'throw healing acid at your hurt squad' };
    if (w.melee) return { key: 'Click', text: (w.melee === 'slam' ? 'slam (hits everyone around you)' : 'swing (hits everyone in front)') + ' · ' + u.ammo + ' left' };
    if (world.raid && !team.alive) return { key: null, text: 'Your base fell. Fight on beside your allies!' };
    return null;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
