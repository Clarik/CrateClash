/* Crate Clash - draws the world with Three.js and plays the visual effects. */
(function (root) {
  'use strict';
  var CC = root.CC || (root.CC = {});
  var THREE = root.THREE;

  var SKY = 0xbfe3f2;
  var ACID = 0x4dff7a; // the medic's healing acid

  function Renderer(canvas) {
    this.canvas = canvas;
    this.gl = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
    this.gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFSoftShadowMap;
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.5, 400);
    this.zoom = 1;
    this.camPos = new THREE.Vector3(0, 30, 50);
    this.camLook = new THREE.Vector3(0, 0, 20);
    this.raycaster = new THREE.Raycaster();
    this.aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.0); // y = 1, chest height
    this.time = 0;
    this.resize();
  }

  Renderer.prototype.resize = function () {
    var w = this.canvas.clientWidth || window.innerWidth, h = this.canvas.clientHeight || window.innerHeight;
    this.gl.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  };

  /** Marks geometries and materials that outlive a match (one set for the whole game), so freeing a scene leaves them alone. */
  function keep(set) {
    Object.keys(set).forEach(function (k) { set[k].userData.shared = true; });
    return set;
  }

  /** Give an object's geometries, materials and shadow maps back to the graphics card, except the shared ones. */
  function free(obj) {
    obj.traverse(function (o) {
      if (o.isLight && o.dispose) o.dispose();
      if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
      if (!o.material || o.material.userData.shared) return;
      if (o.material.userData.ownMap) o.material.map.dispose();
      o.material.dispose();
    });
  }

  /** Build the scene for a new world. */
  Renderer.prototype.build = function (world) {
    // the last match's scene is freed once the new one has been drawn (see sync), so the shaders both use stay ready
    if (this.oldScene) free(this.oldScene);
    this.oldScene = this.scene || null;
    // markers made when first needed belong to the scene they were made in: the new one gets its own
    this.aimMark = this.bossMark = null;
    this.thiefMarks = [];
    this.shake = 0;
    var scene = this.scene = new THREE.Scene();
    var look = (CC.MAP && CC.MAP.look) || {};
    var sky = look.sky || SKY;
    scene.background = new THREE.Color(sky);
    scene.fog = new THREE.Fog(sky, (look.fog || [80])[0], (look.fog || [80, 170])[1]);

    var hemi = new THREE.HemisphereLight((look.hemi || [0xeaf6ff])[0], (look.hemi || [0, 0x5e7d45])[1], 1.15);
    scene.add(hemi);
    var sun = new THREE.DirectionalLight(look.sun || 0xfff4e0, 1.9);
    // weather (disasters) darkens the light, thickens the fog and greys the sky; this is the clear look to return to
    this.clear = { sky: new THREE.Color(sky), near: scene.fog.near, far: scene.fog.far, hemi: 1.15, sun: 1.9 };
    this.hemi = hemi; this.sun = sun;
    this.weatherMix = { rain: 0, fog: 0, lightning: 0 };
    this.flash = 0;
    this.rain = null;
    sun.position.set(22, 45, 18);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    var sc = sun.shadow.camera;
    sc.left = -42; sc.right = 42; sc.top = 42; sc.bottom = -42; sc.near = 1; sc.far = 120;
    sun.shadow.bias = -0.0005;
    scene.add(sun);

    this.buildGround(scene, world);
    var self = this;
    world.obstacles.forEach(function (o, i) { scene.add(CC.makeRockModel(o, i)); });
    (CC.MAP.decor || []).forEach(function (d) { if (d.kind === 'bridge') scene.add(CC.makeBridgeModel(d)); });
    this.hqs = world.teams.map(function (t) {
      var m = CC.makeHqModel(t);
      scene.add(m.group);
      return m;
    });
    this.pads = world.teams.map(function (t) {
      var m = CC.makePadModel(t);
      scene.add(m.group);
      return m;
    });
    world.teams.forEach(function (t) {
      var glow = new THREE.Mesh(new THREE.CircleGeometry(10, 40),
        new THREE.MeshBasicMaterial({ color: t.color, transparent: true, opacity: 0.13, depthWrite: false }));
      glow.rotation.x = -Math.PI / 2;
      glow.position.set((t.hq.x + t.pad.x) / 2, 0.03, (t.hq.z + t.pad.z) / 2);
      scene.add(glow);
    });

    this.unitObjs = new Map();
    this.crateObjs = new Map();
    this.shotObjs = new Map();
    this.acidObjs = new Map();
    this.fx = [];

    // marker under the unit you control
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.95, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false }));
    this.ring.rotation.x = -Math.PI / 2;
    scene.add(this.ring);
    this.arrow = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.45, 4), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.arrow.rotation.x = Math.PI;
    scene.add(this.arrow);
    // aim marker
    this.reticle = new THREE.Group();
    var rr = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.45, 24), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false }));
    rr.rotation.x = -Math.PI / 2;
    this.reticle.add(rr);
    scene.add(this.reticle);

    if (!this.shotGeo) this.makeShapes();
  };

  /** The shapes of shots and effects: the same in every match, so they are made once. */
  Renderer.prototype.makeShapes = function () {
    this.shotGeo = keep({
      small: new THREE.SphereGeometry(0.11, 8, 6),
      tiny: new THREE.SphereGeometry(0.08, 6, 4),
      big: new THREE.SphereGeometry(0.2, 10, 8),
      flask: new THREE.SphereGeometry(0.22, 10, 8),
      rocket: new THREE.CylinderGeometry(0.09, 0.09, 0.55, 8).rotateX(Math.PI / 2),
      tracer: new THREE.CylinderGeometry(0.04, 0.04, 1.4, 6).rotateX(Math.PI / 2),
      // bullets are drawn as glowing bolts stretched along their flight, so you can see where they go
      bolt: new THREE.CylinderGeometry(0.08, 0.08, 0.9, 6).rotateX(Math.PI / 2),
      boltThin: new THREE.CylinderGeometry(0.06, 0.06, 0.7, 6).rotateX(Math.PI / 2),
      glow: new THREE.SphereGeometry(0.28, 8, 6),
      pellet: new THREE.SphereGeometry(0.06, 5, 4)
    });
    this.fxGeo = keep({
      ball: new THREE.SphereGeometry(1, 16, 10),
      ring: new THREE.RingGeometry(0.8, 1, 32).rotateX(-Math.PI / 2),
      disc: new THREE.CircleGeometry(1, 32).rotateX(-Math.PI / 2),
      // a flat fan pointing along +z, for sword sweeps
      sweep: new THREE.RingGeometry(0.35, 1, 20, 1, -Math.PI / 2 - CC.WEAPONS.sword.sweep, CC.WEAPONS.sword.sweep * 2).rotateX(-Math.PI / 2),
      cube: new THREE.BoxGeometry(0.18, 0.18, 0.18),
      // a flat strip along +z from 0 to 1, for the boss's charge lane
      lane: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5),
      // the marker over whoever the boss is hunting: a downward cone
      mark: new THREE.ConeGeometry(0.45, 0.9, 4).rotateX(Math.PI)
    });
  };

  Renderer.prototype.buildGround = function (scene, world) {
    var c = document.createElement('canvas');
    c.width = c.height = 256;
    var x = c.getContext('2d');
    var look = CC.MAP.look || {};
    var gc = look.ground || ['#86b960', '#7fb25a', 'rgba(60,110,40,0.25)', 'rgba(200,230,150,0.25)'];
    x.fillStyle = gc[0]; x.fillRect(0, 0, 256, 256);
    x.fillStyle = gc[1]; x.fillRect(0, 0, 128, 128); x.fillRect(128, 128, 128, 128);
    var rng = CC.makeRng(99);
    for (var i = 0; i < 260; i++) {
      x.fillStyle = rng.next() < 0.5 ? gc[2] : gc[3];
      x.fillRect(rng.int(0, 255), rng.int(0, 255), rng.int(2, 6), rng.int(2, 6));
    }
    var tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(world.grid.size / 8, world.grid.size / 8);
    var size = CC.WORLD.size;
    // hills are baked into the ground mesh; color shows height and the crate landing zone
    var geo = new THREE.PlaneGeometry(size, size, size * 2, size * 2);
    var pos = geo.attributes.position;
    var cols = new Float32Array(pos.count * 3);
    var low = new THREE.Color(0xffffff), high = new THREE.Color(look.high || 0xd9c48f), sand = new THREE.Color(look.zone || 0xf3e7c4), col = new THREE.Color();
    // tints for slow and fast ground: deep snow, ice, shallow water
    var zoneTint = { snow: new THREE.Color(0xc9d8ea), ice: new THREE.Color(0x9fd0ef), ford: new THREE.Color(0x6fb2d8) };
    var bank = new THREE.Color(0xb59d6e), waters = world.obstacles.filter(function (o) { return o.kind === 'water'; });
    for (var v = 0; v < pos.count; v++) {
      var gx = pos.getX(v), gz = -pos.getY(v);
      var gh = CC.heightAt(gx, gz);
      pos.setZ(v, gh);
      col.copy(low);
      if (Math.sqrt(gx * gx + gz * gz) < CC.CRATE_ZONE + 1) col.lerp(sand, 0.3);
      col.lerp(high, CC.clamp(gh / 2.4, 0, 1) * 0.75);
      for (var q = 0; q < (CC.MAP.zones || []).length; q++) {
        var zn = CC.MAP.zones[q];
        var inZone = zn.r != null ? CC.dist(gx, gz, zn.x, zn.z) < zn.r : Math.abs(gx - zn.x) < zn.w / 2 && Math.abs(gz - zn.z) < zn.d / 2;
        if (inZone && zoneTint[zn.kind]) col.lerp(zoneTint[zn.kind], zn.kind === 'snow' ? 0.9 : 0.75);
      }
      for (var wq = 0; wq < waters.length; wq++) if (CC.pointBoxDist(gx, gz, waters[wq]) < 1.2) col.lerp(bank, 0.5);
      cols[v * 3] = col.r; cols[v * 3 + 1] = col.g; cols[v * 3 + 2] = col.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    geo.computeVertexNormals();
    var ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 1, vertexColors: true }));
    ground.material.userData.ownMap = true;
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);
    this.ground = ground;
    var outside = new THREE.Mesh(new THREE.PlaneGeometry(500, 500), new THREE.MeshStandardMaterial({ color: look.outside || 0x5f8a44, roughness: 1 }));
    outside.rotation.x = -Math.PI / 2;
    outside.position.y = -0.02;
    scene.add(outside);
    // fence around the arena
    var h = CC.WORLD.half;
    var fence = CC.modelMat(look.fence || 0x8b7a62);
    [[0, -h - 0.3, size + 1.2, 0.6], [0, h + 0.3, size + 1.2, 0.6], [-h - 0.3, 0, 0.6, size], [h + 0.3, 0, 0.6, size]].forEach(function (f) {
      var m = new THREE.Mesh(new THREE.BoxGeometry(f[2], 0.7, f[3]), fence);
      m.position.set(f[0], 0.35, f[1]);
      m.castShadow = m.receiveShadow = true;
      scene.add(m);
    });
  };

  /** Ground point under a screen position given in -1..1 coordinates (hills included). */
  Renderer.prototype.screenToGround = function (nx, ny) {
    this.raycaster.setFromCamera({ x: nx, y: ny }, this.camera);
    var ray = this.raycaster.ray;
    var spot = CC.groundAlongRay(ray.origin.x, ray.origin.y, ray.origin.z, ray.direction.x, ray.direction.y, ray.direction.z);
    if (spot) return spot;
    var hit = new THREE.Vector3();
    if (!ray.intersectPlane(this.aimPlane, hit)) return null;
    return { x: hit.x, z: hit.z };
  };

  /**
   * Small pictures of everything on the build list, drawn from the game's own models in a team's colour, for the troop
   * bar: { recipe key: image address }. Made once per colour. Null when the browser cannot read a drawing back.
   */
  Renderer.prototype.troopPictures = function (color) {
    this.pictures = this.pictures || {};
    if (this.pictures[color]) return this.pictures[color];
    var gl = this.gl, size = 112;
    if (!gl.readRenderTargetPixels) return null;
    var target = new THREE.WebGLRenderTarget(size, size, { samples: 4 });
    var scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, 1, 0.1, 50);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a93a0, 1.7));
    var sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(2, 5, 4);
    scene.add(sun);
    var canvas = document.createElement('canvas'), pen = canvas.getContext('2d');
    var px = new Uint8Array(size * size * 4), out = {};
    var clear = gl.getClearColor(new THREE.Color()), clearAlpha = gl.getClearAlpha();
    gl.setClearColor(0x000000, 0);
    for (var n = 1; n <= CC.RECIPE_COUNT; n++) {
      var r = CC.RECIPES[n], model = CC.makeUnitModel(r.unit || 'trooper', color), show = model.group, spare = [];
      if (r.kind === 'weapon') { show = model.rocket; show.visible = true; spare.push(model.group); show.removeFromParent(); }
      // tools that are put away (sword, hammer, launcher) would only make the picture smaller
      show.traverse(function (o) { if (!o.visible) spare.push(o); });
      spare.forEach(function (o) { o.removeFromParent(); });
      scene.add(show);
      var ball = new THREE.Box3().setFromObject(show).getBoundingSphere(new THREE.Sphere());
      var away = ball.radius * 0.92 / Math.sin(12 * Math.PI / 180);
      cam.position.set(0.55, 0.6, 1).normalize().multiplyScalar(away).add(ball.center);
      cam.lookAt(ball.center);
      gl.setRenderTarget(target);
      gl.clear();
      gl.render(scene, cam);
      gl.readRenderTargetPixels(target, 0, 0, size, size, px);
      // what comes back is upside down, in linear light and multiplied by its own see-through edge
      var image = pen.createImageData(size, size), x0 = size, x1 = 0, y0 = size, y1 = 0;
      for (var y = 0; y < size; y++) for (var x = 0; x < size; x++) {
        var from = ((size - 1 - y) * size + x) * 4, to = (y * size + x) * 4, a = px[from + 3];
        for (var c = 0; c < 3; c++) {
          var v = a ? Math.min(1, px[from + c] / a) : 0;
          image.data[to + c] = 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
        }
        image.data[to + 3] = a;
        if (a) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      }
      // cut to the troop itself, so it fills its button
      canvas.width = Math.max(1, x1 - x0 + 1); canvas.height = Math.max(1, y1 - y0 + 1);
      pen.putImageData(image, -x0, -y0);
      out[n] = canvas.toDataURL();
      scene.remove(show);
      free(show);
      spare.forEach(free);
    }
    gl.setRenderTarget(null);
    gl.setClearColor(clear, clearAlpha);
    target.dispose();
    return (this.pictures[color] = out);
  };

  // ------------------------------------------------------------ per-frame sync

  Renderer.prototype.sync = function (world, dt, aim) {
    this.time += dt;
    var self = this;
    var seen = {};
    var player = world.playerUnit();

    // units
    world.units.forEach(function (u) {
      seen[u.id] = true;
      var o = self.unitObjs.get(u.id);
      if (!o) {
        o = self.makeUnitObj(u, world.teamOf(u.team));
        self.unitObjs.set(u.id, o);
        self.scene.add(o.root);
        self.spawnRing(u.x, u.z, world.teamOf(u.team).color, u.type === 'boss' ? 8 : 1.5);
      }
      o.root.position.set(u.x, CC.heightAt(u.x, u.z) + (u.jumpY || 0), u.z);
      var m = o.model;
      if (m.turretHead) m.turretHead.rotation.y = u.facing;
      else if (m.tankTurret) {
        var sp = Math.sqrt(u.vx * u.vx + u.vz * u.vz);
        if (o.hull == null) o.hull = u.facing;
        if (sp > 0.4) o.hull += CC.angleDiff(o.hull, Math.atan2(u.vx, u.vz)) * Math.min(1, dt * 4);
        m.hull.rotation.y = o.hull;
        m.tankTurret.rotation.y = u.facing;
        if (o.recoil > 0) o.recoil = Math.max(0, o.recoil - dt * 2.5);
        m.barrel.position.z = 1.15 - (o.recoil || 0) * 0.5;
      } else m.group.rotation.y = u.facing;
      // walk animation
      var moving = Math.min(1, Math.sqrt(u.vx * u.vx + u.vz * u.vz) / Math.max(1, u.speed));
      for (var i = 0; i < m.legs.length; i++) m.legs[i].rotation.x = Math.sin(u.walk * 3 + i * Math.PI) * 0.7 * moving;
      if (m.boss) {
        for (var bl = 0; bl < m.legs.length; bl++) m.legs[bl].rotation.x = Math.sin(u.walk * 1.5 + bl * Math.PI) * 0.45 * moving;
        // crouch while winding up a stomp
        var bb = world.bossBrain;
        var wind = bb && u.alive && (bb.windup || (bb.act && bb.act.stage === 'tell'));
        m.body.position.y = wind ? -0.5 : Math.abs(Math.sin(u.walk * 1.5)) * 0.15 * moving;
      } else if (m.rotor) {
        m.rotor.rotation.y += dt * 25;
        m.body.position.y = Math.sin(self.time * 4 + u.id) * 0.12;
      } else if (m.legs.length) m.body.position.y = Math.abs(Math.sin(u.walk * 3)) * 0.06 * moving;
      if (m.rocket) m.rocket.visible = u.weapon === 'rocket';
      if (m.sword) {
        var melee = CC.WEAPONS[u.weapon].melee;
        m.gun.visible = !melee;
        m.sword.visible = u.weapon === 'sword';
        m.hammer.visible = u.weapon === 'hammer';
        // a sword swings across, the hammer goes up for its wind-up and comes down, the knife jabs out
        var sw = Math.max(0, u.swingT || 0) / 0.25;
        m.sword.rotation.y = u.weapon === 'sword' && sw > 0 ? (sw * 2 - 1) * 1.3 : 0;
        m.hammer.rotation.x = u.slam ? -1.9 : (u.weapon === 'hammer' && sw > 0 ? 0.5 * sw : 0);
        m.knife.visible = sw > 0 && !melee;
        m.knife.position.z = 0.4 + (sw > 0 ? Math.sin(sw * Math.PI) * 0.35 : 0);
      }
      m.torsoMat.emissive.setHex(u.flash > 0 ? 0xffffff : 0x000000);
      m.torsoMat.emissiveIntensity = u.flash > 0 ? 0.7 : 0;
      // health bar
      var frac = u.hp / u.maxHp;
      o.bar.visible = frac < 0.999 || u === player;
      o.fill.scale.x = Math.max(0.001, frac);
      o.fill.position.x = -(1 - frac) * 0.5 * o.barW;
      o.fill.material.color.setHex(frac > 0.5 ? 0x4ade80 : (frac > 0.25 ? 0xfacc15 : 0xef4444));
      o.bar.quaternion.copy(self.camera.quaternion);
      // a green plus beside the bar while it heals at its base or in a medic's puddle, so a resting unit doesn't look idle
      var heals = world.isHealing(u);
      if (heals && !o.plus) o.plus = self.makePlus(o);
      if (o.plus) { o.plus.visible = heals; if (heals) o.plus.scale.setScalar(1 + Math.sin(self.time * 5 + u.id) * 0.15); }
      // veteran rank: gold chevrons above the health bar, one per rank
      if ((u.rank || 0) !== o.rank) self.setChevrons(o, u);
      if (o.chev) o.chev.quaternion.copy(self.camera.quaternion);
    });
    this.unitObjs.forEach(function (o, id) {
      if (!seen[id]) { self.scene.remove(o.root); free(o.root); self.unitObjs.delete(id); }
    });

    this.syncBossMark(world);
    this.syncAimMark(world);
    this.syncThiefMarks(world);

    // crates
    var seenC = {};
    world.crates.forEach(function (c) {
      seenC[c.id] = true;
      var o = self.crateObjs.get(c.id);
      if (!o) { o = CC.makeCrateModel(c.kind); self.crateObjs.set(c.id, o); self.scene.add(o.group); }
      if (c.kind !== 'normal' && c.state !== 'carried') o.group.rotation.y = self.time * 1.2;
      o.group.position.set(c.x, c.y, c.z);
      o.chute.visible = c.state === 'falling';
      if (c.state === 'falling') o.group.rotation.z = Math.sin(self.time * 2 + c.id) * 0.08;
      else o.group.rotation.z = 0;
    });
    this.crateObjs.forEach(function (o, id) {
      if (!seenC[id]) { self.scene.remove(o.group); free(o.group); self.crateObjs.delete(id); }
    });

    // shots
    var seenS = {};
    world.projectiles.forEach(function (p) {
      seenS[p.id] = true;
      var o = self.shotObjs.get(p.id);
      if (!o) { o = self.makeShot(p, world.teamOf(p.team)); self.shotObjs.set(p.id, o); self.scene.add(o); }
      o.position.set(p.x, p.y, p.z);
      if (o.userData.aimed) o.lookAt(p.x + p.vx, p.y + p.vy, p.z + p.vz);
    });
    this.shotObjs.forEach(function (o, id) {
      if (!seenS[id]) { self.scene.remove(o); if (o.material) o.material.dispose(); if (o.children[0]) o.children[0].material.dispose(); self.shotObjs.delete(id); }
    });

    this.syncAcid(world, dt);

    // bases
    world.teams.forEach(function (t, i) {
      var h = self.hqs[i];
      var down = !t.alive || t.hq.hp <= 0;
      h.intact.visible = !down;
      h.rubble.visible = down;
      if (!down) {
        h.gun.rotation.y = t.hq.aim - h.group.rotation.y;
        h.flag.rotation.y = Math.sin(self.time * 3 + i) * 0.25;
        if (t.hq.hp < t.hq.maxHp * 0.5 && Math.random() < dt * 6 * (1 - t.hq.hp / t.hq.maxHp)) self.spawnSmoke(t.hq.x, 2.8, t.hq.z);
      } else if (Math.random() < dt * 3) self.spawnSmoke(t.hq.x, 0.8, t.hq.z);
      var n = t.pad.crates.length;
      self.pads[i].lamps.forEach(function (lamp, k) {
        lamp.material.emissive.setHex(k < n ? t.color : 0x000000);
        lamp.material.emissiveIntensity = k < n ? 1.2 : 0;
      });
    });

    // player marker and aim
    if (player) {
      this.ring.visible = this.arrow.visible = true;
      var pulse = 1 + Math.sin(this.time * 5) * 0.06;
      var ph = CC.heightAt(player.x, player.z);
      this.ring.position.set(player.x, ph + 0.06, player.z);
      this.ring.scale.setScalar(pulse * Math.max(1, player.radius / 0.5));
      this.arrow.position.set(player.x, ph + player.height + (player.carrying ? 1.6 : 0.6) + Math.sin(this.time * 4) * 0.1, player.z);
    } else this.ring.visible = this.arrow.visible = false;
    if (aim && player) {
      this.reticle.visible = true;
      this.reticle.position.set(aim.x, CC.heightAt(aim.x, aim.z) + 0.08, aim.z);
    } else this.reticle.visible = false;

    this.updateFx(dt);
    this.updateWeather(world, dt, player);
    this.updateCamera(world, dt, player);
    this.gl.render(this.scene, this.camera);
    if (this.oldScene) { free(this.oldScene); this.oldScene = null; }
  };

  Renderer.prototype.updateCamera = function (world, dt, player) {
    var target;
    if (this.camTarget) target = { x: this.camTarget.x, z: this.camTarget.z, y: CC.heightAt(this.camTarget.x, this.camTarget.z) * 0.5 };
    else if (player) target = { x: player.x, z: player.z, y: CC.heightAt(player.x, player.z) };
    else { var hq = world.teams[0].hq; target = { x: hq.x, z: hq.z - 6 }; }
    var dist = 26 * this.zoom;
    var ty = target.y || 0;
    var want = new THREE.Vector3(target.x, ty + dist, target.z + dist * 0.62);
    var look = new THREE.Vector3(target.x, ty, target.z + 1.5);
    var k = Math.min(1, dt * 6);
    this.camPos.lerp(want, k);
    this.camLook.lerp(look, k);
    this.camera.position.copy(this.camPos);
    // a short shake when the boss lands or stomps
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt);
      var amp = this.shake * 0.5;
      this.camera.position.x += (Math.random() - 0.5) * amp;
      this.camera.position.y += (Math.random() - 0.5) * amp;
    }
    this.camera.lookAt(this.camLook);
  };

  Renderer.prototype.makeUnitObj = function (u, team) {
    var root = new THREE.Group();
    var model = CC.makeUnitModel(u.type, team.color);
    root.add(model.group);
    var barW = u.type === 'boss' ? 0 : (u.type === 'tank' ? 1.8 : (u.type === 'heavy' || u.type === 'turret' ? 1.3 : 1.0));
    var bar = new THREE.Group();
    bar.position.y = u.height + (u.type === 'tank' ? 0.4 : 0.55);
    var bg = new THREE.Mesh(new THREE.PlaneGeometry(barW + 0.08, 0.18), new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.6, depthWrite: false }));
    var fill = new THREE.Mesh(new THREE.PlaneGeometry(barW, 0.12), new THREE.MeshBasicMaterial({ color: 0x4ade80, depthWrite: false }));
    fill.position.z = 0.01;
    bar.add(bg); bar.add(fill);
    bar.renderOrder = 10;
    if (u.type !== 'boss') root.add(bar); // the boss's health is the big bar at the top of the screen
    return { root: root, model: model, bar: bar, fill: fill, barW: barW };
  };

  /** The green plus at the end of a unit's health bar, shown while it heals. */
  Renderer.prototype.makePlus = function (o) {
    var g = new THREE.Group();
    [[0.5, 0x0f1a14, 0], [0.38, 0x4ade80, 0.01]].forEach(function (p) {
      var s = p[0], m = new THREE.MeshBasicMaterial({ color: p[1], depthWrite: false }), t = s === 0.5 ? 0.24 : 0.13;
      [[s, t], [t, s]].forEach(function (d) {
        var arm = new THREE.Mesh(new THREE.PlaneGeometry(d[0], d[1]), m);
        arm.position.z = p[2];
        g.add(arm);
      });
    });
    g.position.set(o.barW / 2 + 0.36, 0, 0.02);
    o.bar.add(g);
    return g;
  };

  /** A veteran's rank as 1 to 3 gold chevrons over its head; they always face the camera. */
  Renderer.prototype.setChevrons = function (o, u) {
    o.rank = u.rank || 0;
    if (o.chev) { o.root.remove(o.chev); o.chev = null; }
    if (!o.rank) return;
    if (!this.chevGeo) {
      var sh = new THREE.Shape();
      sh.moveTo(-0.26, 0); sh.lineTo(0, 0.16); sh.lineTo(0.26, 0); sh.lineTo(0.26, 0.09); sh.lineTo(0, 0.25); sh.lineTo(-0.26, 0.09); sh.lineTo(-0.26, 0);
      this.chevGeo = new THREE.ShapeGeometry(sh);
      this.chevMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, depthWrite: false, side: THREE.DoubleSide });
      keep({ geo: this.chevGeo, mat: this.chevMat });
    }
    var g = new THREE.Group();
    for (var i = 0; i < o.rank; i++) {
      var m = new THREE.Mesh(this.chevGeo, this.chevMat);
      m.position.y = i * 0.17;
      m.renderOrder = 11;
      g.add(m);
    }
    g.position.y = o.bar.position.y + 0.22;
    o.chev = g;
    o.root.add(g);
  };

  Renderer.prototype.makeShot = function (p, team) {
    var g = this.shotGeo, geo, color;
    var light = new THREE.Color(team.color).lerp(new THREE.Color(0xffffff), 0.45);
    switch (p.weapon) {
      case 'minigun': geo = g.boltThin; color = light; break;
      case 'blaster': case 'turretGun': case 'hqGun': geo = g.bolt; color = light; break;
      case 'grenade': geo = g.big; color = new THREE.Color(0x3e5530); break;
      case 'flask': geo = g.flask; color = new THREE.Color(ACID); break;
      case 'cannon': geo = g.big; color = new THREE.Color(0x2b2f36); break;
      case 'rocket': case 'bossRocket': geo = g.rocket; color = new THREE.Color(0xd94b3b); break;
      case 'bossCannon': geo = g.big; color = new THREE.Color(0x1d1f24); break;
      case 'droneGun': geo = g.bolt; color = new THREE.Color(0xff9a5c); break;
      case 'sniper': geo = g.tracer; color = new THREE.Color(0xfff6c2); break;
      case 'scatter': geo = g.pellet; color = new THREE.Color(0xffe08a); break;
      default: geo = g.small; color = light;
    }
    var mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: color }));
    mesh.userData.aimed = geo === g.bolt || geo === g.boltThin || geo === g.rocket || geo === g.tracer;
    if (geo === g.bolt || geo === g.boltThin || geo === g.small || geo === g.rocket || geo === g.flask) {
      // a soft halo so shots stand out against the ground
      var halo = new THREE.Mesh(g.glow, new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }));
      if (geo === g.boltThin) halo.scale.setScalar(0.7);
      mesh.add(halo);
    }
    return mesh;
  };

  /** A puddle of healing acid: it lies on the slope, has a rim in its team's colour, bubbles, and fades as it dries up. */
  Renderer.prototype.makePuddle = function (a, team) {
    var g = new THREE.Group(), y0 = CC.heightAt(a.x, a.z), n = 28, rings = 4;
    // the edge wobbles a little, so it looks spilled; the rim marks how far it really works
    function patch(r0, r1, steps, wob, lift) {
      var pos = [], idx = [];
      for (var i = 0; i <= steps; i++) {
        for (var k = 0; k <= n; k++) {
          var an = k / n * Math.PI * 2, r = (r0 + (r1 - r0) * i / steps) * (1 - wob * (0.5 + 0.5 * Math.sin(an * 5 + a.id)));
          var x = Math.sin(an) * r, z = Math.cos(an) * r;
          pos.push(x, CC.heightAt(a.x + x, a.z + z) - y0 + lift, z);
          if (i < steps && k < n) { var p = i * (n + 1) + k, q = p + n + 1; idx.push(p, q, p + 1, p + 1, q, q + 1); }
        }
      }
      var geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setIndex(idx);
      return geo;
    }
    [[patch(0, a.r, rings, 0.12, 0.07), ACID, 0.5], [patch(0, a.r * 0.62, rings, 0.2, 0.09), 0xd6ffe0, 0.35], [patch(a.r * 0.95, a.r, 1, 0, 0.1), team.color, 0.9]].forEach(function (l) {
      var m = new THREE.Mesh(l[0], new THREE.MeshBasicMaterial({ color: l[1], transparent: true, opacity: l[2], depthWrite: false, side: THREE.DoubleSide }));
      m.userData.full = l[2];
      g.add(m);
    });
    g.position.set(a.x, y0, a.z);
    return g;
  };

  Renderer.prototype.syncAcid = function (world, dt) {
    var self = this, seen = {};
    world.acid.forEach(function (a) {
      seen[a.id] = true;
      var o = self.acidObjs.get(a.id);
      if (!o) { o = self.makePuddle(a, world.teamOf(a.team)); self.acidObjs.set(a.id, o); self.scene.add(o); }
      var age = CC.ACID.secs - a.t, fade = Math.min(1, a.t / 0.8), grow = Math.min(1, 0.4 + age * 4);
      o.scale.set(grow, 1, grow);
      o.children.forEach(function (m) { m.material.opacity = m.userData.full * fade; });
      if (Math.random() < dt * 7 * fade) self.spawnBubble(a.x, a.z, a.r * 0.8);
    });
    this.acidObjs.forEach(function (o, id) {
      if (!seen[id]) { self.scene.remove(o); free(o); self.acidObjs.delete(id); }
    });
  };

  // ------------------------------------------------------------ effects

  Renderer.prototype.addFx = function (obj, life, update) {
    this.scene.add(obj);
    this.fx.push({ obj: obj, life: life, age: 0, update: update });
  };

  Renderer.prototype.updateFx = function (dt) {
    var keep = [];
    for (var i = 0; i < this.fx.length; i++) {
      var f = this.fx[i];
      f.age += dt;
      var t = f.age / f.life;
      if (t >= 1) {
        this.scene.remove(f.obj);
        if (f.obj.material) f.obj.material.dispose();
        if (f.obj.userData && f.obj.userData.ownGeo) f.obj.geometry.dispose();
        continue;
      }
      f.update(f.obj, t, dt);
      keep.push(f);
    }
    this.fx = keep;
  };

  Renderer.prototype.spawnExplosion = function (x, z, r) {
    var gy = CC.heightAt(x, z);
    var ball = new THREE.Mesh(this.fxGeo.ball, new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.9, depthWrite: false }));
    ball.position.set(x, gy + 0.6, z);
    this.addFx(ball, 0.45, function (o, t) {
      o.scale.setScalar(0.3 + t * r);
      o.material.opacity = 0.9 * (1 - t);
      o.material.color.setHex(t < 0.3 ? 0xfff1a8 : 0xff7a3d);
    });
    this.spawnRing(x, z, 0x3a2e22, r * 1.1);
    for (var i = 0; i < 3; i++) this.spawnSmoke(x + (Math.random() - 0.5), gy + 0.6, z + (Math.random() - 0.5));
  };

  Renderer.prototype.spawnRing = function (x, z, color, r) {
    var ring = new THREE.Mesh(this.fxGeo.ring, new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.7, depthWrite: false }));
    ring.position.set(x, CC.heightAt(x, z) + 0.07, z);
    this.addFx(ring, 0.5, function (o, t) { o.scale.setScalar(0.2 + t * r); o.material.opacity = 0.7 * (1 - t); });
  };

  /** A red circle on the ground that fills in while the boss winds up a stomp (yellow for lightning). */
  Renderer.prototype.spawnWarning = function (x, z, r, life, color) {
    var disc = new THREE.Mesh(this.fxGeo.disc, new THREE.MeshBasicMaterial({ color: color || 0xff3b2f, transparent: true, opacity: 0.25, depthWrite: false }));
    disc.position.set(x, CC.heightAt(x, z) + 0.1, z);
    disc.scale.setScalar(r);
    this.addFx(disc, life, function (o, t) { o.material.opacity = 0.25 + 0.45 * t; });
  };

  /** A red strip on the ground along the boss's charge, filling in until it charges. */
  Renderer.prototype.spawnLane = function (x, z, dx, dz, len, w, life) {
    var strip = new THREE.Mesh(this.fxGeo.lane, new THREE.MeshBasicMaterial({ color: 0xff3b2f, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }));
    strip.position.set(x, CC.heightAt(x, z) + 0.12, z);
    strip.rotation.y = Math.atan2(dx, dz);
    strip.scale.set(w * 2, 1, len);
    this.addFx(strip, life, function (o, t) { o.material.opacity = 0.22 + 0.45 * t; });
  };

  /** The red marker over whoever the boss is hunting (a unit, or a base). */
  Renderer.prototype.syncBossMark = function (world) {
    var spot = world.raid && world.boss && world.boss.alive && CC.Boss ? CC.Boss.targetSpot(world) : null;
    if (!this.bossMark) {
      this.bossMark = new THREE.Mesh(this.fxGeo.mark, new THREE.MeshBasicMaterial({ color: 0xff3b2f }));
      this.scene.add(this.bossMark);
    }
    this.bossMark.visible = !!spot;
    if (!spot) return;
    var h = spot.unit ? spot.unit.height + 1.4 : 6;
    this.bossMark.position.set(spot.x, CC.heightAt(spot.x, spot.z) + h + Math.sin(this.time * 5) * 0.2, spot.z);
    this.bossMark.rotation.y = this.time * 2;
  };

  /** A spinning marker, in the robbed team's colour, over anyone carrying a stolen crate, so defenders can chase. */
  Renderer.prototype.syncThiefMarks = function (world) {
    var n = 0;
    for (var i = 0; i < world.units.length; i++) {
      var u = world.units[i];
      if (!u.alive || !u.carrying || u.carrying.stolenFrom == null) continue;
      var m = this.thiefMarks[n];
      if (!m) {
        m = new THREE.Mesh(this.fxGeo.mark, new THREE.MeshBasicMaterial({ color: 0xffffff }));
        m.scale.setScalar(0.6);
        this.scene.add(m);
        this.thiefMarks.push(m);
      }
      m.material.color.setHex(world.teams[u.carrying.stolenFrom].color);
      m.visible = true;
      m.position.set(u.x, CC.heightAt(u.x, u.z) + u.height + 1.9 + Math.sin(this.time * 6 + i) * 0.15, u.z);
      m.rotation.y = this.time * 3;
      n++;
    }
    for (; n < this.thiefMarks.length; n++) this.thiefMarks[n].visible = false;
  };

  /** Auto aim: a yellow ring on the ground under the enemy your gun has picked, green under a friend your medic is mending. */
  Renderer.prototype.syncAimMark = function (world) {
    var me = world.autoAim && world.playerUnit ? world.playerUnit() : null;
    var t = me && me.autoTarget, x = 0, z = 0, r = 1, friend = false;
    if (t && t.unit != null) { var e = world.unitById(t.unit); if (e && e.alive) { x = e.x; z = e.z; r = e.radius + 0.5; friend = !world.hostile(me.team, e.team); } else t = null; }
    else if (t && t.hq != null) { var hq = world.teams[t.hq].hq; x = hq.x; z = hq.z; r = Math.max(hq.w, hq.d) * 0.75; }
    if (!this.aimMark) {
      this.aimMark = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 32), new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
      this.aimMark.rotation.x = -Math.PI / 2;
      this.scene.add(this.aimMark);
    }
    this.aimMark.visible = !!t;
    if (!t) return;
    this.aimMark.material.color.setHex(friend ? ACID : 0xfacc15);
    this.aimMark.position.set(x, CC.heightAt(x, z) + 0.08, z);
    this.aimMark.scale.setScalar(r * (1 + Math.sin(this.time * 8) * 0.06));
  };

  /** A pale fan on the ground where a sword swing went. */
  Renderer.prototype.spawnSweep = function (x, z, facing, r) {
    var fan = new THREE.Mesh(this.fxGeo.sweep, new THREE.MeshBasicMaterial({ color: 0xf1f5f9, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }));
    fan.position.set(x, CC.heightAt(x, z) + 0.12, z);
    fan.rotation.y = facing;
    fan.scale.setScalar(r);
    this.addFx(fan, 0.22, function (o, t) { o.material.opacity = 0.55 * (1 - t); });
  };

  /** A lightning bolt from the sky down to (x, z), with a flash over the whole field. */
  Renderer.prototype.spawnBolt = function (x, z, r) {
    var y0 = CC.heightAt(x, z);
    var pts = [], top = 34, steps = 9;
    for (var i = 0; i <= steps; i++) {
      var k = i / steps;
      var j = i === 0 || i === steps ? 0 : 1.4 * (1 - k * 0.5);
      pts.push(new THREE.Vector3(x + (Math.random() - 0.5) * j, y0 + top * (1 - k), z + (Math.random() - 0.5) * j));
    }
    var line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xfff9c4, transparent: true, opacity: 1 }));
    line.userData.ownGeo = true;
    this.addFx(line, 0.35, function (o, t) { o.material.opacity = 1 - t; });
    this.spawnRing(x, z, 0xfff3a0, r * 1.2);
    this.spawnExplosion(x, z, r * 0.6);
    this.flash = 1;
  };

  /** Falling rain around the camera's focus. */
  Renderer.prototype.makeRain = function () {
    var n = 900, pos = new Float32Array(n * 6);
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    var mat = new THREE.LineBasicMaterial({ color: 0xbcd3e6, transparent: true, opacity: 0, depthWrite: false });
    var lines = new THREE.LineSegments(geo, mat);
    lines.frustumCulled = false;
    var drops = [];
    for (var i = 0; i < n; i++) drops.push({ x: (Math.random() - 0.5) * 60, y: Math.random() * 30, z: (Math.random() - 0.5) * 60 });
    this.scene.add(lines);
    return { lines: lines, drops: drops, pos: pos };
  };

  /** Blend the sky, fog, light and rain toward whatever disaster is under way. */
  Renderer.prototype.updateWeather = function (world, dt, player) {
    var kind = world.disaster && world.disaster.active ? world.disaster.active.kind : null;
    var m = this.weatherMix, k = Math.min(1, dt * 0.8);
    ['rain', 'fog', 'lightning'].forEach(function (w) { m[w] += ((kind === w ? 1 : 0) - m[w]) * k; });
    var storm = Math.max(m.rain, m.lightning);
    var c = this.clear, f = this.scene.fog;
    // fog closes in to a few units; rain and storms a little
    f.near = c.near * (1 - 0.9 * m.fog) * (1 - 0.45 * storm);
    f.far = c.far * (1 - 0.8 * m.fog) * (1 - 0.4 * storm);
    var grey = new THREE.Color(0x9aa3ad), dark = new THREE.Color(0x4a5260);
    var col = c.sky.clone().lerp(grey, m.fog * 0.85).lerp(dark, storm * 0.7);
    this.flash = Math.max(0, this.flash - dt * 3);
    if (this.flash > 0) col.lerp(new THREE.Color(0xf4f7ff), this.flash * 0.6);
    this.scene.background.copy(col);
    f.color.copy(col);
    this.hemi.intensity = c.hemi * (1 - 0.35 * storm) + this.flash * 1.2;
    this.sun.intensity = c.sun * (1 - 0.6 * storm - 0.3 * m.fog);
    // rain: streaks falling around the camera's focus
    if (m.rain > 0.02 && !this.rain) this.rain = this.makeRain();
    if (this.rain) {
      var r = this.rain, fx = this.camLook ? this.camLook.x : 0, fz = this.camLook ? this.camLook.z : 0;
      r.lines.material.opacity = 0.55 * m.rain;
      for (var i = 0; i < r.drops.length; i++) {
        var d = r.drops[i];
        d.y -= dt * 26;
        if (d.y < 0) { d.y += 30; d.x = (Math.random() - 0.5) * 60; d.z = (Math.random() - 0.5) * 60; }
        var x = fx + d.x, z = fz + d.z, y = d.y + (CC.heightAt(x, z) || 0);
        r.pos.set([x, y, z, x + 0.12, y + 0.9, z + 0.05], i * 6);
      }
      r.lines.geometry.attributes.position.needsUpdate = true;
      if (m.rain <= 0.02) { this.scene.remove(r.lines); r.lines.geometry.dispose(); r.lines.material.dispose(); this.rain = null; }
    }
  };

  Renderer.prototype.spawnSmoke = function (x, y, z) {
    var puff = new THREE.Mesh(this.fxGeo.ball, new THREE.MeshBasicMaterial({ color: 0x6b6b6b, transparent: true, opacity: 0.45, depthWrite: false }));
    puff.position.set(x + (Math.random() - 0.5) * 1.2, y, z + (Math.random() - 0.5) * 1.2);
    var drift = Math.random() * 0.6;
    this.addFx(puff, 1.6, function (o, t, dt) {
      o.position.y += dt * 1.4;
      o.position.x += dt * drift;
      o.scale.setScalar(0.3 + t * 0.9);
      o.material.opacity = 0.45 * (1 - t);
    });
  };

  /** A bubble rising from a puddle of healing acid. */
  Renderer.prototype.spawnBubble = function (x, z, r) {
    var an = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * r, size = 0.07 + Math.random() * 0.1;
    var bx = x + Math.sin(an) * d, bz = z + Math.cos(an) * d;
    var b = new THREE.Mesh(this.fxGeo.ball, new THREE.MeshBasicMaterial({ color: 0xc8ffd4, transparent: true, opacity: 0.8, depthWrite: false }));
    b.position.set(bx, CC.heightAt(bx, bz) + 0.1, bz);
    this.addFx(b, 0.7, function (o, t, dt) { o.position.y += dt * 1.3; o.scale.setScalar(size * (0.5 + t * 0.5)); o.material.opacity = 0.8 * (1 - t); });
  };

  /** A flask bursts: a green flash, drops flying out and a ring as wide as the puddle. */
  Renderer.prototype.spawnAcidSplash = function (x, z, r) {
    this.spawnRing(x, z, ACID, r * 1.1);
    for (var i = 0; i < 8; i++) this.spawnBubble(x, z, r);
    this.spawnSpark(x, CC.heightAt(x, z) + 0.3, z, 0xd6ffe0);
  };

  Renderer.prototype.spawnDebris = function (x, z, color, n) {
    for (var i = 0; i < n; i++) {
      var c = new THREE.Mesh(this.fxGeo.cube, new THREE.MeshBasicMaterial({ color: i % 3 ? color : 0x2b2f36, transparent: true }));
      var floor = CC.heightAt(x, z) + 0.09;
      c.position.set(x, floor + 1, z);
      var v = { x: (Math.random() - 0.5) * 6, y: 3 + Math.random() * 4, z: (Math.random() - 0.5) * 6 };
      this.addFx(c, 0.9, function (o, t, dt) {
        v.y -= 14 * dt;
        o.position.x += v.x * dt; o.position.y = Math.max(floor, o.position.y + v.y * dt); o.position.z += v.z * dt;
        o.rotation.x += dt * 8; o.rotation.y += dt * 6;
        o.material.opacity = 1 - t * t;
      });
    }
  };

  Renderer.prototype.spawnSpark = function (x, y, z, color) {
    var s = new THREE.Mesh(this.shotGeo.small, new THREE.MeshBasicMaterial({ color: color || 0xfff1a8, transparent: true }));
    s.position.set(x, y, z);
    this.addFx(s, 0.15, function (o, t) { o.scale.setScalar(1 + t * 2); o.material.opacity = 1 - t; });
  };

  Renderer.prototype.handleEvents = function (world, events) {
    for (var i = 0; i < events.length; i++) {
      var e = events[i];
      switch (e.type) {
        case 'explosion': this.spawnExplosion(e.x, e.z, e.r); break;
        case 'impact': this.spawnSpark(e.x, e.y, e.z); break;
        case 'acid': this.spawnAcidSplash(e.x, e.z, e.r); break;
        case 'death': {
          var big = e.unitType === 'boss' ? 4 : (e.unitType === 'tank' ? 2 : 1);
          this.spawnDebris(e.x, e.z, world.teamOf(e.team).color, 10 * big);
          this.spawnExplosion(e.x, e.z, big === 4 ? 9 : (big === 2 ? 3 : 1.4));
          break;
        }
        case 'bossWindup': this.spawnWarning(e.x, e.z, e.r, e.t); break;
        case 'bossTell':
          if (e.kind === 'charge') this.spawnLane(e.x, e.z, e.dx, e.dz, e.len, e.w, e.t);
          else this.spawnWarning(e.x, e.z, e.r, e.t);
          break;
        case 'bossBlast': this.spawnExplosion(e.x, e.z, e.r * 0.7); this.spawnRing(e.x, e.z, 0xff7a3d, e.r * 1.1); this.shake = Math.max(this.shake || 0, e.kind === 'leap' || e.kind === 'smash' ? 0.6 : 0.25); break;
        case 'bossCrash': this.spawnRing(e.x, e.z, 0x3a2e22, 4); this.shake = Math.max(this.shake || 0, 0.4); break;
        case 'boltWarn': this.spawnWarning(e.x, e.z, e.r, e.t, 0xffe14d); break;
        case 'bolt': this.spawnBolt(e.x, e.z, e.r); break;
        case 'quakeTick': this.shake = Math.max(this.shake || 0, 0.55); break;
        case 'crateSmashed': this.spawnDebris(e.x, e.z, 0xb7894a, 8); break;
        case 'crateTopple': this.spawnRing(e.x, e.z, 0xcbb98a, 1.6); break;
        case 'bossStomp': this.spawnRing(e.x, e.z, 0xff7a3d, e.r * 1.1); this.spawnRing(e.x, e.z, 0x3a2e22, e.r); this.shake = 0.5; break;
        case 'hqDestroyed': this.spawnExplosion(e.x, e.z, 6); this.spawnDebris(e.x, e.z, world.teams[e.team].color, 24); break;
        case 'crateLand': this.spawnRing(e.x, e.z, 0xcbb98a, 1.6); break;
        case 'built': this.spawnRing(e.x, e.z, world.teams[e.team].color, 3.5); break;
        case 'baseBackup': this.spawnRing(e.x, e.z, world.teams[e.team].color, 5); break;
        case 'promoted': this.spawnRing(e.x, e.z, 0xfacc15, 1.6); break;
        case 'hqOnline': this.spawnRing(e.x, e.z, world.teams[e.team].color, 6); break;
        case 'shieldHit': if (this.time - (this.lastShieldFx || 0) > 0.3) { this.lastShieldFx = this.time; this.spawnRing(e.x, e.z, 0x9fe8ff, 4); } break;
        case 'lunge': this.spawnSmoke(e.fromX, 0.3 + CC.heightAt(e.fromX, e.fromZ), e.fromZ); break;
        case 'bossArrive': this.spawnRing(e.x, e.z, 0xff7a3d, 10); this.spawnExplosion(e.x, e.z, 5); this.shake = 0.6; break;
        case 'repaired': this.spawnRing(e.x, e.z, 0x4ade80, 9); break;
        case 'armory': this.spawnRing(e.x, e.z, 0xfacc15, 2.5); break;
        case 'slamWindup': this.spawnWarning(e.x, e.z, e.r, e.t); break;
        case 'melee':
          if (e.kind === 'sweep') this.spawnSweep(e.x, e.z, e.facing, e.r);
          else if (e.kind === 'slam') { this.spawnRing(e.x, e.z, 0xf59e0b, e.r * 1.05); this.spawnRing(e.x, e.z, 0x3a2e22, e.r * 0.8); this.shake = Math.max(this.shake || 0, 0.2); }
          else if (e.hits) this.spawnSpark(e.x + Math.sin(e.facing) * 0.9, CC.heightAt(e.x, e.z) + 1, e.z + Math.cos(e.facing) * 0.9, 0xffffff);
          break;
        case 'shot':
          if (e.weapon === 'cannon' || e.weapon === 'rocket' || e.weapon === 'sniper') this.spawnSpark(e.x, e.y, e.z, 0xffd27a);
          if (e.weapon === 'cannon' && e.unit != null) { var tankObj = this.unitObjs.get(e.unit); if (tankObj) tankObj.recoil = 1; }
          break;
      }
    }
  };

  CC.Renderer = Renderer;
})(typeof globalThis !== 'undefined' ? globalThis : this);
