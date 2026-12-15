/* Crate Clash - battle environments. Each map has its own layout, look and a twist in how it plays. */
(function (root) {
  'use strict';
  var CC = root.CC || (root.CC = {});

  /** Base spots by team count when a map doesn't set its own. Team 0 is always first. */
  CC.DEFAULT_SPOTS = {
    2: [[0, 30], [0, -30]],
    3: [[0, 30], [-26, -15], [26, -15]],
    4: [[0, 30], [-30, 0], [0, -30], [30, 0]]
  };

  function rock(x, z, w, d, h) { return { x: x, z: z, w: w, d: d, h: h || 2.6 }; }
  function mountain(x, z, w, d, h) { return { x: x, z: z, w: w, d: d, h: h || 6.5, kind: 'mountain' }; }
  function tree(x, z) { return { x: x, z: z, w: 1.2, d: 1.2, h: 3.4, kind: 'tree' }; }
  function water(x, z, w, d) { return { x: x, z: z, w: w, d: d, h: 0, kind: 'water' }; }
  function hill(x, z, r, r2, h) { return { x: x, z: z, r: r, r2: r2, h: h }; }

  /** Square mountain blocks along a line from radius r1 to r2 at angle deg, skipping a pass at radius gap. */
  function ridge(deg, r1, r2, gap, out) {
    var a = deg * Math.PI / 180, step = 2.6;
    for (var r = r1; r <= r2; r += step) {
      if (gap && Math.abs(r - gap) < 2.2) continue;
      out.push(mountain(Math.round(Math.cos(a) * r * 10) / 10, Math.round(Math.sin(a) * r * 10) / 10, 3.2, 3.2, 6 + (r % 3) * 0.3));
    }
    return out;
  }
  /** Pine trees in a small cluster around angle deg at radius r. */
  function grove(deg, r, out) {
    var a = deg * Math.PI / 180, s = Math.sin(a), c = Math.cos(a);
    [[0, 0], [2.2, 1.4], [-2.1, 1.6], [0.4, 3]].forEach(function (p) {
      out.push(tree(Math.round((c * (r + p[1]) - s * p[0]) * 10) / 10, Math.round((s * (r + p[1]) + c * p[0]) * 10) / 10));
    });
    return out;
  }

  var canyonWalls = [];
  [45, 135, 240, 300].forEach(function (d) { ridge(d, 13, 34, 24, canyonWalls); });

  var snowTrees = [];
  [45, 135, 240, 300].forEach(function (d) { grove(d, 16, snowTrees); });
  [[9, 0], [-9, 0], [12, -18], [-12, -18], [16, 18], [-16, 18]].forEach(function (p) { snowTrees.push(tree(p[0], p[1])); });

  CC.MAPS = {
    hills: {
      key: 'hills', name: 'Green Hills',
      blurb: 'Rolling hills to fight over, rocks for cover.',
      look: {
        sky: 0xbfe3f2, fog: [80, 170], hemi: [0xeaf6ff, 0x5e7d45], sun: 0xfff4e0,
        ground: ['#86b960', '#7fb25a', 'rgba(60,110,40,0.25)', 'rgba(200,230,150,0.25)'],
        high: 0xd9c48f, zone: 0xf3e7c4, outside: 0x5f8a44, fence: 0x8b7a62,
        rock: [0xb7a186, 0xa58f74, 0xc2ad90], mountain: [0x8f8578, 0x7d7468, 0x9c9384], snowcap: true
      },
      obstacles: [
        rock(-12, 6, 2, 7), rock(12, 6, 2, 7), rock(-6, -11, 7, 2), rock(6, -11, 7, 2),
        rock(-8, 20, 3, 3, 2.2), rock(8, 20, 3, 3, 2.2), rock(-3.5, 9.5, 2.4, 1.2, 1.6), rock(3.5, 9.5, 2.4, 1.2, 1.6),
        mountain(24, 24, 6, 6, 6), mountain(-24, 24, 6, 6, 6), mountain(-17, -29, 6, 5, 6.5), mountain(17, -29, 6, 5, 6.5)
      ],
      hills: [hill(0, 1, 3.2, 8, 2.4), hill(-19, 12, 2.5, 7, 2.2), hill(19, 12, 2.5, 7, 2.2), hill(0, -13, 2.2, 5, 2.2)],
      zones: []
    },

    canyon: {
      key: 'canyon', name: 'Dust Canyon',
      blurb: 'Rock walls split the map into lanes. Narrow passes and one big mesa in the middle.',
      look: {
        sky: 0xf2dcb8, fog: [70, 160], hemi: [0xfff0d8, 0x9a6b3c], sun: 0xffe2b8,
        ground: ['#d9b77f', '#d2ae74', 'rgba(150,100,50,0.22)', 'rgba(255,240,200,0.25)'],
        high: 0xc0824f, zone: 0xf0d9a8, outside: 0xb88d56, fence: 0x7a5a3a,
        rock: [0xc4874f, 0xb5783f, 0xd09460], mountain: [0xb5683a, 0xa05a30, 0xc27a48], snowcap: false
      },
      obstacles: canyonWalls.concat([
        rock(0, 16, 2.2, 2.2, 3), rock(-16, 0, 2.2, 2.2, 3), rock(16, 0, 2.2, 2.2, 3), rock(0, -16, 2.2, 2.2, 3)
      ]),
      hills: [hill(0, 0, 4, 9, 3), hill(9, -6, 1.5, 4.5, 1.4), hill(-9, -6, 1.5, 4.5, 1.4)],
      zones: []
    },

    snow: {
      key: 'snow', name: 'Frostbite Pass',
      blurb: 'Pine groves for cover, deep snow that slows you down, and a fast frozen pond in the middle.',
      look: {
        sky: 0xdfe8f2, fog: [60, 150], hemi: [0xf4f8ff, 0x8a98a8], sun: 0xf6f8ff,
        ground: ['#eef3f8', '#e6edf4', 'rgba(150,170,195,0.22)', 'rgba(255,255,255,0.4)'],
        high: 0xffffff, zone: 0xdde7f2, outside: 0xdfe7ef, fence: 0x6c5b4b,
        rock: [0x9aa3ad, 0x8b949e, 0xa9b1ba], mountain: [0x7d8794, 0x6f7986, 0x8a94a1], snowcap: true,
        tree: [0x5b4636, 0x2f5d46]
      },
      obstacles: snowTrees.concat([
        mountain(24, 24, 6, 6, 6.5), mountain(-24, 24, 6, 6, 6.5), mountain(-17, -29, 6, 5, 7), mountain(17, -29, 6, 5, 7)
      ]),
      hills: [hill(0, 12, 2.2, 5.5, 2), hill(0, -12, 2.2, 5.5, 2)],
      zones: [
        { x: 0, z: 0, r: 5, speed: 1.3, kind: 'ice' },
        { x: 8.5, z: 8.5, r: 5, speed: 0.55, kind: 'snow' }, { x: -8.5, z: 8.5, r: 5, speed: 0.55, kind: 'snow' },
        { x: -6, z: -10.4, r: 5, speed: 0.55, kind: 'snow' }, { x: 6, z: -10.4, r: 5, speed: 0.55, kind: 'snow' }
      ]
    },

    river: {
      key: 'river', name: 'River Crossing',
      blurb: 'A deep river cuts the map in two. Cross on two bridges or wade the slow ford in the middle.',
      look: {
        sky: 0xc5e6f0, fog: [80, 170], hemi: [0xeaf6ff, 0x557a45], sun: 0xfff4e0,
        ground: ['#7cb25c', '#76ab56', 'rgba(50,100,40,0.25)', 'rgba(190,225,140,0.25)'],
        high: 0xc9b98a, zone: 0xe4ddb4, outside: 0x5a8642, fence: 0x8b7a62,
        rock: [0xa8a196, 0x968f85, 0xb5aea3], mountain: [0x8f8578, 0x7d7468, 0x9c9384], snowcap: true,
        tree: [0x6b4a2f, 0x3f7a3a], water: 0x3f8fc4
      },
      obstacles: [
        water(-27, -2, 18, 5), water(-8, -2, 12, 5), water(8, -2, 12, 5), water(27, -2, 18, 5),
        rock(-16, 5, 4, 1, 1.2), rock(16, 5, 4, 1, 1.2), rock(-15, -12, 4, 1, 1.2), rock(15, -12, 4, 1, 1.2),
        rock(0, 4, 3, 1, 1.2), rock(0, -8, 3, 1, 1.2),
        tree(-27, 4), tree(-31, 5), tree(-8, 4.5), tree(8, 4.5), tree(27, 4), tree(31, 5),
        tree(-30, -9), tree(-8, -8.5), tree(8, -8.5), tree(30, -9)
      ],
      hills: [hill(0, 11, 2.2, 5.5, 2.2), hill(0, -13, 2.2, 5.5, 2.2)],
      zones: [{ x: 0, z: -2, w: 4, d: 5, speed: 0.45, kind: 'ford' }],
      decor: [{ kind: 'bridge', x: -16, z: -2, w: 4, d: 6.6 }, { kind: 'bridge', x: 16, z: -2, w: 4, d: 6.6 }],
      spots: { 4: [[-20, 30], [-20, -30], [20, -30], [20, 30]] }
    }
  };
  CC.MAP_KEYS = ['hills', 'canyon', 'snow', 'river'];
  CC.MAP = CC.MAPS.hills;

  /** Make key the map that terrain, world and renderer use. Unknown keys fall back to Green Hills. */
  CC.useMap = function (key) {
    CC.MAP = CC.MAPS[key] || CC.MAPS.hills;
    return CC.MAP;
  };

  /** Base spots for n teams on a map. */
  CC.baseSpots = function (key, n) {
    var m = CC.MAPS[key] || CC.MAPS.hills;
    return (m.spots && m.spots[n]) || CC.DEFAULT_SPOTS[n];
  };

  /** Movement speed factor at x,z from snow, ice or shallow water. */
  CC.zoneSpeed = function (x, z) {
    var zones = CC.MAP.zones || [];
    for (var i = 0; i < zones.length; i++) {
      var q = zones[i];
      var inside = q.r != null ? CC.dist(x, z, q.x, q.z) < q.r : Math.abs(x - q.x) < q.w / 2 && Math.abs(z - q.z) < q.d / 2;
      if (inside) return q.speed;
    }
    return 1;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
