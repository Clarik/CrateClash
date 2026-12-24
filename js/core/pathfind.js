/* Crate Clash - grid A* pathfinding over the arena. */
(function (root) {
  'use strict';
  var CC = root.CC || (root.CC = {});

  /**
   * size: arena width in world units, cell: cell size, solids: boxes {x,z,w,d},
   * inflate: extra clearance around each box so units do not scrape walls.
   */
  function Grid(size, cell, solids, inflate) {
    this.size = size;
    this.cell = cell;
    this.half = size / 2;
    this.n = Math.ceil(size / cell);
    this.blocked = new Uint8Array(this.n * this.n);
    for (var cz = 0; cz < this.n; cz++) {
      for (var cx = 0; cx < this.n; cx++) {
        var w = this.worldOf(cx, cz);
        var edge = this.half - inflate;
        var blocked = Math.abs(w.x) > edge || Math.abs(w.z) > edge;
        for (var i = 0; !blocked && i < solids.length; i++) {
          if (CC.pointInBox(w.x, w.z, solids[i], inflate)) blocked = true;
        }
        this.blocked[cz * this.n + cx] = blocked ? 1 : 0;
      }
    }
  }

  /** This grid with round things standing on it as well ({x, z, radius}, such as turrets), keeping `clear` away from their edges. */
  Grid.prototype.withRound = function (things, clear) {
    var g = Object.create(Grid.prototype);
    g.size = this.size; g.cell = this.cell; g.half = this.half; g.n = this.n;
    g.blocked = this.blocked.slice();
    for (var i = 0; i < things.length; i++) {
      var t = things[i], r = t.radius + clear;
      var a = this.cellOf(t.x - r, t.z - r), b = this.cellOf(t.x + r, t.z + r);
      for (var cz = a.cz; cz <= b.cz; cz++) for (var cx = a.cx; cx <= b.cx; cx++) {
        var w = this.worldOf(cx, cz);
        if (CC.dist(w.x, w.z, t.x, t.z) < r) g.blocked[cz * this.n + cx] = 1;
      }
    }
    return g;
  };

  Grid.prototype.cellOf = function (x, z) {
    var cx = Math.floor((x + this.half) / this.cell);
    var cz = Math.floor((z + this.half) / this.cell);
    return { cx: CC.clamp(cx, 0, this.n - 1), cz: CC.clamp(cz, 0, this.n - 1) };
  };

  Grid.prototype.worldOf = function (cx, cz) {
    return { x: -this.half + (cx + 0.5) * this.cell, z: -this.half + (cz + 0.5) * this.cell };
  };

  Grid.prototype.isBlockedCell = function (cx, cz) {
    if (cx < 0 || cz < 0 || cx >= this.n || cz >= this.n) return true;
    return this.blocked[cz * this.n + cx] === 1;
  };

  Grid.prototype.isBlocked = function (x, z) {
    var c = this.cellOf(x, z);
    return this.isBlockedCell(c.cx, c.cz);
  };

  /** Nearest open cell to (cx,cz), searching outward ring by ring. */
  Grid.prototype.nearestOpen = function (cx, cz) {
    if (!this.isBlockedCell(cx, cz)) return { cx: cx, cz: cz };
    for (var r = 1; r < this.n; r++) {
      var best = null, bestD = Infinity;
      for (var dz = -r; dz <= r; dz++) {
        for (var dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          var x = cx + dx, z = cz + dz;
          if (this.isBlockedCell(x, z)) continue;
          var d = dx * dx + dz * dz;
          if (d < bestD) { bestD = d; best = { cx: x, cz: z }; }
        }
      }
      if (best) return best;
    }
    return null;
  };

  /** True when a unit can walk straight from a to b without entering a blocked cell. */
  Grid.prototype.lineClear = function (ax, az, bx, bz) {
    var d = CC.dist(ax, az, bx, bz);
    var steps = Math.max(1, Math.ceil(d / (this.cell * 0.25)));
    for (var i = 1; i <= steps; i++) {
      var t = i / steps;
      if (this.isBlocked(ax + (bx - ax) * t, az + (bz - az) * t)) return false;
    }
    return true;
  };

  // Binary min-heap keyed by f score.
  function Heap() { this.items = []; }
  Heap.prototype.push = function (node, f) {
    var a = this.items;
    a.push({ node: node, f: f });
    var i = a.length - 1;
    while (i > 0) {
      var p = (i - 1) >> 1;
      if (a[p].f <= a[i].f) break;
      var t = a[p]; a[p] = a[i]; a[i] = t; i = p;
    }
  };
  Heap.prototype.pop = function () {
    var a = this.items;
    var top = a[0];
    var last = a.pop();
    if (a.length > 0) {
      a[0] = last;
      var i = 0;
      for (;;) {
        var l = i * 2 + 1, r = l + 1, m = i;
        if (l < a.length && a[l].f < a[m].f) m = l;
        if (r < a.length && a[r].f < a[m].f) m = r;
        if (m === i) break;
        var t = a[m]; a[m] = a[i]; a[i] = t; i = m;
      }
    }
    return top.node;
  };

  var DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

  /**
   * Path from (sx,sz) to (gx,gz) as a list of world points, last point at (or near) the goal.
   * A goal inside a wall is moved to the nearest open cell. Returns null if unreachable.
   */
  Grid.prototype.findPath = function (sx, sz, gx, gz) {
    var n = this.n;
    var s = this.cellOf(sx, sz), g = this.cellOf(gx, gz);
    s = this.nearestOpen(s.cx, s.cz);
    var goalOpen = !this.isBlockedCell(g.cx, g.cz);
    g = this.nearestOpen(g.cx, g.cz);
    if (!s || !g) return null;
    var start = s.cz * n + s.cx, goal = g.cz * n + g.cx;
    var gScore = new Float32Array(n * n).fill(Infinity);
    var came = new Int32Array(n * n).fill(-1);
    var closed = new Uint8Array(n * n);
    var heap = new Heap();
    function h(i) {
      var dx = Math.abs((i % n) - g.cx), dz = Math.abs(Math.floor(i / n) - g.cz);
      return Math.max(dx, dz) + 0.41421356 * Math.min(dx, dz);
    }
    gScore[start] = 0;
    heap.push(start, h(start));
    var found = false, guard = 0;
    while (heap.items.length && guard++ < n * n * 4) {
      var cur = heap.pop();
      if (cur === goal) { found = true; break; }
      if (closed[cur]) continue;
      closed[cur] = 1;
      var cx = cur % n, cz = Math.floor(cur / n);
      for (var k = 0; k < 8; k++) {
        var nx = cx + DIRS[k][0], nz = cz + DIRS[k][1];
        if (this.isBlockedCell(nx, nz)) continue;
        var diag = DIRS[k][0] !== 0 && DIRS[k][1] !== 0;
        // no cutting corners
        if (diag && (this.isBlockedCell(cx + DIRS[k][0], cz) || this.isBlockedCell(cx, cz + DIRS[k][1]))) continue;
        var ni = nz * n + nx;
        if (closed[ni]) continue;
        var cost = gScore[cur] + (diag ? 1.41421356 : 1);
        if (cost < gScore[ni]) {
          gScore[ni] = cost;
          came[ni] = cur;
          heap.push(ni, cost + h(ni));
        }
      }
    }
    if (!found) return null;
    var cells = [];
    for (var c = goal; c !== -1; c = came[c]) cells.push(c);
    cells.reverse();
    var pts = [];
    for (var j = 0; j < cells.length; j++) pts.push(this.worldOf(cells[j] % n, Math.floor(cells[j] / n)));
    if (goalOpen) pts[pts.length - 1] = { x: gx, z: gz };
    return this.smooth(sx, sz, pts);
  };

  /** Drop waypoints that can be skipped with a straight walk. */
  Grid.prototype.smooth = function (sx, sz, pts) {
    var out = [];
    var ax = sx, az = sz, i = 0;
    while (i < pts.length) {
      var j = pts.length - 1;
      while (j > i && !this.lineClear(ax, az, pts[j].x, pts[j].z)) j--;
      out.push(pts[j]);
      ax = pts[j].x; az = pts[j].z;
      i = j + 1;
    }
    return out;
  };

  CC.Grid = Grid;
})(typeof globalThis !== 'undefined' ? globalThis : this);
