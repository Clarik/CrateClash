/* Crate Clash - tiny sound effects made with Web Audio (no sound files). M mutes. */
(function (root) {
  'use strict';
  var CC = root.CC || (root.CC = {});

  function Sound() {
    this.ctx = null;
    this.muted = false;
    this.sfx = 1; // sound-effects volume, 0 to 1 (Settings)
    try {
      this.muted = localStorage.getItem('crateclash.muted') === '1';
      var v = parseFloat(localStorage.getItem('crateclash.sfx'));
      if (!isNaN(v)) this.sfx = Math.max(0, Math.min(1, v));
    } catch (e) { /* file:// may block storage */ }
    this.last = {};
    this.onUnlock = null;
  }

  /** Sound-effects volume from 0 to 1, remembered between visits. */
  Sound.prototype.setSfx = function (v) {
    this.sfx = Math.max(0, Math.min(1, v));
    if (this.master) this.master.gain.value = 0.35 * this.sfx;
    try { localStorage.setItem('crateclash.sfx', String(this.sfx)); } catch (e) { /* ignore */ }
  };

  /** Mute everything (M or the Settings box), remembered between visits. */
  Sound.prototype.setMuted = function (m) {
    this.muted = !!m;
    if (this.out) this.out.gain.value = this.muted ? 0 : 1;
    try { localStorage.setItem('crateclash.muted', this.muted ? '1' : '0'); } catch (e) { /* ignore */ }
    return this.muted;
  };

  /** True once the browser lets the game make sound (after the first click or key press). */
  Sound.prototype.ready = function () { return !!this.ctx && this.ctx.state !== 'suspended'; };

  /** Browsers only allow audio after a click or key press. */
  Sound.prototype.unlock = function () {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    // out: everything (mute); master: sound effects (their volume); the music joins out on its own gain
    this.out = this.ctx.createGain();
    this.out.gain.value = this.muted ? 0 : 1;
    this.out.connect(this.ctx.destination);
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.35 * this.sfx;
    this.master.connect(this.out);
    if (this.onUnlock) this.onUnlock();
  };

  Sound.prototype.toggle = function () { return this.setMuted(!this.muted); };

  Sound.prototype.tone = function (freq, dur, type, vol, slide) {
    if (!this.ctx || this.muted) return;
    var t = this.ctx.currentTime;
    var o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t + dur);
    g.gain.setValueAtTime(vol || 0.2, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  };

  Sound.prototype.noise = function (dur, vol, cutoff) {
    if (!this.ctx || this.muted) return;
    var t = this.ctx.currentTime;
    var len = Math.floor(this.ctx.sampleRate * dur);
    var buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var src = this.ctx.createBufferSource();
    src.buffer = buf;
    var f = this.ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = cutoff || 900;
    var g = this.ctx.createGain();
    g.gain.value = vol || 0.4;
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t);
  };

  /** Limit how often one kind of sound plays so big fights do not get too loud. */
  Sound.prototype.gate = function (key, gap) {
    var now = this.ctx ? this.ctx.currentTime : 0;
    if (this.last[key] && now - this.last[key] < gap) return false;
    this.last[key] = now;
    return true;
  };

  /** Play sounds for game events near the camera target. */
  Sound.prototype.handleEvents = function (world, events) {
    if (!this.ctx || this.muted) return;
    var me = world.playerUnit();
    for (var i = 0; i < events.length; i++) {
      var e = events[i];
      var near = !me || e.x == null || CC.dist(me.x, me.z, e.x, e.z) < 26;
      switch (e.type) {
        case 'shot':
          if (!near) break;
          if (e.weapon === 'cannon' || e.weapon === 'rocket') { if (this.gate('boom1', 0.08)) this.noise(0.25, 0.3, 500); }
          else if (e.weapon === 'sniper') { if (this.gate('rifle', 0.1)) { this.noise(0.12, 0.35, 2400); this.tone(1400, 0.1, 'sawtooth', 0.08, 0.3); } }
          else if (e.weapon === 'scatter') { if (this.gate('scatter', 0.1)) this.noise(0.18, 0.4, 1500); }
          else if (e.weapon === 'flask') { if (this.gate('flask', 0.1)) this.tone(420, 0.14, 'sine', 0.14, 1.6); }
          else if (e.weapon === 'grenade') { if (this.gate('nade', 0.08)) this.tone(300, 0.12, 'triangle', 0.15, 0.5); }
          else if (this.gate('pew', 0.05)) this.tone(e.team === 0 ? 880 : 640, 0.07, 'square', 0.06, 0.45);
          break;
        case 'explosion': if (near && this.gate('boom', 0.06)) this.noise(0.5, 0.5, 700); break;
        case 'acid': if (near && this.gate('acid', 0.12)) { this.noise(0.3, 0.16, 1400); this.tone(760, 0.22, 'sine', 0.12, 0.45); } break;
        case 'death': if (near && this.gate('death', 0.1)) this.tone(220, 0.3, 'sawtooth', 0.12, 0.3); break;
        case 'pickup': if (e.unit === world.playerUnitId) this.tone(520, 0.08, 'triangle', 0.2, 1.5); break;
        case 'stack': if (e.by === 0) this.tone(660, 0.1, 'triangle', 0.2, 1.3); break;
        case 'baseBackup': if (e.team === 0) { this.tone(392, 0.15, 'square', 0.18); var sb = this; setTimeout(function () { sb.tone(587, 0.2, 'square', 0.18); }, 140); } break;
        case 'promoted': if (e.team === 0) { this.tone(659, 0.1, 'triangle', 0.22); var sp = this; setTimeout(function () { sp.tone(988, 0.22, 'triangle', 0.22); }, 90); } break;
        case 'bossTell': if (e.kind !== 'rain') this.tone(140, 0.35, 'sawtooth', 0.2); break;
        case 'bossBlast': if (e.kind === 'leap' || e.kind === 'smash') this.tone(60, 0.4, 'square', 0.3); break;
        case 'built': if (e.team === 0) { this.tone(523, 0.12, 'triangle', 0.25); var s = this; setTimeout(function () { s.tone(784, 0.18, 'triangle', 0.25); }, 110); } break;
        case 'hqDestroyed': this.noise(1.2, 0.7, 400); break;
        case 'bolt': if (this.gate('bolt', 0.2)) this.noise(0.9, 0.55, 1800); break;
        case 'quakeTick': if (this.gate('quake', 0.5)) this.noise(0.8, 0.35, 120); break;
        case 'disasterWarn': this.tone(330, 0.25, 'square', 0.12); break;
        case 'armory': if (e.team === 0) this.tone(440, 0.25, 'triangle', 0.22, 2); break;
        case 'melee':
          if (!near) break;
          if (e.kind === 'slam') { if (this.gate('slam', 0.08)) { this.noise(0.35, 0.45, 300); this.tone(90, 0.25, 'sine', 0.3, 0.5); } }
          else if (e.kind === 'sweep') { if (this.gate('swoosh', 0.06)) this.noise(0.12, 0.25, 3000); }
          else if (this.gate('stab', 0.06)) this.tone(e.hits ? 1200 : 900, 0.06, 'square', 0.08, 0.6);
          break;
        case 'repaired': if (e.team === 0) this.tone(392, 0.35, 'sine', 0.25, 1.5); break;
      }
    }
  };

  CC.Sound = Sound;
})(typeof globalThis !== 'undefined' ? globalThis : this);
