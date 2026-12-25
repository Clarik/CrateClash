/* Crate Clash - low-poly models built from simple shapes. Units are little boxy robots. */
(function (root) {
  'use strict';
  var CC = root.CC || (root.CC = {});
  var THREE = root.THREE;

  var matCache = {};
  /** Shared flat-shaded material for a color (do not change it per unit). */
  function mat(color, opts) {
    var key = color + JSON.stringify(opts || {});
    if (!matCache[key]) {
      matCache[key] = new THREE.MeshStandardMaterial(Object.assign({
        color: color, roughness: 0.75, metalness: 0.05, flatShading: true
      }, opts || {}));
      matCache[key].userData.shared = true; // kept between matches (see free in renderer.js)
    }
    return matCache[key];
  }

  function shadowed(m) { m.castShadow = true; m.receiveShadow = true; return m; }

  function box(w, h, d, material, x, y, z) {
    var m = shadowed(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material));
    m.position.set(x || 0, y || 0, z || 0);
    return m;
  }

  function cyl(rTop, rBot, h, material, seg) {
    return shadowed(new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg || 10), material));
  }

  function shade(hex, f) {
    var c = new THREE.Color(hex);
    c.multiplyScalar(f);
    return c.getHex();
  }

  var DARK = 0x2b2f36, METAL = 0x5d646e, LIGHT = 0xe9e6df, VISOR = 0x18202b;

  var ACID = 0x4dff7a, CROSS = 0x16a34a;

  /** A walking robot (trooper, grenadier, heavy, medic). Returns a Group with handles for animation. */
  function makeBot(type, teamColor) {
    var g = new THREE.Group();
    var body = new THREE.Group();
    g.add(body);
    // per-unit torso material so a hit can flash just this unit
    var torsoMat = new THREE.MeshStandardMaterial({ color: teamColor, roughness: 0.6, metalness: 0.1, flatShading: true, emissive: 0x000000 });
    var heavy = type === 'heavy';
    var tw = heavy ? 0.84 : 0.62;

    var legs = [];
    [-1, 1].forEach(function (s) {
      var pivot = new THREE.Group();
      pivot.position.set(s * (heavy ? 0.2 : 0.15), 0.56, 0);
      pivot.add(box(heavy ? 0.28 : 0.2, 0.56, 0.26, mat(DARK), 0, -0.28, 0));
      pivot.add(box(heavy ? 0.3 : 0.22, 0.1, 0.34, mat(METAL), 0, -0.51, 0.04));
      body.add(pivot);
      legs.push(pivot);
    });
    body.add(box(tw + 0.02, 0.1, 0.44, mat(DARK), 0, 0.6, 0));
    var torso = box(tw, 0.56, 0.42, torsoMat, 0, 0.92, 0);
    body.add(torso);
    // chest plate and shoulder bits
    body.add(box(tw * 0.55, 0.22, 0.04, mat(LIGHT), 0, 0.98, 0.22));
    if (heavy) {
      body.add(box(0.32, 0.18, 0.5, torsoMat, -0.56, 1.16, 0));
      body.add(box(0.32, 0.18, 0.5, torsoMat, 0.56, 1.16, 0));
    }
    // head with a glowing visor in team color
    var head = new THREE.Group();
    head.position.set(0, 1.42, 0);
    head.add(box(0.5, 0.4, 0.44, mat(LIGHT), 0, 0, 0));
    head.add(box(0.44, 0.13, 0.05, mat(VISOR, { emissive: teamColor, emissiveIntensity: 0.55, roughness: 0.3 }), 0, 0.03, 0.23));
    var ant = cyl(0.02, 0.02, 0.32, mat(METAL), 6);
    ant.position.set(0.16, 0.34, -0.08);
    head.add(ant);
    var tip = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), mat(teamColor, { emissive: teamColor, emissiveIntensity: 0.4 })));
    tip.position.set(0.16, 0.52, -0.08);
    head.add(tip);
    body.add(head);
    // arms reach forward to the gun
    [-1, 1].forEach(function (s) {
      var arm = box(0.14, 0.42, 0.16, mat(shade(teamColor, 0.75)), s * (tw / 2 + 0.08), 0.95, 0.12);
      arm.rotation.x = -1.0;
      body.add(arm);
    });

    var gun = new THREE.Group();
    gun.position.set(0.12, 0.98, 0.42);
    if (type === 'grenadier') {
      var tube = cyl(0.1, 0.1, 0.5, mat(0x4d6b3a), 10);
      tube.rotation.x = Math.PI / 2;
      gun.add(tube);
      body.add(box(0.46, 0.42, 0.22, mat(0x55703f), 0, 0.98, -0.32));
      [-0.12, 0.12].forEach(function (x) {
        var nade = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), mat(0x3e5530)));
        nade.position.set(x, 0.74, -0.4);
        body.add(nade);
      });
    } else if (type === 'medic') {
      // a green cross on the helmet (what you see from above) and the chest, a tank of acid on its back, a flask in hand
      [[0.34, 0.12], [0.12, 0.34]].forEach(function (c) {
        head.add(box(c[0], 0.04, c[1], mat(CROSS), 0, 0.21, 0));
        body.add(box(c[0] * 0.6, c[1] * 0.6, 0.03, mat(CROSS), 0, 0.98, 0.245));
      });
      head.add(box(0.54, 0.1, 0.48, mat(0xffffff), 0, 0.15, 0));
      var glass = mat(ACID, { emissive: ACID, emissiveIntensity: 0.55, roughness: 0.25 });
      var tank = cyl(0.17, 0.17, 0.5, glass, 10);
      tank.position.set(0, 1.0, -0.34);
      body.add(tank);
      [0.72, 1.27].forEach(function (y) {
        var cap = cyl(0.19, 0.19, 0.07, mat(LIGHT), 10);
        cap.position.set(0, y, -0.34);
        body.add(cap);
      });
      gun.add(shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), glass)));
      var neck = cyl(0.05, 0.07, 0.16, mat(LIGHT), 8);
      neck.position.y = 0.18;
      gun.add(neck);
    } else if (heavy) {
      for (var i = 0; i < 3; i++) {
        var barrel = cyl(0.05, 0.05, 0.8, mat(DARK), 6);
        barrel.rotation.x = Math.PI / 2;
        barrel.position.set(Math.cos(i * 2.1) * 0.07, Math.sin(i * 2.1) * 0.07, 0.1);
        gun.add(barrel);
      }
      gun.add(box(0.26, 0.26, 0.3, mat(METAL), 0, 0, -0.2));
    } else {
      gun.add(box(0.1, 0.13, 0.6, mat(DARK), 0, 0, 0));
      gun.add(box(0.06, 0.06, 0.2, mat(teamColor, { emissive: teamColor, emissiveIntensity: 0.6 }), 0, 0.05, 0.25));
    }
    body.add(gun);

    // rocket launcher on the shoulder, shown while the unit has rockets
    var rocket = new THREE.Group();
    var rt = cyl(0.13, 0.13, 0.9, mat(0x6b7280), 10);
    rt.rotation.x = Math.PI / 2;
    rocket.add(rt);
    var rtip = cyl(0.15, 0.15, 0.08, mat(0xd94b3b), 10);
    rtip.rotation.x = Math.PI / 2;
    rtip.position.z = 0.45;
    rocket.add(rtip);
    rocket.position.set(-0.36, 1.3, 0.05);
    rocket.visible = false;
    body.add(rocket);

    // melee: a sword or slam hammer from an armory crate replaces the gun; the knife shows while stabbing
    var sword = new THREE.Group();
    sword.add(box(0.07, 0.1, 1.05, mat(0xd7dde4, { metalness: 0.6, roughness: 0.3 }), 0, 0, 0.62));
    sword.add(box(0.36, 0.08, 0.08, mat(0x8a6a2f), 0, 0, 0.08));
    sword.add(box(0.07, 0.07, 0.22, mat(DARK), 0, 0, -0.06));
    sword.position.set(0.22, 0.95, 0.3);
    sword.visible = false;
    body.add(sword);
    var hammer = new THREE.Group();
    var handle = cyl(0.045, 0.045, 1.0, mat(0x6b4a2f), 6);
    handle.rotation.x = Math.PI / 2;
    handle.position.z = 0.35;
    hammer.add(handle);
    hammer.add(box(0.5, 0.34, 0.34, mat(0x5b6270, { metalness: 0.5, roughness: 0.4 }), 0, 0, 0.85));
    hammer.add(box(0.52, 0.08, 0.36, mat(0xf59e0b), 0, 0.12, 0.85));
    hammer.position.set(0.18, 0.95, 0.25);
    hammer.visible = false;
    body.add(hammer);
    var knife = new THREE.Group();
    knife.add(box(0.04, 0.07, 0.36, mat(0xe5e7eb, { metalness: 0.6, roughness: 0.3 }), 0, 0, 0.2));
    knife.add(box(0.06, 0.06, 0.12, mat(DARK), 0, 0, -0.02));
    knife.position.set(-0.3, 0.95, 0.4);
    knife.visible = false;
    body.add(knife);

    if (heavy) body.scale.setScalar(1.15);
    return { group: g, body: body, legs: legs, torsoMat: torsoMat, rocket: rocket, head: head, gun: gun, sword: sword, hammer: hammer, knife: knife };
  }

  function makeTurret(teamColor) {
    var g = new THREE.Group();
    var torsoMat = new THREE.MeshStandardMaterial({ color: teamColor, roughness: 0.6, metalness: 0.1, flatShading: true });
    var foot = cyl(0.85, 1.0, 0.4, mat(METAL), 8);
    foot.position.y = 0.2;
    g.add(foot);
    var post = cyl(0.25, 0.3, 0.6, mat(DARK), 8);
    post.position.y = 0.7;
    g.add(post);
    var head = new THREE.Group();
    head.position.y = 1.2;
    head.add(box(0.95, 0.5, 0.95, torsoMat, 0, 0, 0));
    head.add(box(0.7, 0.12, 0.05, mat(VISOR, { emissive: teamColor, emissiveIntensity: 0.6 }), 0, 0.08, 0.48));
    [-0.2, 0.2].forEach(function (x) {
      var b = cyl(0.07, 0.07, 0.9, mat(DARK), 8);
      b.rotation.x = Math.PI / 2;
      b.position.set(x, -0.05, 0.8);
      head.add(b);
    });
    g.add(head);
    return { group: g, body: head, legs: [], torsoMat: torsoMat, rocket: null, head: head, turretHead: head };
  }

  function makeTank(teamColor) {
    var g = new THREE.Group();
    var body = new THREE.Group();
    g.add(body);
    var torsoMat = new THREE.MeshStandardMaterial({ color: teamColor, roughness: 0.6, metalness: 0.1, flatShading: true });
    [-1, 1].forEach(function (s) {
      body.add(box(0.42, 0.55, 2.5, mat(DARK), s * 0.95, 0.3, 0));
      for (var i = -2; i <= 2; i++) {
        var wheel = cyl(0.2, 0.2, 0.44, mat(METAL), 8);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(s * 0.95, 0.22, i * 0.5);
        body.add(wheel);
      }
    });
    body.add(box(1.5, 0.55, 2.2, torsoMat, 0, 0.62, 0));
    body.add(box(1.3, 0.12, 0.5, mat(LIGHT), 0, 0.92, -0.75));
    var turret = new THREE.Group();
    turret.position.y = 1.15;
    turret.add(box(1.1, 0.45, 1.15, torsoMat, 0, 0, -0.05));
    turret.add(box(0.5, 0.12, 0.05, mat(VISOR, { emissive: teamColor, emissiveIntensity: 0.6 }), 0, 0.1, 0.53));
    var barrel = cyl(0.11, 0.13, 1.5, mat(DARK), 10);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0, 1.15);
    turret.add(barrel);
    g.add(turret);
    // the hull turns toward where it drives, the turret toward what it shoots
    return { group: g, body: body, legs: [], torsoMat: torsoMat, rocket: null, head: turret, hull: body, tankTurret: turret, barrel: barrel };
  }

  var RUST = 0x8a5a3c, GLOW = 0xff7a3d;

  /** The Junk Titan: a lumbering scrap robot built from crates and plates, with a mortar on its back. */
  function makeBoss(color) {
    var g = new THREE.Group();
    var body = new THREE.Group();
    g.add(body);
    var torsoMat = new THREE.MeshStandardMaterial({ color: color, roughness: 0.8, metalness: 0.2, flatShading: true, emissive: 0x000000 });
    var legs = [];
    [-1, 1].forEach(function (s) {
      var pivot = new THREE.Group();
      pivot.position.set(s * 0.95, 2.0, 0);
      pivot.add(box(0.9, 2.0, 1.0, mat(DARK), 0, -1.0, 0));
      pivot.add(box(1.2, 0.35, 1.5, mat(METAL), 0, -1.85, 0.15));
      pivot.add(box(0.7, 0.5, 0.2, mat(RUST), 0, -0.9, 0.55));
      body.add(pivot);
      legs.push(pivot);
    });
    body.add(box(2.6, 0.4, 1.6, mat(DARK), 0, 2.15, 0));
    body.add(box(3.0, 1.9, 1.9, torsoMat, 0, 3.2, 0));
    // crates welded on as armour
    body.add(box(0.9, 0.9, 0.9, mat(0xb08850), -1.15, 3.7, 0.7));
    body.add(box(0.8, 0.8, 0.8, mat(0x9c7a48), 1.2, 2.7, 0.75));
    body.add(box(1.4, 0.3, 0.12, mat(RUST), 0.2, 3.0, 0.98));
    // head with one big glowing eye
    var head = new THREE.Group();
    head.position.set(0, 4.45, 0.2);
    head.add(box(1.3, 0.8, 1.1, mat(METAL), 0, 0, 0));
    head.add(box(0.9, 0.3, 0.08, mat(VISOR, { emissive: GLOW, emissiveIntensity: 1.2, roughness: 0.3 }), 0, 0.05, 0.56));
    body.add(head);
    // arms: a claw on one side, a scrap fist on the other
    [-1, 1].forEach(function (s) {
      var arm = box(0.55, 1.9, 0.6, mat(shade(color, 0.8)), s * 1.85, 2.9, 0.2);
      arm.rotation.x = -0.35;
      body.add(arm);
      body.add(box(0.8, 0.7, 0.8, mat(s < 0 ? RUST : METAL), s * 1.9, 1.95, 0.55));
    });
    // the mortar on its back
    var mortar = cyl(0.42, 0.5, 1.6, mat(DARK), 10);
    mortar.position.set(0.7, 4.4, -0.55);
    mortar.rotation.x = -0.5;
    body.add(mortar);
    var rack = box(0.7, 0.6, 0.7, mat(0x6b7280), -0.8, 4.2, -0.6);
    body.add(rack);
    return { group: g, body: body, legs: legs, torsoMat: torsoMat, rocket: null, head: head, boss: true };
  }

  /** A small hovering scrap drone with a glowing eye and a spinning rotor. */
  function makeDrone(color) {
    var g = new THREE.Group();
    var body = new THREE.Group();
    g.add(body);
    var torsoMat = new THREE.MeshStandardMaterial({ color: color, roughness: 0.6, metalness: 0.3, flatShading: true, emissive: 0x000000 });
    var core = shadowed(new THREE.Mesh(new THREE.OctahedronGeometry(0.38, 0), torsoMat));
    core.position.y = 1.0;
    body.add(core);
    body.add(box(0.26, 0.12, 0.06, mat(VISOR, { emissive: GLOW, emissiveIntensity: 1.2 }), 0, 1.02, 0.3));
    var rotor = new THREE.Group();
    rotor.position.y = 1.42;
    rotor.add(box(1.1, 0.04, 0.12, mat(DARK), 0, 0, 0));
    rotor.add(box(0.12, 0.04, 1.1, mat(DARK), 0, 0, 0));
    body.add(rotor);
    var gun = box(0.08, 0.08, 0.4, mat(DARK), 0, 0.8, 0.3);
    body.add(gun);
    return { group: g, body: body, legs: [], torsoMat: torsoMat, rocket: null, head: core, rotor: rotor };
  }

  CC.makeUnitModel = function (type, teamColor) {
    if (type === 'boss') return makeBoss(teamColor);
    if (type === 'drone') return makeDrone(teamColor);
    if (type === 'turret') return makeTurret(teamColor);
    if (type === 'tank') return makeTank(teamColor);
    return makeBot(type, teamColor);
  };

  // ------------------------------------------------------------ crates

  var crateTex = null, chuteTex = null, kitTex = null, armoryTex = null;
  function kitTexture() {
    if (kitTex) return kitTex;
    var c = document.createElement('canvas');
    c.width = c.height = 64;
    var x = c.getContext('2d');
    x.fillStyle = '#f2f4f2'; x.fillRect(0, 0, 64, 64);
    x.strokeStyle = '#2f9e57'; x.lineWidth = 6; x.strokeRect(3, 3, 58, 58);
    x.fillStyle = '#2f9e57'; x.fillRect(26, 12, 12, 40); x.fillRect(12, 26, 40, 12);
    kitTex = new THREE.CanvasTexture(c);
    kitTex.colorSpace = THREE.SRGBColorSpace;
    return kitTex;
  }
  function armoryTexture() {
    if (armoryTex) return armoryTex;
    var c = document.createElement('canvas');
    c.width = c.height = 64;
    var x = c.getContext('2d');
    x.fillStyle = '#4b5563'; x.fillRect(0, 0, 64, 64);
    x.fillStyle = '#facc15';
    for (var i = -64; i < 64; i += 16) { x.beginPath(); x.moveTo(i, 64); x.lineTo(i + 8, 64); x.lineTo(i + 72, 0); x.lineTo(i + 64, 0); x.fill(); }
    x.fillStyle = '#374151'; x.fillRect(10, 22, 44, 20);
    x.fillStyle = '#e5e7eb'; x.fillRect(16, 30, 32, 4);
    armoryTex = new THREE.CanvasTexture(c);
    armoryTex.colorSpace = THREE.SRGBColorSpace;
    return armoryTex;
  }
  function crateTexture() {
    if (crateTex) return crateTex;
    var c = document.createElement('canvas');
    c.width = c.height = 128;
    var x = c.getContext('2d');
    x.fillStyle = '#c98f4a'; x.fillRect(0, 0, 128, 128);
    x.strokeStyle = '#a8713a'; x.lineWidth = 2;
    for (var i = 1; i < 4; i++) { x.beginPath(); x.moveTo(0, i * 32); x.lineTo(128, i * 32); x.stroke(); }
    x.fillStyle = '#8a5a2b';
    x.fillRect(0, 0, 128, 14); x.fillRect(0, 114, 128, 14); x.fillRect(0, 0, 14, 128); x.fillRect(114, 0, 14, 128);
    x.strokeStyle = '#8a5a2b'; x.lineWidth = 12;
    x.beginPath(); x.moveTo(14, 14); x.lineTo(114, 114); x.stroke();
    x.fillStyle = '#5c3b1a';
    [[7, 7], [121, 7], [7, 121], [121, 121]].forEach(function (p) { x.beginPath(); x.arc(p[0], p[1], 3, 0, 7); x.fill(); });
    crateTex = new THREE.CanvasTexture(c);
    crateTex.colorSpace = THREE.SRGBColorSpace;
    return crateTex;
  }
  function chuteTexture() {
    if (chuteTex) return chuteTex;
    var c = document.createElement('canvas');
    c.width = 256; c.height = 32;
    var x = c.getContext('2d');
    for (var i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#ffffff' : '#ff7a3d'; x.fillRect(i * 32, 0, 32, 32); }
    chuteTex = new THREE.CanvasTexture(c);
    chuteTex.colorSpace = THREE.SRGBColorSpace;
    return chuteTex;
  }

  var crateMats = {};
  CC.makeCrateModel = function (kind) {
    var g = new THREE.Group();
    var s = CC.CRATE_SIZE;
    kind = kind || 'normal';
    if (!crateMats[kind]) {
      var tex = kind === 'repair' ? kitTexture() : (kind === 'armory' ? armoryTexture() : crateTexture());
      crateMats[kind] = new THREE.MeshStandardMaterial({ map: tex, roughness: kind === 'armory' ? 0.5 : 0.9, metalness: kind === 'armory' ? 0.4 : 0 });
      crateMats[kind].userData.shared = true;
    }
    var m = shadowed(new THREE.Mesh(new THREE.BoxGeometry(s, s, s), crateMats[kind]));
    g.add(m);
    var chute = new THREE.Group();
    var dome = new THREE.Mesh(new THREE.SphereGeometry(1.3, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ map: chuteTex || chuteTexture(), side: THREE.DoubleSide, roughness: 0.9, flatShading: true }));
    dome.scale.y = 0.6;
    dome.position.y = 2.2;
    dome.castShadow = true;
    chute.add(dome);
    var pts = [];
    [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(function (p) {
      pts.push(new THREE.Vector3(p[0] * s / 2, s / 2, p[1] * s / 2), new THREE.Vector3(p[0] * 0.9, 2.2, p[1] * 0.9));
    });
    chute.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x555555 })));
    g.add(chute);
    return { group: g, chute: chute };
  };

  // ------------------------------------------------------------ bases and rocks

  CC.makeHqModel = function (team) {
    var g = new THREE.Group();
    var color = team.color;
    var intact = new THREE.Group();
    g.add(intact);
    intact.add(box(4, 2.4, 4, mat(0xdcd6c8), 0, 1.2, 0));
    intact.add(box(4.3, 0.35, 4.3, mat(color), 0, 2.55, 0));
    intact.add(box(4.05, 0.3, 4.05, mat(color), 0, 0.15, 0));
    intact.add(box(1.2, 1.5, 0.1, mat(DARK), 0, 0.75, 2.01));
    intact.add(box(3.2, 0.35, 0.08, mat(VISOR, { emissive: color, emissiveIntensity: 0.5 }), 0, 1.85, 2.01));
    // roof gun
    var gun = new THREE.Group();
    gun.position.set(0, 2.95, 0);
    gun.add(cyl(0.45, 0.55, 0.4, mat(METAL), 8));
    var barrel = cyl(0.08, 0.08, 1.1, mat(DARK), 6);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.1, 0.6);
    gun.add(barrel);
    intact.add(gun);
    // flag
    var pole = cyl(0.05, 0.05, 2.4, mat(METAL), 6);
    pole.position.set(1.6, 3.9, -1.6);
    intact.add(pole);
    var flag = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.7, 4, 1), new THREE.MeshStandardMaterial({ color: color, side: THREE.DoubleSide, flatShading: true }));
    flag.position.set(2.17, 4.7, -1.6);
    flag.castShadow = true;
    intact.add(flag);

    var rubble = new THREE.Group();
    var rng = CC.makeRng(team.id + 5);
    for (var i = 0; i < 9; i++) {
      var rb = box(rng.range(0.6, 1.6), rng.range(0.3, 0.9), rng.range(0.6, 1.6), mat(i % 3 ? 0x6b665d : shade(color, 0.5)),
        rng.range(-1.4, 1.4), 0.25, rng.range(-1.4, 1.4));
      rb.rotation.y = rng.range(0, 3);
      rubble.add(rb);
    }
    rubble.visible = false;
    g.add(rubble);

    g.position.set(team.hq.x, 0, team.hq.z);
    g.rotation.y = Math.atan2(team.dir.x, team.dir.z);
    return { group: g, intact: intact, rubble: rubble, gun: gun, flag: flag };
  };

  CC.makePadModel = function (team) {
    var g = new THREE.Group();
    var r = team.pad.r;
    var base = new THREE.Mesh(new THREE.CylinderGeometry(r, r + 0.15, 0.14, 32), mat(0xbfc3c9));
    base.position.y = 0.07;
    base.receiveShadow = true;
    g.add(base);
    var ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.35, r - 0.1, 40), new THREE.MeshBasicMaterial({ color: team.color }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.145;
    g.add(ring);
    var lamps = [];
    for (var i = 0; i < CC.MAX_STACK; i++) {
      var a = (i / CC.MAX_STACK) * Math.PI * 2;
      var lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.08, 10),
        new THREE.MeshStandardMaterial({ color: 0x555a62, emissive: 0x000000 }));
      lamp.position.set(Math.sin(a) * (r + 0.35), 0.06, Math.cos(a) * (r + 0.35));
      g.add(lamp);
      lamps.push(lamp);
    }
    g.position.set(team.pad.x, 0, team.pad.z);
    return { group: g, lamps: lamps, ring: ring };
  };

  /** A mountain: a few rocky peaks over its footprint, with snow on the tallest. */
  function look() { return (CC.MAP && CC.MAP.look) || {}; }

  /** A canyon wall: stacked layers of red rock, flat on top like a mesa. */
  function makeMesa(o, seed) {
    var g = new THREE.Group();
    var rng = CC.makeRng(seed + 70);
    var rock = look().mountain || [0xb5683a, 0xa05a30, 0xc27a48];
    var y = 0, layers = 3;
    for (var i = 0; i < layers; i++) {
      var lh = o.h / layers;
      var shrink = 1 - i * 0.12;
      var b = box(o.w * shrink + rng.range(-0.1, 0.2), lh, o.d * shrink + rng.range(-0.1, 0.2), mat(rock[i % 3]), rng.range(-0.15, 0.15), y + lh / 2, rng.range(-0.15, 0.15));
      b.rotation.y = rng.range(-0.15, 0.15);
      g.add(b);
      y += lh;
    }
    g.position.set(o.x, CC.heightAt(o.x, o.z), o.z);
    return g;
  }

  /** A pine tree: a trunk and three stacked cones. */
  function makeTree(o, seed) {
    var g = new THREE.Group();
    var rng = CC.makeRng(seed + 90);
    var c = look().tree || [0x5b4636, 0x2f6b46];
    var snowy = CC.MAP && CC.MAP.key === 'snow';
    g.add(shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.25, 1.1, 6), mat(c[0]))).translateY(0.55));
    for (var i = 0; i < 3; i++) {
      var r = 1.05 - i * 0.25, h = 1.4 - i * 0.2;
      var cone = shadowed(new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), mat(i === 2 && snowy ? 0xf4f7fb : c[1])));
      cone.position.y = 1.2 + i * 0.75;
      cone.rotation.y = rng.range(0, 3);
      g.add(cone);
    }
    var sc = rng.range(0.9, 1.15);
    g.scale.set(sc, o.h / 3.4 * sc, sc);
    g.position.set(o.x, CC.heightAt(o.x, o.z), o.z);
    return g;
  }

  /** Deep water: a flat blue sheet a little below the bank. */
  function makeWater(o) {
    var m = new THREE.Mesh(new THREE.BoxGeometry(o.w, 0.3, o.d),
      new THREE.MeshStandardMaterial({ color: look().water || 0x3f8fc4, roughness: 0.2, metalness: 0.1, transparent: true, opacity: 0.9 }));
    m.position.set(o.x, -0.08, o.z);
    m.receiveShadow = true;
    return m;
  }

  /** A wooden bridge over the river. */
  CC.makeBridgeModel = function (b) {
    var g = new THREE.Group();
    var plank = mat(0x9b7650), rail = mat(0x6e5236);
    for (var z = -b.d / 2 + 0.3; z < b.d / 2; z += 0.6) g.add(box(b.w, 0.14, 0.52, plank, 0, 0.12, z));
    g.add(box(0.16, 0.5, b.d, rail, -b.w / 2, 0.4, 0));
    g.add(box(0.16, 0.5, b.d, rail, b.w / 2, 0.4, 0));
    g.position.set(b.x, 0, b.z);
    return g;
  };

  function makeMountain(o, seed) {
    if (look().snowcap === false) return makeMesa(o, seed);
    var g = new THREE.Group();
    var rng = CC.makeRng(seed + 40);
    var rock = look().mountain || [0x8d8273, 0x9a8f7f, 0x7c7266];
    var main = shadowed(new THREE.Mesh(new THREE.ConeGeometry(1, 1, 6), mat(rock[0], { flatShading: true })));
    main.scale.set(o.w * 0.62, o.h * 1.25, o.d * 0.62);
    main.position.y = o.h * 0.625;
    main.rotation.y = rng.range(0, 1);
    g.add(main);
    var snow = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 6), mat(0xf4f4f0, { flatShading: true }));
    snow.scale.set(o.w * 0.62 * 0.3, o.h * 1.25 * 0.3, o.d * 0.62 * 0.3);
    snow.position.y = o.h * 1.25 * 0.86;
    snow.rotation.y = main.rotation.y;
    g.add(snow);
    for (var i = 0; i < 3; i++) {
      var peak = shadowed(new THREE.Mesh(new THREE.ConeGeometry(1, 1, 5), mat(rock[(i + 1) % 3], { flatShading: true })));
      var ph = o.h * rng.range(0.55, 0.8);
      peak.scale.set(Math.min(o.w, o.d) * rng.range(0.3, 0.45), ph, Math.min(o.w, o.d) * rng.range(0.3, 0.45));
      peak.position.set(rng.range(-o.w / 4, o.w / 4), ph / 2, rng.range(-o.d / 4, o.d / 4));
      peak.rotation.y = rng.range(0, 3);
      g.add(peak);
    }
    g.position.set(o.x, CC.heightAt(o.x, o.z), o.z);
    return g;
  }

  CC.makeRockModel = function (o, seed) {
    if (o.kind === 'mountain') return makeMountain(o, seed);
    if (o.kind === 'tree') return makeTree(o, seed);
    if (o.kind === 'water') return makeWater(o);
    var g = new THREE.Group();
    var rng = CC.makeRng(seed);
    var colors = look().rock || [0xb7a186, 0xa58f74, 0xc2ad90];
    g.add(box(o.w, o.h * 0.75, o.d, mat(colors[seed % 3]), 0, o.h * 0.375, 0));
    g.add(box(o.w * 0.85, o.h * 0.3, o.d * 0.85, mat(colors[(seed + 1) % 3]), rng.range(-0.1, 0.1), o.h * 0.85, rng.range(-0.1, 0.1)));
    // a few loose stones around the base
    for (var i = 0; i < 3; i++) {
      var st = box(rng.range(0.3, 0.6), rng.range(0.2, 0.4), rng.range(0.3, 0.6), mat(colors[i % 3]),
        rng.range(-o.w / 2, o.w / 2), 0.12, (rng.next() < 0.5 ? -1 : 1) * (o.d / 2 + 0.25));
      st.rotation.y = rng.range(0, 3);
      g.add(st);
    }
    g.position.set(o.x, CC.heightAt(o.x, o.z), o.z);
    return g;
  };

  CC.modelMat = mat;
})(typeof globalThis !== 'undefined' ? globalThis : this);
