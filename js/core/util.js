/* Crate Clash - small shared helpers (no DOM, no Three.js, so Node tests can load it). */
(function (root) {
  'use strict';
  var CC = root.CC || (root.CC = {});

  /** Seeded random numbers (mulberry32), so games and tests can be replayed. */
  CC.makeRng = function (seed) {
    var s = (seed >>> 0) || 1;
    function next() {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    return {
      next: next,
      range: function (a, b) { return a + (b - a) * next(); },
      int: function (a, b) { return a + Math.floor(next() * (b - a + 1)); },
      pick: function (arr) { return arr[Math.floor(next() * arr.length)]; },
      /** entries: [[value, weight], ...] */
      weighted: function (entries) {
        var total = 0, i;
        for (i = 0; i < entries.length; i++) total += entries[i][1];
        var r = next() * total;
        for (i = 0; i < entries.length; i++) {
          r -= entries[i][1];
          if (r < 0) return entries[i][0];
        }
        return entries[entries.length - 1][0];
      }
    };
  };

  CC.clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };

  CC.dist = function (ax, az, bx, bz) {
    var dx = ax - bx, dz = az - bz;
    return Math.sqrt(dx * dx + dz * dz);
  };

  /** Distance from a point to an axis-aligned box {x,z,w,d} (0 when inside). */
  CC.pointBoxDist = function (px, pz, b) {
    var dx = Math.max(Math.abs(px - b.x) - b.w / 2, 0);
    var dz = Math.max(Math.abs(pz - b.z) - b.d / 2, 0);
    return Math.sqrt(dx * dx + dz * dz);
  };

  CC.pointInBox = function (px, pz, b, pad) {
    pad = pad || 0;
    return Math.abs(px - b.x) <= b.w / 2 + pad && Math.abs(pz - b.z) <= b.d / 2 + pad;
  };

  /**
   * Segment a->b against box (slab test). Returns the entry fraction t in [0,1],
   * or -1 when the segment misses. A segment starting inside returns 0.
   */
  CC.segmentHitsBox = function (ax, az, bx, bz, b, pad) {
    pad = pad || 0;
    var minX = b.x - b.w / 2 - pad, maxX = b.x + b.w / 2 + pad;
    var minZ = b.z - b.d / 2 - pad, maxZ = b.z + b.d / 2 + pad;
    var dx = bx - ax, dz = bz - az;
    var t0 = 0, t1 = 1;
    var p = [-dx, dx, -dz, dz];
    var q = [ax - minX, maxX - ax, az - minZ, maxZ - az];
    for (var i = 0; i < 4; i++) {
      if (p[i] === 0) {
        if (q[i] < 0) return -1;
      } else {
        var r = q[i] / p[i];
        if (p[i] < 0) { if (r > t1) return -1; if (r > t0) t0 = r; }
        else { if (r < t0) return -1; if (r < t1) t1 = r; }
      }
    }
    return t0;
  };

  /** Shortest signed difference between two angles. */
  CC.angleDiff = function (a, b) {
    var d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
