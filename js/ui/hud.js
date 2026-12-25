/* Crate Clash - the on-screen panels: teams, your unit, your pad, orders, minimap and messages. */
(function (root) {
  'use strict';
  var CC = root.CC || (root.CC = {});

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  // symbols for the build list, by CC.RECIPES key, where there are no pictures
  var TROOP_ICONS = { 1: '🚀', 2: '🪖', 3: '💣', 4: '🛡️', 5: '🗼', 6: '🚜', 7: '🧪' };

  /** "1 unit", "2 units". */
  function count(n, one) { return n + ' ' + one + (n === 1 ? '' : 's'); }

  /** list: { add(key), remove(place) }, called for clicks on the troop bar and the build list. */
  function Hud(onOrder, onSpeed, list) {
    this.hudEl = $('hud');
    this.watchEl = $('watchBar');
    this.bossEl = $('bossBar');
    this.weatherEl = $('weatherBar');
    this.raid = false;
    this.detailed = false;   // the simple screen unless the setup asks for every panel
    this.onSpeed = onSpeed;
    this.watching = false;
    this.teamsEl = $('teams');
    this.unitEl = $('unitCard');
    this.padEl = $('padCard');
    this.padHeadEl = $('padHead');
    this.padWhyEl = $('padWhy');
    this.makeTroopBar(list || {});
    this.ordersEl = $('orders');
    this.feedEl = $('feed');
    this.noticeEl = $('notice');
    this.keyBarEl = $('keyBar');
    this.tipEl = $('tipLine');
    this.keyBarFor = null;
    this.tipText = null;
    this.mini = $('minimap');
    this.miniCtx = this.mini.getContext('2d');
    this.textT = 0;
    this.noticeT = 0;
    this.feed = [];
    var self = this;
    this.ordersEl.innerHTML = CC.ORDERS.map(function (o, i) {
      return '<button data-order="' + o + '"><span class="key">⇧' + (i + 1) + '</span>' + esc(CC.ORDER_NAMES[o]) + '</button>';
    }).join('');
    Array.prototype.forEach.call(this.ordersEl.querySelectorAll('button'), function (b) {
      b.addEventListener('click', function (e) { e.currentTarget.blur(); onOrder(b.getAttribute('data-order')); });
    });
  }

  /**
   * Simple screen (the default): team names with base health, your unit, your pad and build list, a short
   * key bar, a smaller map and only the messages about you. Detailed: every panel, as before.
   */
  Hud.prototype.setDetail = function (on) {
    this.detailed = !!on;
    this.hudEl.classList.toggle('simple', !this.detailed);
    this.keyBarFor = null;
    this.watchKey = null;
  };

  /** The one-line shortcut bar along the bottom (K hides it). */
  Hud.prototype.drawKeyBar = function () {
    var key = (this.watching ? 'watch' : 'play') + (this.detailed ? '+' : '');
    if (this.keyBarFor === key || !this.keyBarEl) return;
    this.keyBarFor = key;
    this.keyBarEl.innerHTML = CC.keyBar(this.watching, this.detailed).map(function (k) {
      return '<span class="kb"><span class="key">' + esc(k[0]) + '</span>' + esc(k[1]) + '</span>';
    }).join('');
  };

  Hud.prototype.setKeyBar = function (show) {
    if (this.keyBarEl) this.keyBarEl.classList.toggle('hidden', !show);
  };

  /** The tip line above the key bar: what you can do right now. */
  Hud.prototype.drawTip = function (world) {
    if (!this.tipEl) return;
    var tip = CC.contextTip ? CC.contextTip(world) : null;
    var html = tip ? (tip.key ? '<span class="key">' + esc(tip.key) + '</span> ' : '') + esc(tip.text) : '';
    if (html === this.tipText) return;
    this.tipText = html;
    this.tipEl.innerHTML = html;
    this.tipEl.classList.toggle('hidden', !html);
  };

  /** A button on the pad card. The game's keys stay with the game: it never takes the keyboard, and a click acts at once. */
  function padButton(cls, html, act) {
    var b = document.createElement('button');
    b.className = cls;
    b.innerHTML = html;
    b.tabIndex = -1;
    b.addEventListener('mousedown', function (e) { e.preventDefault(); });
    b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    b.addEventListener('click', act);
    return b;
  }

  /**
   * The troop bar (a button for each build, with its picture, key and cost in crates) and the six places of the build
   * list above it. The buttons stay the same all game, so a click is never lost to a redraw.
   */
  Hud.prototype.makeTroopBar = function (list) {
    var self = this, bar = $('troopBar'), queue = $('queueBar');
    this.troopBtns = [];
    this.queueBtns = [];
    this.clock = 0;           // seconds of frames drawn
    this.queueMoved = -9;     // when a finished build last moved the list up
    for (var k = 1; k <= CC.RECIPE_COUNT; k++) (function (k) {
      var r = CC.RECIPES[k], cost = CC.costOf(k);
      var b = padButton('troop', '<span class="key">' + k + '</span><span class="pic">' + TROOP_ICONS[k] + '</span><span class="name">' + esc(r.short || r.name) +
        '</span><span class="cost">' + new Array(cost + 1).join('<i></i>') + '</span>', function () { if (list.add) list.add(k); });
      self.troopBtns.push(b);
      bar.appendChild(b);
    })(k);
    for (var i = 0; i < CC.QUEUE_MAX; i++) (function (i) {
      // when the list has just moved up by itself, you were still aiming at what used to be here
      var b = padButton('slot', '', function () { if (list.remove && self.clock - self.queueMoved > 0.25) list.remove(i); });
      self.queueBtns.push(b);
      queue.appendChild(b);
    })(i);
  };

  /** The troops' pictures in your team's colour (see Renderer.troopPictures); without them the bar shows symbols. */
  Hud.prototype.setTroopPictures = function (urls) {
    this.pictures = urls;
    var self = this;
    this.troopBtns.forEach(function (b, i) { b.querySelector('.pic').innerHTML = self.troopPic(i + 1); });
    this.queueKey = null;
  };

  Hud.prototype.troopPic = function (k) {
    return this.pictures ? '<img src="' + this.pictures[k] + '" alt="" draggable="false">' : TROOP_ICONS[k];
  };

  /** The match panels are hidden while the title screen is up. */
  Hud.prototype.setTitle = function (on) { this.hudEl.classList.toggle('atTitle', !!on); };

  Hud.prototype.setWatching = function (on) {
    this.watching = !!on;
    this.keyBarFor = null;
    this.hudEl.classList.toggle('watch', this.watching);
    this.watchKey = null;
  };

  /** Boss Raid shows the boss's health bar across the top. */
  Hud.prototype.setRaid = function (on) {
    this.raid = !!on;
    this.bossKey = null;
    if (this.bossEl) this.bossEl.classList.toggle('hidden', !this.raid);
  };

  Hud.prototype.drawBoss = function (world) {
    if (!this.raid || !this.bossEl) return;
    var boss = world.boss, b = world.bossBrain;
    var html;
    if (!boss) {
      var wait = Math.max(0, Math.ceil(CC.BOSS.arriveAt - world.time));
      html = '<div class="bossName">' + esc(CC.BOSS.name) + ' <span class="dim">arrives in ' + Math.floor(wait / 60) + ':' + ('0' + wait % 60).slice(-2) + '. Stack up!</span></div>';
    } else {
      var frac = Math.max(0, boss.hp / boss.maxHp);
      var state = !boss.alive ? 'Down!' : (b.enraged ? '<b class="warn">Enraged</b>' : 'Phase ' + b.phase + ' of 3');
      var spot = boss.alive && CC.Boss ? CC.Boss.targetSpot(world) : null;
      var tgt = spot && b.targetTeam != null ? world.teams[b.targetTeam] : null;
      var what = !tgt ? '' : (spot.unit ? (spot.unit === world.playerUnit() && !this.watching ? '<b class="warn">you</b>' :
        teamTag(tgt) + "'s " + esc(CC.UNIT_TYPES[spot.unit.type].name.toLowerCase())) :
        teamTag(tgt) + "'s base" + (tgt.id === 0 && !this.watching ? ' (yours)' : ''));
      html = '<div class="bossName">' + esc(CC.BOSS.name) + ' <span class="dim">' + state + '</span>' +
        (tgt ? '<span class="right dim">hunting ' + what + '</span>' : '') + '</div>' +
        '<div class="bar boss"><div style="width:' + (frac * 100).toFixed(1) + '%"></div>' +
        '<i style="left:' + (CC.BOSS.phases[0] * 100) + '%"></i><i style="left:' + (CC.BOSS.phases[1] * 100) + '%"></i></div>';
    }
    if (html === this.bossKey) return;
    this.bossKey = html;
    this.bossEl.innerHTML = html;
  };

  /** The disaster under way (or coming), with the seconds left, at the top of the screen. */
  Hud.prototype.drawWeather = function (world) {
    if (!this.weatherEl) return;
    var d = world.disaster, html = '';
    if (d && d.active) {
      html = '<b>' + esc(CC.DISASTER.names[d.active.kind]) + '</b> <span class="dim">' + Math.max(0, Math.ceil(d.active.until - world.time)) + ' s · ' + esc(CC.DISASTER_HINTS[d.active.kind]) + '</span>';
    } else if (d && d.warned && d.next) {
      html = '<b class="warn">' + esc(CC.DISASTER.names[d.next.kind]) + ' in ' + Math.max(0, Math.ceil(d.next.at - world.time)) + ' s</b>';
    }
    if (html === this.weatherKey) return;
    this.weatherKey = html;
    this.weatherEl.innerHTML = html;
    this.weatherEl.classList.toggle('hidden', !html);
    this.weatherEl.classList.toggle('low', !!world.raid);
  };

  Hud.prototype.drawWatch = function (world, spec) {
    var keyNow = spec.label(world) + '|' + spec.speed() + '|' + (world.overtime ? 1 : 0);
    if (keyNow === this.watchKey) return;
    this.watchKey = keyNow;
    var self = this;
    var btns = CC.WATCH_SPEEDS.map(function (v, i) {
      return '<button data-speed="' + i + '" class="' + (!spec.held && spec.speedIdx === i ? 'on' : '') + '"><span class="key">' + (i + 1) + '</span> ' + v + 'x</button>';
    }).join('') + '<button data-speed="hold" class="' + (spec.held ? 'on' : '') + '"><span class="key">Space</span> ' + (spec.held ? 'Carry on' : 'Hold') + '</button>';
    this.watchEl.innerHTML = '<div>Watching · ' + esc(spec.label(world)) + (world.overtime ? ' · <b class="warn">Overtime</b>' : '') +
      (this.detailed ? ' <span class="dim">(Tab next team, F action, WASD free)</span>' : '') + '</div><div class="speeds">' + btns + '</div>';
    Array.prototype.forEach.call(this.watchEl.querySelectorAll('button') || [], function (b) {
      b.addEventListener('click', function (e) { e.currentTarget.blur(); if (self.onSpeed) self.onSpeed(b.getAttribute('data-speed')); });
    });
  };

  Hud.prototype.reset = function () {
    this.weatherKey = null;
    this.feed = [];
    this.feedEl.innerHTML = '';
    this.noticeEl.classList.remove('show');
  };

  Hud.prototype.notice = function (text, secs) {
    this.noticeEl.textContent = text;
    this.noticeEl.classList.add('show');
    this.noticeT = secs || 1.6;
  };

  /** A line in the message list. Minor lines (what other teams are up to) only show on the detailed screen or when watching. */
  Hud.prototype.log = function (html, minor) {
    if (minor && !this.detailed && !this.watching) return;
    this.feed.push({ html: html, t: this.detailed || this.watching ? 7 : 5 });
    if (this.feed.length > (this.detailed || this.watching ? 6 : 3)) this.feed.shift();
    this.renderFeed();
  };

  Hud.prototype.renderFeed = function () {
    this.feedEl.innerHTML = this.feed.map(function (f) {
      return '<div style="opacity:' + Math.min(1, f.t).toFixed(2) + '">' + f.html + '</div>';
    }).join('');
  };

  function teamTag(t) { return '<b style="color:' + t.css + '">' + esc(t.name) + '</b>'; }

  Hud.prototype.handleEvents = function (world, events) {
    for (var i = 0; i < events.length; i++) {
      var e = events[i];
      var t = e.team != null ? world.teamOf(e.team) : null;
      switch (e.type) {
        case 'notice': this.notice(e.text); break;
        case 'built':
          this.log(teamTag(t) + ' built a ' + esc(e.name), true);
          if (e.team === 0) this.notice('Built: ' + e.name);
          break;
        case 'baseBackup':
          this.log(teamTag(t) + "'s base is down to " + e.left + '% and called ' + e.units.length + (e.rank ? ' rank ' + e.rank : '') + ' backup trooper' + (e.units.length === 1 ? '' : 's'), true);
          if (e.team === 0 && !this.watching) this.notice((world.endless ? 'Backup is here' : 'Backup is here: your base is down to ' + e.left + '%') + (e.rank ? ' (rank ' + e.rank + ')' : ''));
          break;
        case 'attackStart': this.log(teamTag(t) + ' is attacking ' + teamTag(world.teamOf(e.target)), e.target !== 0); break;
        case 'bossArrive': this.log('<b class="warn">The ' + esc(CC.BOSS.name) + ' has arrived!</b>'); this.notice('The ' + CC.BOSS.name + ' is here!'); break;
        case 'bossPhase':
          this.log('<b class="warn">' + esc(CC.BOSS.name) + (e.phase === 2 ? ' is firing rockets and calling drones' : ' is angry: faster, and more drones') + '</b>');
          this.notice('Boss phase ' + e.phase);
          break;
        case 'bossEnrage': this.log('<b class="warn">The ' + esc(CC.BOSS.name) + ' is enraged!</b>'); this.notice('Boss enraged!'); break;
        case 'bossDrones': this.log(esc(CC.BOSS.name) + ' called ' + e.count + ' scrap drone' + (e.count > 1 ? 's' : ''), true); break;
        case 'bossTarget': {
          var hunted = e.unit != null ? world.unitById(e.unit) : null;
          var mine = e.team === 0 && !this.watching;
          if (hunted && hunted === world.playerUnit() && !this.watching) {
            this.log('<b class="warn">' + esc(CC.BOSS.name) + ' is hunting you!</b>');
            this.notice('The ' + CC.BOSS.name + ' is coming for you');
          } else if (hunted) this.log(esc(CC.BOSS.name) + ' goes after ' + teamTag(world.teams[e.team]) + "'s " + esc(CC.UNIT_TYPES[hunted.type].name.toLowerCase()), !mine);
          else this.log(esc(CC.BOSS.name) + ' turns on ' + teamTag(world.teams[e.team]) + (mine ? ': <b class="warn">your base!</b>' : "'s base"));
          break;
        }
        case 'bossTell':
          if (e.kind === 'smash') {
            if (e.team === 0 && !this.watching) { this.log('<b class="warn">' + esc(CC.BOSS.name) + ' leaps at your base!</b>'); this.notice('The ' + CC.BOSS.name + ' is leaping at your base'); }
            else this.log(esc(CC.BOSS.name) + ' leaps at ' + teamTag(world.teams[e.team]) + "'s base", true);
          }
          break;
        case 'bossMove':
          if (e.kind === 'charge') this.log(esc(CC.BOSS.name) + ' gets ready to charge', true);
          else if (e.kind === 'leap' || e.kind === 'roam') this.log(esc(CC.BOSS.name) + ' crouches to leap', true);
          else if (e.kind === 'rain') this.log(esc(CC.BOSS.name) + ' rains scrap shells', true);
          break;
        case 'bossDown': this.log('<b class="good">The ' + esc(CC.BOSS.name) + ' is down!</b>'); break;
        case 'friendlyFire':
          if (this.watching || e.team === 0 || e.victim === 0) {
            this.log(teamTag(t) + ' hit ' + (e.victim === 0 && !this.watching ? 'your squad' : teamTag(world.teams[e.victim])) + ' by mistake', true);
          }
          break;
        case 'allyKill':
          if (this.watching || e.team === 0 || e.victim === 0) this.log('<b class="warn">Friendly fire:</b> ' + teamTag(t) + ' knocked out a ' + teamTag(world.teams[e.victim]) + ' ' + esc(CC.UNIT_TYPES[e.unitType].name.toLowerCase()));
          break;
        case 'hqDestroyed':
          if (e.endless) {
            this.log(teamTag(t) + ' base knocked out' + (e.by != null ? ' by ' + teamTag(world.teamOf(e.by)) : '') + ', back in ' + CC.ENDLESS.downTime + ' s');
            if (e.team === 0 && !this.watching) this.notice('Your base is knocked out! Back in ' + CC.ENDLESS.downTime + ' s');
          } else this.log(teamTag(t) + (e.crumbled ? ' base crumbled away' : ' base destroyed!'));
          break;
        case 'hqOnline':
          this.log(teamTag(t) + ' base is back up', true);
          if (e.team === 0 && !this.watching) this.notice('Your base is back up');
          break;
        case 'eliminated':
          if (world.raid) {
            this.log(teamTag(t) + ' lost its base; its squad fights on');
            if (e.team === 0 && !this.watching) {
              this.notice(world.teamUnits(0, true).length ? 'Your base fell. Fight on beside your allies!' : 'Your base fell. Watching your allies.');
            }
          } else this.log(teamTag(t) + ' is out of the game');
          break;
        case 'reinforce': if (e.team === 0) this.log('Backup trooper arrived at your base', true); break;
        case 'joinAlly': this.log(teamTag(world.teams[e.team]) + "'s base fell: its squad joins " + teamTag(world.teams[e.ally])); break;
        case 'steal':
          if (e.from === 0 && !this.watching) { this.log('<b class="warn">' + teamTag(world.teams[e.team]) + ' stole a crate from your pad!</b>'); this.notice('Thief! ' + world.teams[e.team].name + ' took a crate from your pad'); }
          else if (e.unit === world.playerUnitId && !this.watching) this.notice('You stole a crate! Carry it home');
          else this.log(teamTag(world.teams[e.team]) + ' stole a crate from ' + teamTag(world.teams[e.from]), true);
          break;
        case 'stealHome': if (e.team === 0 && !this.watching) this.log('<b class="good">The stolen crate is on your pad</b>'); break;
        case 'order': this.notice('Squad: ' + CC.ORDER_NAMES[e.order]); break;
        case 'queue':
          if (e.team === 0 && !this.watching) {
            this.textT = 0; // show the change at once, so a click always means what you see
            if (e.done) this.queueMoved = this.clock;
            if (e.added) this.notice('Build list: + ' + CC.RECIPES[e.added].name + ' (' + e.added + '). ' + CC.RECIPES[e.added].blurb, 3.5);
            else if (e.removed) this.notice('Build list: removed ' + CC.RECIPES[e.removed].name);
            else if (e.done) this.log('Your squad built the ' + esc(CC.RECIPES[e.done].name) + ' from your list');
          }
          break;
        case 'outOfAmmo': if (world.playerUnitId === e.unit) this.notice((e.broke ? 'Your weapon broke' : 'Out of ammo') + ', back to your ' + CC.WEAPONS[CC.UNIT_TYPES[(world.unitById(e.unit) || { type: 'trooper' }).type].weapon].name); break;
        case 'armory':
          if (e.team === 0) {
            var gun = CC.WEAPONS[e.weapon];
            if (world.playerUnitId === e.unit) this.notice('Armory crate: ' + gun.name + ' (' + gun.ammo + (gun.melee ? ' swings' : ' shots') + ')');
            else this.log('Your squad found a ' + esc(gun.name), true);
          }
          break;
        case 'repaired': this.log(teamTag(t) + ' used a repair kit' + (e.team === 0 ? ': base fixed, ' + count(e.healed, 'unit') + ' patched up' : ''), e.team !== 0); break;
        case 'retreatWave': this.log(teamTag(t) + ' fell back from its attack', true); break;
        case 'adapt': {
          var moods = { press: 'is pressing its lead', 'dig in': 'is digging in to save its base', rebuild: 'is rebuilding its army', steady: 'has steadied' };
          if (this.watching || e.team !== 0) this.log(teamTag(t) + ' ' + (moods[e.mood] || 'changes its plan'), true);
          break;
        }
        case 'strategy': this.log(teamTag(t) + ' switches plan to <b>' + esc(CC.AI_STYLES[e.strategy].name) + '</b>', true); break;
        case 'promoted': {
          var vet = esc(CC.UNIT_TYPES[e.unitType].name);
          if (e.team === 0 && !this.watching) {
            if (e.unit === world.playerUnitId) this.notice('You reached rank ' + e.rank + ': +' + Math.round(e.rank * CC.VETERAN.bonus * 100) + '% health and damage');
            else this.log('Your ' + vet.toLowerCase() + ' reached rank ' + e.rank);
          } else this.log(teamTag(t) + ' ' + vet.toLowerCase() + ' reached rank ' + e.rank, true);
          break;
        }
        case 'disasterWarn': {
          var dn = CC.DISASTER.names[e.kind];
          this.log('<b class="warn">' + esc(dn) + ' coming!</b> ' + esc(CC.DISASTER_HINTS[e.kind]));
          this.notice(dn + ' in ' + Math.max(1, Math.round(e.at - world.time)) + ' s!');
          break;
        }
        case 'disasterStart': this.notice(CC.DISASTER.names[e.kind] + '!'); break;
        case 'disasterEnd': this.log(esc(CC.DISASTER_ENDS[e.kind]), true); break;
        case 'crateTopple': if (e.team === 0 && !this.watching) this.log('<b class="warn">The quake knocked a crate off your pad</b>'); break;
        case 'crateShaken': if (e.unit === world.playerUnitId) this.notice('The quake shook your crate loose!'); break;
        case 'overtime': this.log('<b class="warn">Overtime: every base starts to crumble</b>'); this.notice('Overtime!'); break;
        case 'hqHit':
          if (e.team === 0 && world.time - (this.lastHqWarn || -99) > 8) { this.lastHqWarn = world.time; this.log('<b class="warn">Your base is under attack!</b>'); }
          break;
      }
    }
  };

  Hud.prototype.update = function (world, dt) {
    this.clock += dt;
    if (this.noticeT > 0) { this.noticeT -= dt; if (this.noticeT <= 0) this.noticeEl.classList.remove('show'); }
    var feedChanged = false;
    this.feed = this.feed.filter(function (f) { f.t -= dt; if (f.t < 1) feedChanged = true; return f.t > 0; });
    if (feedChanged) this.renderFeed();
    this.textT -= dt;
    if (this.textT > 0) return;
    this.textT = 0.12;
    this.drawTeams(world);
    this.drawBoss(world);
    this.drawWeather(world);
    this.drawKeyBar();
    this.drawTip(world);
    if (!this.watching) {
      this.drawUnit(world);
      this.drawPad(world);
      this.drawOrders(world);
    }
    this.drawMinimap(world);
  };

  Hud.prototype.drawTeams = function (world) {
    var raid = world.raid, endless = world.endless;
    if (!this.detailed) { this.teamsEl.innerHTML = world.teams.map(function (t) { return simpleTeam(world, t); }).join(''); return; }
    this.teamsEl.innerHTML = world.teams.map(function (t) {
      if (endless) {
        // Endless War: a running score instead of a race to the last base
        var n = world.teamUnits(t.id, true).length;
        var state = t.hq.hp <= 0 ? 'base back in ' + Math.ceil(t.downT) + ' s' : count(n, 'unit') + ' · pad ' + t.pad.crates.length + (t.shieldT > 0 ? ' · shielded' : '');
        return '<div class="team">' +
          '<div class="row"><span class="dot" style="background:' + t.css + '"></span>' + esc(t.name) + (t.isPlayer ? ' (you)' : (world.sides && !world.spectator && !world.hostile(0, t.id) ? ' (ally)' : '')) +
          '<span class="right">' + state + '</span></div>' +
          '<div class="sub">' + (t.isPlayer || !t.brain ? '' : esc(t.brain.style.name) + ' · ') + count(t.stats.kills, 'KO') + ' · ' + count(t.stats.basesDown, 'base') + ' knocked out · ' + t.stats.built + ' built</div>' +
          '<div class="bar"><div style="width:' + (t.hq.hp / t.hq.maxHp * 100).toFixed(1) + '%;background:' + t.css + '"></div></div></div>';
      }
      var score = raid ? Math.round(t.stats.bossDmg) + ' boss dmg' + (t.stats.allyKills ? ' · ' + count(t.stats.allyKills, 'ally KO') : '') : count(t.stats.kills, 'KO');
      var sub = raid ? (t.isPlayer ? '' : esc(t.brain ? t.brain.style.name : '') + ' · ') + score
        : (t.isPlayer || !t.brain ? '' : esc(t.brain.style.name) + (t.alive && t.brain.adapt !== 'steady' ? ' · <span class="mood">' + esc(t.brain.adapt) + '</span>' : '') + (t.alive ? ' · ' + score : ''));
      var frac = t.alive ? t.hq.hp / t.hq.maxHp : 0;
      var units = world.teamUnits(t.id, true).length;
      return '<div class="team' + (t.alive ? '' : ' out') + '">' +
        '<div class="row"><span class="dot" style="background:' + t.css + '"></span>' + esc(t.name) + (t.isPlayer ? ' (you)' : (world.sides && !world.spectator && !world.hostile(0, t.id) ? ' (ally)' : '')) +
        '<span class="right">' + (t.alive ? count(units, 'unit') + ' · pad ' + t.pad.crates.length : (raid && units ? 'base down · ' + count(units, 'unit') : 'out')) + '</span></div>' +
        (sub ? '<div class="sub">' + sub + '</div>' : '') + roster(world, t) +
        '<div class="bar"><div style="width:' + (frac * 100).toFixed(1) + '%;background:' + t.css + '"></div></div></div>';
    }).join('');
  };

  /** A veteran's rank beside its name, as gold chevrons, with knockouts to the next rank in the tooltip. */
  function rankTag(u) {
    if (!u.rank) return '';
    var next = CC.VETERAN.kills[u.rank];
    return ' <span class="rank" title="Rank ' + u.rank + ': +' + Math.round(u.rank * CC.VETERAN.bonus * 100) + '% health and damage' +
      (next ? ', ' + (next - u.kills) + ' more knockouts to rank ' + (u.rank + 1) : '') + '">' + new Array(u.rank + 1).join('▴') + '</span>';
  }

  /** One team on the simple screen: name, one short fact and its base health. */
  // Boss Raid roster: what each allied team has right now, as icon : count; a type with none left drops out
  var ROSTER = [['trooper', '🪖'], ['grenadier', '💣'], ['heavy', '🛡️'], ['medic', '🧪'], ['turret', '🗼'], ['tank', '🚜']];
  function roster(world, t) {
    if (!world.raid && !world.sides) return '';
    var count = {};
    world.teamUnits(t.id, true).forEach(function (u) { count[u.type] = (count[u.type] || 0) + 1; });
    var html = ROSTER.filter(function (r) { return count[r[0]] > 0; }).map(function (r) {
      return '<span class="ri" title="' + CC.UNIT_TYPES[r[0]].name + '">' + r[1] + ' ' + count[r[0]] + '</span>';
    }).join('');
    return '<div class="roster">' + (html || '<span class="dim">no troops</span>') + '</div>';
  }
  CC.rosterHtml = roster;

  function simpleTeam(world, t) {
    var units = world.teamUnits(t.id, true).length, right;
    if (world.endless) right = t.hq.hp <= 0 ? 'back in ' + Math.ceil(t.downT) + ' s' : (t.shieldT > 0 ? 'shielded' : count(t.stats.kills, 'KO'));
    else if (world.raid) right = t.alive ? Math.round(t.stats.bossDmg) + ' boss dmg' : (units ? 'base down' : 'out');
    else right = t.alive ? count(units, 'unit') : 'out';
    var frac = t.alive ? Math.max(0, t.hq.hp / t.hq.maxHp) : 0;
    return '<div class="team' + (t.alive || (world.raid && units) ? '' : ' out') + '">' +
      '<div class="row"><span class="dot" style="background:' + t.css + '"></span>' + esc(t.name) + (t.isPlayer ? ' (you)' : (world.sides && !world.spectator && !world.hostile(0, t.id) ? ' (ally)' : '')) +
      '<span class="right">' + right + '</span></div>' + roster(world, t) +
      '<div class="bar"><div style="width:' + (frac * 100).toFixed(1) + '%;background:' + t.css + '"></div></div></div>';
  }

  Hud.prototype.drawUnit = function (world) {
    var u = world.playerUnit();
    if (!u) { this.unitEl.innerHTML = '<div class="dim">' + (world.raid && !world.teams[0].alive ? 'Your squad is gone. Watching the raid.' : (world.sides && !world.teams[0].alive ? 'Your base and squad are gone. Watching your ally.' : 'Waiting for backup...')) + '</div>'; return; }
    var w = CC.WEAPONS[u.weapon];
    var frac = u.hp / u.maxHp;
    var mates = world.teamUnits(0, true).length;
    var resting = world.teamUnits(0, true).filter(function (m) { return m !== u && m.retreating; }).length; // gone home hurt
    if (!this.detailed) {
      // the simple card: what you are, your health, your gun, and what your squad is doing
      this.unitEl.innerHTML =
        '<div class="title">' + esc(CC.UNIT_TYPES[u.type].name) + rankTag(u) + '<span class="right dim">' + esc(w.name) + (w.ammo ? ' · ' + u.ammo : '') + '</span></div>' +
        '<div class="bar hp"><div style="width:' + (frac * 100).toFixed(1) + '%"></div></div>' +
        '<div class="dim">Squad of ' + mates + ': ' + esc(CC.ORDER_NAMES[world.teams[0].squadOrder] || '') + (resting ? ' · ' + resting + ' healing' : '') + '</div>';
      return;
    }
    this.unitEl.innerHTML =
      '<div class="title">' + esc(CC.UNIT_TYPES[u.type].name) + rankTag(u) + '<span class="right dim">' + mates + ' in squad' + (resting ? ', ' + resting + ' healing' : '') + '</span></div>' +
      '<div class="bar hp"><div style="width:' + (frac * 100).toFixed(1) + '%"></div></div>' +
      '<div>' + esc(w.name) + (w.ammo ? ' · ' + u.ammo + ' left' : '') + '</div>' +
      (CC.heightAt(u.x, u.z) > 1.2 ? '<div class="good">High ground: longer range, harder hits</div>' : '') +
      '<div class="dim">' + (u.carrying ? (u.carrying.kind === 'repair' ? 'Carrying a repair kit (drop it on your pad)' : 'Carrying a crate (E to drop)') : (u.canCarry ? 'Hands free' : 'Cannot carry crates')) + '</div>';
  };

  Hud.prototype.drawPad = function (world) {
    var team = world.teams[0];
    this.padEl.classList.toggle('hidden', !team.alive);
    if (!team.alive) return;
    var n = team.pad.crates.length;
    var u = world.playerUnit();
    var onPad = u && CC.dist(u.x, u.z, team.pad.x, team.pad.z) <= team.pad.r;
    var recipe = world.padRecipe(team);
    var q = team.buildQueue, first = q.length ? world.buildBlocked(team, q[0]) : null;
    this.padHeadEl.innerHTML = n === 0 ? 'Pad empty: bring crates' :
      'Pad: ' + n + ' → ' + esc(recipe.name) + (onPad ? ' <span class="key">B</span> build' : this.detailed ? ' (stand on it, press B)' : '');
    // why the first build on your list has to wait, if it does
    this.padWhyEl.classList.toggle('hidden', !first);
    this.padWhyEl.textContent = first ? CC.RECIPES[q[0]].name + ' has to wait: ' + first : '';
    var makes = n ? world.padKey(team) : 0, full = q.length >= CC.QUEUE_MAX;
    this.troopBtns.forEach(function (b, i) {
      var k = i + 1, why = world.buildBlocked(team, k), r = CC.RECIPES[k];
      b.classList.toggle('on', k === makes);
      b.classList.toggle('wait', !!why || full);
      var title = r.name + ' (key ' + k + ', ' + count(CC.costOf(k), 'crate') + '): ' + r.blurb + (full ? ' Your build list is full.' : why ? ' ' + why + ' right now.' : '');
      if (b.title !== title) b.title = title;
    });
    // your build list: a squadmate builds the first item as soon as the pad has the crates for it
    var key = q.join() + '|' + !!first;
    if (key === this.queueKey) return;
    this.queueKey = key;
    var self = this;
    this.queueBtns.forEach(function (b, i) {
      var k = q[i];
      b.className = 'slot' + (k ? ' full' : '') + (k && i === 0 ? ' next' : '') + (k && i === 0 && first ? ' wait' : '');
      b.innerHTML = k ? '<span class="pic">' + self.troopPic(k) + '</span><span class="x">×</span>' : '';
      b.title = k ? CC.RECIPES[k].name + (i === 0 ? ', next on your build list' : '') + ': click to take it off' : 'Your build list: click a troop below to add it';
    });
  };

  Hud.prototype.drawOrders = function (world) {
    var cur = world.teams[0].squadOrder;
    Array.prototype.forEach.call(this.ordersEl.querySelectorAll('button'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-order') === cur);
    });
  };

  /** The ground under the minimap's dots: this arena's colours, hills, snow, ice, water, bridges, trees and rocks. Drawn once per match. */
  Hud.prototype.miniGround = function (world) {
    if (this.miniFor === world) return this.miniBase;
    this.miniFor = world;
    var W = this.mini.width, s = W / CC.WORLD.size, map = world.map, look = map.look || {};
    var base = this.miniBase = document.createElement('canvas');
    base.width = base.height = W;
    var c = base.getContext('2d');
    function px(v) { return (v + CC.WORLD.half) * s; }
    function hex(n) { return '#' + ('000000' + n.toString(16)).slice(-6); }
    function box(o, color) { c.fillStyle = color; c.fillRect(px(o.x - o.w / 2), px(o.z - o.d / 2), o.w * s, o.d * s); }
    function round(o, r, color) { c.fillStyle = color; c.beginPath(); c.arc(px(o.x), px(o.z), r * s, 0, 7); c.fill(); }
    c.fillStyle = (look.ground || ['#86b960'])[0];
    c.fillRect(0, 0, W, W);
    c.globalAlpha = 0.45;
    map.hills.forEach(function (h) { round(h, (h.r + h.r2) / 2, hex(look.high || 0xd9c48f)); round(h, h.r, hex(look.high || 0xd9c48f)); });
    c.globalAlpha = 1;
    var tint = { snow: '#b4c6dc', ice: '#8cc8ee', ford: '#6fb2d8' };
    map.zones.forEach(function (z) { if (z.r != null) round(z, z.r, tint[z.kind]); else box(z, tint[z.kind]); });
    // darker ground, so the teams' dots stand out on snow and sand as well as on grass
    c.fillStyle = 'rgba(14, 22, 34, 0.48)';
    c.fillRect(0, 0, W, W);
    world.obstacles.forEach(function (o) { if (o.kind === 'water') box(o, hex(look.water || 0x3f8fc4)); });
    (map.decor || []).forEach(function (d) { if (d.kind === 'bridge') box(d, '#a9825a'); });
    world.obstacles.forEach(function (o) {
      if (o.kind === 'water') return;
      if (o.kind === 'tree') round(o, 1.1, hex((look.tree || [0, 0x2f6b46])[1]));
      else box(o, hex((look[o.kind === 'mountain' ? 'mountain' : 'rock'] || [0xa8957a])[0]));
    });
    return base;
  };

  Hud.prototype.drawMinimap = function (world) {
    var c = this.miniCtx, W = this.mini.width, s = W / CC.WORLD.size, k = W / 180; // k: sizes below are for a 180 px map
    function px(x) { return (x + CC.WORLD.half) * s; }
    function ring(x, z, r, color, width) { c.strokeStyle = color; c.lineWidth = width * k; c.beginPath(); c.arc(px(x), px(z), r, 0, 7); c.stroke(); }
    c.drawImage(this.miniGround(world), 0, 0);
    world.teams.forEach(function (t) {
      c.fillStyle = t.alive && t.hq.hp > 0 ? t.css : '#555';
      c.fillRect(px(t.hq.x - 2), px(t.hq.z - 2), 4 * s, 4 * s);
      if (t.alive) ring(t.pad.x, t.pad.z, t.pad.r * s, t.css, 1.5);
    });
    c.fillStyle = '#ffc670';
    c.strokeStyle = 'rgba(10, 14, 20, 0.7)';
    c.lineWidth = k;
    world.crates.forEach(function (cr) {
      if (cr.state === 'pad') return;
      c.strokeRect(px(cr.x) - 1.5 * k, px(cr.z) - 1.5 * k, 3 * k, 3 * k);
      c.fillRect(px(cr.x) - 1.5 * k, px(cr.z) - 1.5 * k, 3 * k, 3 * k);
    });
    var me = world.playerUnit();
    world.units.forEach(function (u) {
      var r = (u.type === 'boss' ? 6 : (u.static ? 2.5 : (u.type === 'tank' ? 3.5 : 2.2))) * k;
      ring(u.x, u.z, r, 'rgba(10, 14, 20, 0.75)', 1.6);
      c.fillStyle = world.teamOf(u.team).css;
      c.beginPath(); c.arc(px(u.x), px(u.z), r, 0, 7); c.fill();
    });
    if (me) ring(me.x, me.z, 4.5 * k, '#fff', 2);
    // your base is being hit: a red ring spreads from it, so you see it wherever you are
    var hq = world.teams[0].hq;
    if (!this.watching && hq.hp > 0 && hq.hurtT != null && world.time - hq.hurtT < 2.5) {
      var t = (world.time * 1.4) % 1;
      ring(hq.x, hq.z, 8 * k, '#ff4d4d', 2.5);
      c.globalAlpha = 1 - t;
      ring(hq.x, hq.z, (8 + 9 * t) * k, '#ff4d4d', 3);
      c.globalAlpha = 1;
    }
  };

  /** The end screen's table: a row for each team, the winners (or whoever hurt the boss most) first. */
  CC.resultTable = function (world, watching) {
    var raid = world.raid, sides = world.sides, allyHits = raid && world.ff.kills > 0;
    function won(t) { return raid ? world.raidResult === 'win' : sides ? sides[t.id] === world.winnerSide : t.alive && (watching ? t.id === world.winner : world.result === 'win'); }
    function row(cells, tag, cls) { return '<tr' + (cls ? ' class="' + cls + '"' : '') + '>' + cells.map(function (c) { return '<' + tag + '>' + c + '</' + tag + '>'; }).join('') + '</tr>'; }
    var teams = world.teams.slice().sort(function (a, b) {
      return raid ? b.stats.bossDmg - a.stats.bossDmg : (won(b) - won(a)) || (b.alive - a.alive) || (b.stats.kills - a.stats.kills);
    });
    return '<table>' + row(['Team', 'Base'].concat(raid ? ['Boss damage'] : ['Knocked out'], allyHits ? ['Allies downed'] : [], ['Lost', 'Built']), 'th') + teams.map(function (t) {
      var you = !watching && t.id === 0;
      var who = you ? 'you' : (!watching && sides && sides[t.id] === sides[0] ? 'your ally · ' : '') + (t.brain && t.brain.style ? t.brain.style.name : 'AI');
      var hp = t.alive && t.hq.hp > 0 ? Math.max(1, Math.round(100 * t.hq.hp / t.hq.maxHp)) + '%' : '<span class="dim">fell</span>';
      return row([teamTag(t) + ' <span class="dim">' + esc(who) + '</span>', hp, raid ? Math.round(t.stats.bossDmg) : t.stats.kills]
        .concat(allyHits ? [t.stats.allyKills] : [], [t.stats.lost, t.stats.built]), 'td', won(t) && !raid ? 'won' : '');
    }).join('') + '</table>';
  };

  CC.Hud = Hud;
})(typeof globalThis !== 'undefined' ? globalThis : this);
