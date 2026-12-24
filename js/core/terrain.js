/* Crate Clash - terrain height: hills you can climb for an edge, and line-of-fire checks over them. */
(function (root) {
  'use strict';
  var CC = root.CC || (root.CC = {});

  function smooth(t) { return t * t * (3 - 2 * t); }

  /** Ground height at a point (0 on the flat). Overlapping hills take the higher one. */
  CC.heightAt = function (x, z) {
    var hills = CC.MAP.hills, best = 0;
    for (var i = 0; i < hills.length; i++) {
      var h = hills[i];
      var dx = x - h.x, dz = z - h.z;
      var d2 = dx * dx + dz * dz;
      if (d2 >= h.r2 * h.r2) continue;
      var d = Math.sqrt(d2);
      var y = d <= h.r ? h.h : h.h * smooth(1 - (d - h.r) / (h.r2 - h.r));
      if (y > best) best = y;
    }
    return best;
  };

  /** Height of the top of an obstacle box (it sits on the ground at its center). */
  CC.solidTop = function (b) {
    return (b.h != null ? b.h : 3) + CC.heightAt(b.x, b.z);
  };

  /** True if the straight segment between two points passes near any hill (cheap pre-check). */
  function nearHill(ax, az, bx, bz) {
    var hills = CC.MAP.hills;
    var dx = bx - ax, dz = bz - az, len2 = dx * dx + dz * dz;
    for (var i = 0; i < hills.length; i++) {
      var h = hills[i];
      var t = len2 > 0 ? CC.clamp(((h.x - ax) * dx + (h.z - az) * dz) / len2, 0, 1) : 0;
      var px = ax + dx * t - h.x, pz = az + dz * t - h.z;
      if (px * px + pz * pz < h.r2 * h.r2) return true;
    }
    return false;
  }

  /**
   * Does the ground stay below a straight line from (ax, ay, az) to (bx, by, bz)?
   * The very ends are skipped so units standing on a slope can still see past their own feet.
   */
  CC.terrainClear = function (ax, ay, az, bx, by, bz) {
    if (!nearHill(ax, az, bx, bz)) return true;
    var len = CC.dist(ax, az, bx, bz);
    var n = Math.max(2, Math.ceil(len / 0.6));
    for (var i = 1; i < n; i++) {
      var t = i / n;
      if (t * len < 0.7 || (1 - t) * len < 0.7) continue;
      var y = ay + (by - ay) * t;
      if (CC.heightAt(ax + (bx - ax) * t, az + (bz - az) * t) > y + 0.05) return false;
    }
    return true;
  };

  /**
   * Where a ray going down from (ox, oy, oz) along (dx, dy, dz) first meets the arena's ground, or null if it misses it.
   * Walks the ray in small steps through the height of the hills, then closes in on the spot.
   */
  CC.groundAlongRay = function (ox, oy, oz, dx, dy, dz) {
    if (!(dy < -1e-6)) return null;
    var half = CC.WORLD.half, top = 0;
    CC.MAP.hills.forEach(function (h) { top = Math.max(top, h.h); });
    function under(t) {
      var x = ox + dx * t, z = oz + dz * t;
      return Math.abs(x) <= half && Math.abs(z) <= half && oy + dy * t <= CC.heightAt(x, z) + 1e-9;
    }
    var from = Math.max(0, (top - oy) / dy), to = Math.max(from, -oy / dy); // between hilltop height and the flat
    var n = CC.clamp(Math.ceil((to - from) * Math.sqrt(dx * dx + dz * dz) / 0.2), 1, 600);
    var a = from, b = -1;
    for (var i = 0; i <= n; i++) {
      var t = from + (to - from) * i / n;
      if (under(t)) { b = t; break; }
      a = t;
    }
    if (b < 0) return null;
    for (var k = 0; k < 14; k++) { var m = (a + b) / 2; if (under(m)) b = m; else a = m; }
    return { x: ox + dx * b, z: oz + dz * b };
  };

  /** How much higher a shooter stands than its target, capped (0 when lower). */
  CC.heightEdge = function (sx, sz, tx, tz) {
    return CC.clamp(CC.heightAt(sx, sz) - CC.heightAt(tx, tz), 0, CC.HIGH_GROUND.max);
  };

  /** Range, aim and damage factor from standing above the target (1 = level ground). */
  CC.highGroundFactor = function (sx, sz, tx, tz) {
    return 1 + CC.heightEdge(sx, sz, tx, tz) * CC.HIGH_GROUND.per;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
