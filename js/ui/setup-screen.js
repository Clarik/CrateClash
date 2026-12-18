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

  /** A setup row: a label in a fixed column and a segmented group of buttons beside it. */
  var building = null; // the SetupScreen being built, so its rows know whom to tell about a change
  function row(label) {
    var el = node('div', 'setupRow');
    var lab = node('span', 'rowLabel', label);
    var group = node('div', 'seg');
    el.appendChild(lab);
    el.appendChild(group);
    return { el: el, label: lab, seg: group, owner: building };
  }

  /** One button of a row's segmented group; act() changes the setup, then the screen redraws. */
  function seg(r, text, tip, act) {
    var b = node('button', 'segBtn', text);
    if (tip) b.title = tip;
    b.addEventListener('click', function (e) {
      if (e && e.currentTarget) e.currentTarget.blur();
      act();
      r.owner.changed();
    });
    r.seg.appendChild(b);
    return b;
  }

  SetupScreen.prototype.build = function () {
    var self = this;
    building = this;
    this.box.innerHTML = '';
    this.rows = [];
    // each choice is a labelled row: the label in a fixed column, its buttons as one segmented control
    // play a team, or watch the AI teams fight
    var mode = row('Mode');
    this.modeBtns = [['play', 'Play'], ['watch', 'Watch the AI']].map(function (m) {
      return seg(mode, m[1], null, function () { self.setup.mode = m[0]; });
    });
    this.box.appendChild(mode.el);
    // what kind of match: every team for itself, or everyone against the boss
    var gameTips = {
      versus: 'Every team for itself: last base standing wins.',
      raid: 'Every team works together against one giant boss. Shots hurt allies too.',
      endless: 'No winner and no end: a knocked-out base comes back after 20 seconds, and a base under attack sends out troopers. Play as long as you like.'
    };
    this.gameKeys = ['versus', 'raid', 'endless'];
    var game = row('Game');
    this.gameBtns = [['versus', 'Versus'], ['raid', 'Boss Raid'], ['endless', 'Endless War']].map(function (m) {
      return seg(game, m[1], gameTips[m[0]], function () { self.setup.game = m[0]; });
    });
    this.box.appendChild(game.el);

    // the choices most matches need: how many teams and where. Everything else waits under More options.
    var count = row('Rivals');
    this.countLabel = count.label;
    this.countBtns = [1, 2, 3].map(function (n) {
      return seg(count, String(n), n + ' AI ' + (n === 1 ? 'team' : 'teams'), function () { self.setup.aiTeams = n; self.setup.pairs = false; });
    });
    // 2 vs 2 (Versus only): you and an AI ally against two AI teams
    this.pairsBtn = seg(count, '2 vs 2', 'You and an AI ally against two AI teams. Allies cannot hurt each other or take crates from each other.', function () { self.setup.pairs = true; self.setup.aiTeams = 3; });
    this.box.appendChild(count.el);
    var map = row('Map');
    this.mapBtns = CC.MAP_KEYS.concat(['random']).map(function (k) {
      return { key: k, el: seg(map, k === 'random' ? 'Random' : CC.MAPS[k].name, null, function () { self.setup.map = k; }) };
    });
    this.box.appendChild(map.el);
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

    var head = node('div', 'teamRow teamHead');
    ['Team', 'Name', 'Colour', 'Plan'].forEach(function (h) { head.appendChild(node('span', null, h)); });
    this.more.appendChild(head);
    this.labels = [];
    for (var i = 0; i < 4; i++) this.rows.push(this.makeRow(i, i === 0 ? 'You' : 'AI ' + i));

    var diff = row('AI');
    this.diffLabel = diff.label;
    this.diffBtns = ['easy', 'normal', 'hard'].map(function (d) {
      return seg(diff, CC.DIFFICULTY[d].name, null, function () { self.setup.difficulty = d; });
    });
    this.more.appendChild(diff.el);
    // random disasters: rain, fog, lightning and earthquakes, for every team alike
    var dis = row('Disasters');
    var disTip = 'Rain, fog, lightning and earthquakes strike now and then, with a warning first. They hit every team, your unit and the crates alike.';
    this.disasterBtns = [false, true].map(function (on) {
      return seg(dis, on ? 'On' : 'Off', disTip, function () { self.setup.disasters = on; });
    });
    this.more.appendChild(dis.el);
    // how much the game screen shows: just what you need, or every panel
    var scr = row('Screen');
    this.hudBtns = [['simple', 'Simple'], ['detailed', 'Detailed']].map(function (m) {
      return seg(scr, m[1], m[0] === 'simple' ? 'Team health, your unit, your pad and build list, and a short key bar.' :
        'Every panel: team plans and scores, the order buttons, the crate recipe strip, a bigger map and every message.', function () { self.setup.hud = m[0]; });
    });
    this.more.appendChild(scr.el);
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
    var strat = node('button', 'segBtn strat', '');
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
      var hex = '#' + ('000000' + c.hex.toString(16)).slice(-6);
      r.name.style.borderColor = hex;
      r.el.style.borderLeftColor = hex; // the team's colour as a stripe down the row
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
    this.countLabel.textContent = watch ? 'Teams' : (raid ? 'Allies' : 'Rivals');
    this.diffLabel.textContent = raid ? 'Boss' : 'AI';
    var versus = s.game === 'versus';
    this.pairsBtn.style.display = versus ? '' : 'none';
    this.pairsBtn.classList.toggle('on', !!s.pairs);
    this.pairsBtn.title = watch ? 'Two AI teams against two AI teams.' : 'You and an AI ally against two AI teams. Allies cannot hurt each other or take crates from each other.';
    this.countBtns.forEach(function (b, k) {
      b.classList.toggle('on', k + 1 === s.aiTeams && !s.pairs);
      b.textContent = String(watch ? k + 2 : k + 1);
      b.title = watch ? (k + 2) + ' AI teams' : (k + 1) + ' AI ' + (raid ? (k === 0 ? 'ally' : 'allies') : (k === 0 ? 'team' : 'teams'));
    });
    var keys = this.gameKeys;
    this.gameBtns.forEach(function (b, k) { b.classList.toggle('on', keys[k] === s.game); });
    this.modeBtns.forEach(function (b, k) { b.classList.toggle('on', (k === 0 ? 'play' : 'watch') === s.mode); });
    this.labels[0].textContent = s.mode === 'watch' ? 'AI 0' : 'You';
    this.labels[1].textContent = s.pairs ? (s.mode === 'watch' ? 'AI 1 (ally)' : 'Ally') : 'AI 1';
    this.mapBtns.forEach(function (m) { m.el.classList.toggle('on', m.key === s.map); });
    this.disasterBtns.forEach(function (b, k) { b.classList.toggle('on', !!s.disasters === (k === 1)); });
    this.mapBlurb.textContent = s.map === 'random' ? 'A different environment each match.' : CC.MAPS[s.map].blurb;
    var keys = ['easy', 'normal', 'hard'];
    this.diffBtns.forEach(function (b, k) { b.classList.toggle('on', keys[k] === s.difficulty); });
    this.hudBtns.forEach(function (b, k) { b.classList.toggle('on', (k === 0 ? 'simple' : 'detailed') === s.hud); });
    this.more.classList.toggle('hidden', !this.moreOpen);
    this.moreBtn.textContent = this.moreOpen ? 'Fewer options ▴' : 'More options ▾';
    this.moreSummary.textContent = this.moreOpen ? '' : CC.setupChanges(s).join(' · ');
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
    if (s.pairs) out.push('2 vs 2');
    if (s.disasters) out.push('Disasters on');
    if (s.hud === 'detailed') out.push('Detailed screen');
    var looks = s.teams.some(function (t, i) { return t.name || t.color !== d.teams[i].color; });
    if (looks) out.push('Your names and colours');
    if (s.teams.some(function (t) { return t.strategy !== 'random'; })) out.push('Set AI plans');
    return out;
  };

  CC.SetupScreen = SetupScreen;
})(typeof globalThis !== 'undefined' ? globalThis : this);
