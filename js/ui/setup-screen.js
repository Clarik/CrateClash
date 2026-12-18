/* Crate Clash - the setup on the title screen: play or watch, the game, teams and map up front; names, colours, plans, difficulty, disasters and the screen under More options. */
(function (root) {
  'use strict';
  var CC = root.CC || (root.CC = {});

  /**
   * Builds the setup controls inside container. onChange(setup) runs after every change with a cleaned-up setup.
   * Picking a colour another team already wears swaps the two teams' colours.
   */
  function SetupScreen(container, setup, onChange) {
    this.box = container;
    this.moreOpen = false;   // More options starts folded away
    this.setup = CC.normalizeSetup(setup);
    this.onChange = onChange;
    this.build();
  }

  function node(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  SetupScreen.prototype.build = function () {
    var self = this;
    this.box.innerHTML = '';
    this.rows = [];
    // mode: play a team, or watch the AI teams fight
    var modeRow = node('div', 'setupOpts');
    this.modeBtns = [['play', 'Play'], ['watch', 'Watch the AI']].map(function (m) {
      var b = node('button', 'ghost', m[1]);
      b.addEventListener('click', function (e) { if (e && e.currentTarget) e.currentTarget.blur(); self.setup.mode = m[0]; self.changed(); });
      modeRow.appendChild(b);
      return b;
    });
    // what kind of match: every team for itself, or everyone against the boss
    modeRow.appendChild(node('span', 'dim gap', 'Game:'));
    var gameTips = {
      versus: 'Every team for itself: last base standing wins.',
      raid: 'Every team works together against one giant boss. Shots hurt allies too.',
      endless: 'No winner and no end: a knocked-out base comes back after 20 seconds, and a base under attack sends out troopers. Play as long as you like.'
    };
    this.gameKeys = ['versus', 'raid', 'endless'];
    this.gameBtns = [['versus', 'Versus'], ['raid', 'Boss Raid'], ['endless', 'Endless War']].map(function (m) {
      var b = node('button', 'ghost', m[1]);
      b.title = gameTips[m[0]];
      b.addEventListener('click', function (e) { if (e && e.currentTarget) e.currentTarget.blur(); self.setup.game = m[0]; self.changed(); });
      modeRow.appendChild(b);
      return b;
    });
    this.box.appendChild(modeRow);

    // the choices most matches need: how many teams and where. Everything else waits under More options.
    var quick = node('div', 'setupOpts');
    this.countLabel = node('span', 'dim', 'Rivals:');
    quick.appendChild(this.countLabel);
    this.countBtns = [1, 2, 3].map(function (n) {
      var b = node('button', 'ghost', String(n));
      b.title = n + ' AI ' + (n === 1 ? 'team' : 'teams');
      b.addEventListener('click', function (e) { if (e && e.currentTarget) e.currentTarget.blur(); self.setup.aiTeams = n; self.changed(); });
      quick.appendChild(b);
      return b;
    });
    quick.appendChild(node('span', 'dim gap', 'Map:'));
    this.mapBtns = CC.MAP_KEYS.concat(['random']).map(function (k) {
      var b = node('button', 'ghost', k === 'random' ? 'Random' : CC.MAPS[k].name);
      b.addEventListener('click', function (e) { if (e && e.currentTarget) e.currentTarget.blur(); self.setup.map = k; self.changed(); });
      quick.appendChild(b);
      return { key: k, el: b };
    });
    this.box.appendChild(quick);
    this.mapBlurb = node('div', 'dim blurb', '');
    this.box.appendChild(this.mapBlurb);

    // More options: team names, colours and AI plans, AI difficulty, disasters, how much the screen shows, reset
    var moreRow = node('div', 'setupOpts moreRow');
    this.moreBtn = node('button', 'ghost small', '');
    this.moreBtn.addEventListener('click', function (e) { if (e && e.currentTarget) e.currentTarget.blur(); self.moreOpen = !self.moreOpen; self.show(); });
    moreRow.appendChild(this.moreBtn);
    this.moreSummary = node('span', 'dim gap', '');
    moreRow.appendChild(this.moreSummary);
    this.box.appendChild(moreRow);
    this.more = node('div', 'more');
    this.box.appendChild(this.more);

    this.labels = [];
    for (var i = 0; i < 4; i++) this.rows.push(this.makeRow(i, i === 0 ? 'You' : 'AI ' + i));

    var opts = node('div', 'setupOpts');
    this.diffLabel = node('span', 'dim', 'AI:');
    opts.appendChild(this.diffLabel);
    this.diffBtns = ['easy', 'normal', 'hard'].map(function (d) {
      var b = node('button', 'ghost', CC.DIFFICULTY[d].name);
      b.addEventListener('click', function (e) { if (e && e.currentTarget) e.currentTarget.blur(); self.setup.difficulty = d; self.changed(); });
      opts.appendChild(b);
      return b;
    });
    // random disasters: rain, fog, lightning and earthquakes, for every team alike
    this.disasterBtn = node('button', 'ghost', '');
    this.disasterBtn.title = 'Rain, fog, lightning and earthquakes strike now and then, with a warning first. They hit every team, your unit and the crates alike.';
    this.disasterBtn.addEventListener('click', function (e) { if (e && e.currentTarget) e.currentTarget.blur(); self.setup.disasters = !self.setup.disasters; self.changed(); });
    opts.appendChild(node('span', 'dim gap', 'Disasters:'));
    opts.appendChild(this.disasterBtn);
    // how much the game screen shows: just what you need, or every panel
    opts.appendChild(node('span', 'dim gap', 'Screen:'));
    this.hudBtns = [['simple', 'Simple'], ['detailed', 'Detailed']].map(function (m) {
      var b = node('button', 'ghost', m[1]);
      b.title = m[0] === 'simple' ? 'Team health, your unit, your pad and build list, and a short key bar.' :
        'Every panel: team plans and scores, the order buttons, the crate recipe strip, a bigger map and every message.';
      b.addEventListener('click', function (e) { if (e && e.currentTarget) e.currentTarget.blur(); self.setup.hud = m[0]; self.changed(); });
      opts.appendChild(b);
      return b;
    });
    this.more.appendChild(opts);
    // the page's reset button moves in here too
    var reset = typeof document !== 'undefined' && document.getElementById ? document.getElementById('resetSetupBtn') : null;
    var wrap = node('div', 'setupOpts backRow');
    // a way back from the long list of options, at the bottom where you finish reading (Esc does the same)
    this.backBtn = node('button', 'small', '◂ Back');
    this.backBtn.title = 'Fold the extra options away and go back to the main setup (Esc).';
    this.backBtn.addEventListener('click', function (e) { if (e && e.currentTarget) e.currentTarget.blur(); self.closeMore(); });
    wrap.appendChild(this.backBtn);
    if (reset) wrap.appendChild(reset);
    this.more.appendChild(wrap);
    this.show();
  };

  SetupScreen.prototype.makeRow = function (i, label) {
    var self = this;
    var row = node('div', 'teamRow');
    var lab = node('span', 'teamLabel', label);
    this.labels.push(lab);
    row.appendChild(lab);
    var name = node('input', 'teamName');
    name.type = 'text';
    name.maxLength = CC.NAME_MAX;
    name.spellcheck = false;
    name.setAttribute('aria-label', label + ' name');
    name.addEventListener('input', function () {
      self.setup.teams[i].name = name.value;
      self.changed(true);
    });
    name.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === 'Escape') name.blur(); });
    row.appendChild(name);
    var sw = node('div', 'swatches');
    var swatches = CC.TEAM_COLORS.map(function (c) {
      var b = node('button', 'swatch');
      b.title = c.name;
      b.setAttribute('aria-label', label + ': ' + c.name);
      b.style.background = '#' + ('000000' + c.hex.toString(16)).slice(-6);
      b.addEventListener('click', function (e) { if (e && e.currentTarget) e.currentTarget.blur(); self.pickColor(i, c.key); });
      sw.appendChild(b);
      return { key: c.key, el: b };
    });
    row.appendChild(sw);
    // an AI team's plan: random each match, or one picked here; Tab-like cycling on each click
    var strat = node('button', 'ghost small strat', '');
    strat.addEventListener('click', function (e) {
      if (e && e.currentTarget) e.currentTarget.blur();
      var keys = ['random'].concat(CC.STRATEGY_KEYS);
      var at = keys.indexOf(self.setup.teams[i].strategy);
      self.setup.teams[i].strategy = keys[(at + 1) % keys.length];
      self.changed();
    });
    row.appendChild(strat);
    this.more.appendChild(row);
    return { el: row, name: name, swatches: swatches, strat: strat };
  };

  /** Back to the default teams, colours, two AI teams and Normal. */
  SetupScreen.prototype.reset = function () {
    this.setup = CC.defaultSetup();
    this.changed();
  };

  /** Give team i the colour; a team already wearing it takes team i's old colour. */
  SetupScreen.prototype.pickColor = function (i, key) {
    var teams = this.setup.teams;
    var old = teams[i].color;
    for (var j = 0; j < teams.length; j++) if (j !== i && teams[j].color === key) teams[j].color = old;
    teams[i].color = key;
    this.changed();
  };

  SetupScreen.prototype.changed = function (typing) {
    // while typing, the box keeps what was typed; the cleaned name is what the game uses
    this.setup = CC.normalizeSetup(this.setup);
    this.show(typing);
    if (this.onChange) this.onChange(this.setup);
  };

  SetupScreen.prototype.show = function (typing) {
    var s = this.setup;
    this.rows.forEach(function (r, i) {
      var t = s.teams[i];
      var c = CC.colorByKey(t.color);
      if (!typing) r.name.value = t.name;
      r.name.placeholder = c.name;
      r.name.style.borderColor = '#' + ('000000' + c.hex.toString(16)).slice(-6);
      r.el.classList.toggle('off', i > s.aiTeams);
      var mine = i === 0 && s.mode === 'play';
      r.strat.style.visibility = mine ? 'hidden' : 'visible';
      var st = t.strategy === 'random' ? null : CC.AI_STYLES[t.strategy];
      r.strat.textContent = st ? st.name : 'Random plan';
      r.strat.title = st ? st.name + ': ' + st.about : 'A different plan each match';
      r.swatches.forEach(function (w) {
        w.el.classList.toggle('on', w.key === t.color);
        var taken = s.teams.some(function (o, j) { return j !== i && j <= s.aiTeams && o.color === w.key; });
        w.el.classList.toggle('taken', taken);
      });
    });
    var watch = s.mode === 'watch';
    var raid = s.game === 'raid';
    this.countLabel.textContent = watch ? 'Teams:' : (raid ? 'Allies:' : 'Rivals:');
    this.diffLabel.textContent = raid ? 'Boss:' : 'AI:';
    this.countBtns.forEach(function (b, k) {
      b.classList.toggle('on', k + 1 === s.aiTeams);
      b.textContent = String(watch ? k + 2 : k + 1);
      b.title = watch ? (k + 2) + ' AI teams' : (k + 1) + ' AI ' + (raid ? (k === 0 ? 'ally' : 'allies') : (k === 0 ? 'team' : 'teams'));
    });
    var keys = this.gameKeys;
    this.gameBtns.forEach(function (b, k) { b.classList.toggle('on', keys[k] === s.game); });
    this.modeBtns.forEach(function (b, k) { b.classList.toggle('on', (k === 0 ? 'play' : 'watch') === s.mode); });
    this.labels[0].textContent = s.mode === 'watch' ? 'AI 0' : 'You';
    this.mapBtns.forEach(function (m) { m.el.classList.toggle('on', m.key === s.map); });
    this.disasterBtn.textContent = s.disasters ? 'On' : 'Off';
    this.disasterBtn.classList.toggle('on', !!s.disasters);
    this.mapBlurb.textContent = s.map === 'random' ? 'A different environment each match.' : CC.MAPS[s.map].blurb;
    var keys = ['easy', 'normal', 'hard'];
    this.diffBtns.forEach(function (b, k) { b.classList.toggle('on', keys[k] === s.difficulty); });
    this.hudBtns.forEach(function (b, k) { b.classList.toggle('on', (k === 0 ? 'simple' : 'detailed') === s.hud); });
    if (this.musicBtns) { var lv = this.music.level; this.musicBtns.forEach(function (b, k) { b.classList.toggle('on', ['off', 'low', 'normal'][k] === lv); }); }
    this.more.classList.toggle('hidden', !this.moreOpen);
    this.moreBtn.textContent = this.moreOpen ? 'Fewer options ▴' : 'More options ▾';
    this.moreSummary.textContent = this.moreOpen ? '' : CC.setupChanges(s).join(' · ');
  };

  /** Music volume buttons (Off, Low, Normal) in More options; they act at once and are remembered. */
  SetupScreen.prototype.addMusic = function (music) {
    var self = this;
    this.music = music;
    var row = node('div', 'setupOpts');
    row.appendChild(node('span', 'dim', 'Music:'));
    this.musicBtns = [['off', 'Off'], ['low', 'Low'], ['normal', 'Normal']].map(function (m) {
      var b = node('button', 'ghost', m[1]);
      b.title = 'Background music, made in the game. U turns it off and on during a match; M silences every sound.';
      b.addEventListener('click', function (e) { if (e && e.currentTarget) e.currentTarget.blur(); music.setLevel(m[0]); self.show(); });
      row.appendChild(b);
      return b;
    });
    this.more.insertBefore ? this.more.insertBefore(row, this.backBtn.parentNode) : this.more.appendChild(row);
    this.show();
  };

  /** Fold More options away again and bring the top of the setup back into view. True if it was open. */
  SetupScreen.prototype.closeMore = function () {
    if (!this.moreOpen) return false;
    this.moreOpen = false;
    this.show();
    if (this.moreBtn && this.moreBtn.scrollIntoView) this.moreBtn.scrollIntoView({ block: 'nearest' });
    return true;
  };

  /** What a setup changes from the defaults, in a few words each, shown beside More options while it is folded. */
  CC.setupChanges = function (setup) {
    var s = CC.normalizeSetup(setup), d = CC.defaultSetup(), out = [];
    if (s.difficulty !== d.difficulty) out.push((s.game === 'raid' ? 'Boss ' : 'AI ') + CC.DIFFICULTY[s.difficulty].name.toLowerCase());
    if (s.disasters) out.push('Disasters on');
    if (s.hud === 'detailed') out.push('Detailed screen');
    var looks = s.teams.some(function (t, i) { return t.name || t.color !== d.teams[i].color; });
    if (looks) out.push('Your names and colours');
    if (s.teams.some(function (t) { return t.strategy !== 'random'; })) out.push('Set AI plans');
    return out;
  };

  CC.SetupScreen = SetupScreen;
})(typeof globalThis !== 'undefined' ? globalThis : this);
