/* Crate Clash - background music, made in the browser with Web Audio (no music files, no borrowed tunes).
 * Three moods that fade into each other: calm on the menus, a steady beat in battle, a harder, faster one
 * while the Boss Raid boss is up. Its volume is a slider in Settings; U turns it off and on; M silences everything.
 * The notes are picked fresh every bar from the chord, so it never loops the same phrase for long. */
(function (root) {
  'use strict';
  var CC = root.CC || (root.CC = {});

  // the base gain keeps music well under the sound effects; the Settings slider scales it from 0 to 1
  var BASE_GAIN = 0.16;
  var OLD_LEVELS = { off: 0, low: 0.5, normal: 1 }; // how v4.9 saved it

  // chord roots as semitones above A (A minor: Am, F, C, G and Am, Dm, E, Am), as chord tone sets
  var PROGRESSIONS = [
    [[0, 3, 7], [-4, 0, 3], [3, 7, 10], [-2, 2, 5]],
    [[0, 3, 7], [5, 8, 12], [7, 11, 14], [0, 3, 7]],
    [[0, 3, 7], [-2, 2, 5], [-4, 0, 3], [-5, -1, 2]]
  ];
  var MOODS = {
    menu: { bpm: 76, bass: false, drums: 0, arp: 0.35, pad: 1, oct: 0 },
    battle: { bpm: 112, bass: true, drums: 1, arp: 0.7, pad: 0.6, oct: 0 },
    boss: { bpm: 132, bass: true, drums: 2, arp: 0.9, pad: 0.5, oct: -1 }
  };

  function freq(semi) { return 220 * Math.pow(2, semi / 12); }

  function Music(sound) {
    this.sound = sound;
    this.mood = 'menu';
    this.vol = 0.8;
    try {
      var saved = localStorage.getItem('crateclash.music');
      if (saved != null) {
        var v = OLD_LEVELS[saved] != null ? OLD_LEVELS[saved] : parseFloat(saved);
        if (!isNaN(v)) this.vol = Math.max(0, Math.min(1, v));
      }
    } catch (e) { /* file:// may block storage */ }
    this.lastOn = this.vol > 0 ? this.vol : 0.8;
    this.gain = null;
    this.next = 0;      // audio time of the next step
    this.step = 0;      // 16th-note step within the bar
    this.bar = 0;
    this.prog = PROGRESSIONS[0];
    this.seed = 1;
  }

  /** A small repeatable random number, so the music needs no global state. */
  Music.prototype.rand = function () {
    this.seed = (this.seed * 16807) % 2147483647;
    return (this.seed - 1) / 2147483646;
  };

  Music.prototype.ensure = function () {
    var ctx = this.sound && this.sound.ctx;
    if (!ctx) return null;
    if (!this.gain) {
      this.gain = ctx.createGain();
      this.gain.gain.value = 0;
      this.gain.connect(this.sound.out || this.sound.master);
      this.next = ctx.currentTime + 0.1;
    }
    return ctx;
  };

  Music.prototype.volume = function () {
    if (this.sound.muted) return 0;
    return BASE_GAIN * this.vol;
  };

  /** Music volume from 0 (off) to 1; remembered between visits. */
  Music.prototype.setVolume = function (v) {
    this.vol = Math.max(0, Math.min(1, +v || 0));
    if (this.vol > 0) this.lastOn = this.vol;
    try { localStorage.setItem('crateclash.music', String(this.vol)); } catch (e) { /* ignore */ }
  };

  /** U key: music off, or back to the volume it had. Returns true when the music is now on. */
  Music.prototype.toggle = function () {
    this.setVolume(this.vol > 0 ? 0 : this.lastOn);
    return this.vol > 0;
  };

  Music.prototype.setMood = function (mood) { if (MOODS[mood]) this.mood = mood; };

  /** Called every frame: fades to the right volume and schedules the next few notes ahead of time. */
  Music.prototype.update = function () {
    var ctx = this.ensure();
    if (!ctx) return;
    var vol = this.volume();
    this.gain.gain.setTargetAtTime(vol, ctx.currentTime, 0.4);
    if (vol <= 0) { this.next = Math.max(this.next, ctx.currentTime + 0.05); return; }
    if (this.next < ctx.currentTime) this.next = ctx.currentTime + 0.05; // after a pause or a hidden tab
    while (this.next < ctx.currentTime + 0.25) {
      this.playStep(ctx, this.next);
      var m = MOODS[this.mood];
      this.next += 60 / m.bpm / 4;
      this.step = (this.step + 1) % 16;
      if (this.step === 0) {
        this.bar++;
        // every four bars a new progression, picked at random
        if (this.bar % 4 === 0) this.prog = PROGRESSIONS[Math.floor(this.rand() * PROGRESSIONS.length)];
      }
    }
  };

  Music.prototype.note = function (ctx, t, f, dur, type, vol, cutoff) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(0.05, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    var out = g;
    if (cutoff) {
      var f2 = ctx.createBiquadFilter();
      f2.type = 'lowpass'; f2.frequency.value = cutoff;
      g.connect(f2); out = f2;
    }
    o.connect(g); out.connect(this.gain);
    o.start(t); o.stop(t + dur + 0.05);
  };

  Music.prototype.hit = function (ctx, t, dur, vol, cutoff, type) {
    var len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    var src = ctx.createBufferSource();
    src.buffer = buf;
    var f = ctx.createBiquadFilter();
    f.type = type || 'highpass'; f.frequency.value = cutoff;
    var g = ctx.createGain();
    g.gain.value = vol;
    src.connect(f); f.connect(g); g.connect(this.gain);
    src.start(t);
  };

  Music.prototype.playStep = function (ctx, t) {
    var m = MOODS[this.mood], s = this.step;
    var chord = this.prog[this.bar % 4];
    var stepLen = 60 / m.bpm / 4;
    // a soft pad holds the chord for the whole bar
    if (s === 0 && m.pad) {
      for (var i = 0; i < chord.length; i++) this.note(ctx, t, freq(chord[i] + m.oct * 12), stepLen * 16, 'triangle', 0.09 * m.pad, 1200);
    }
    // bass on the beat, with a push before the next bar
    if (m.bass && (s % 4 === 0 || (s === 14 && this.rand() < 0.5))) {
      this.note(ctx, t, freq(chord[0] - 24 + m.oct * 12), stepLen * 3, 'sawtooth', 0.12, 420);
    }
    // a light melody: notes from the chord, a step up or down at random, on some of the eighths
    if (s % 2 === 0 && this.rand() < m.arp) {
      var pick = chord[Math.floor(this.rand() * chord.length)] + 12 + (this.rand() < 0.25 ? 12 : 0);
      this.note(ctx, t, freq(pick + m.oct * 12), stepLen * 1.8, 'square', 0.035, 2200);
    }
    // drums: kick and snare in battle, doubled up for the boss; hats in between
    if (m.drums) {
      if (s % 8 === 0 || (m.drums > 1 && s % 8 === 6)) {
        this.note(ctx, t, 110, 0.18, 'sine', 0.35, 0);
        this.hit(ctx, t, 0.05, 0.15, 150, 'lowpass');
      }
      if (s % 8 === 4) this.hit(ctx, t, 0.14, 0.12, 1800);
      if (s % 2 === 1 || m.drums > 1) this.hit(ctx, t, 0.03, m.drums > 1 ? 0.05 : 0.035, 7000);
    }
  };

  CC.Music = Music;
})(typeof globalThis !== 'undefined' ? globalThis : this);
