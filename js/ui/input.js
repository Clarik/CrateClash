/* Crate Clash - keyboard and mouse. Holds the current state and calls back on key presses. */
(function (root) {
  'use strict';
  var CC = root.CC || (root.CC = {});

  /**
   * True when a key press belongs to a form control, so game keys leave it alone: any key in a text box
   * (team names), but only the keys that work the control itself on a slider or tick box (Settings).
   */
  CC.typing = function (e) {
    var t = e && e.target;
    if (t && t.tagName === 'INPUT' && /^(range|checkbox)$/.test(t.type || '')) return /^( |Tab|Home|End|Page|Arrow)/.test(e.key || '');
    return !!(t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable));
  };

  /** True for a key press the game should not act on: typing, or a browser shortcut such as Ctrl+R (AltGr just types a character). */
  CC.ignoreKey = function (e) {
    if (CC.typing(e)) return true;
    return !!(e.ctrlKey || e.metaKey || e.altKey) && !(e.getModifierState && e.getModifierState('AltGraph'));
  };

  /** While you hold the fire button the panels let the mouse through, so aiming across them neither stops your gun nor clicks them. */
  function aiming(on) { document.body.classList.toggle('aiming', on); }

  function Input(canvas, actions) {
    this.canvas = canvas;
    this.actions = actions;      // { name: function } called on key presses
    this.keys = {};
    this.mouse = { nx: 0, ny: 0, inside: false };
    this.fire = false;
    var self = this;

    window.addEventListener('keydown', function (e) {
      if (CC.ignoreKey(e)) return;
      var k = e.key.toLowerCase();
      if (e.key === 'Tab') e.preventDefault();
      if (k === ' ' || k.indexOf('arrow') === 0) e.preventDefault();
      if (e.repeat) { self.keys[k] = true; return; }
      self.keys[k] = true;
      // number keys: plain = add to your build list (or speed when watching), Shift = squad orders
      var dm = /^Digit([0-9])$/.exec(e.code || '');
      var digit = dm ? +dm[1] : (/^[0-9]$/.test(e.key) ? +e.key : 0);
      if (digit) { if (self.actions.digit) self.actions.digit(digit, !!e.shiftKey); return; }
      if (e.code === 'Backquote' || e.key === '`' || e.key === '~') { if (self.actions.unqueue) self.actions.unqueue(); return; }
      var map = {
        e: 'carry', b: 'build', tab: 'cycle', q: 'cycle',
        f: 'action', ' ': 'hold', h: 'hints', k: 'keyBar', p: 'pause', escape: 'pause', r: 'restart', t: 'toSetup', enter: 'start', y: 'yes', n: 'no'
      };
      var act = map[k];
      if (act && self.actions[act]) self.actions[act]();
    });
    window.addEventListener('keyup', function (e) { self.keys[e.key.toLowerCase()] = false; });
    window.addEventListener('blur', function () { self.keys = {}; self.fire = false; aiming(false); });

    canvas.addEventListener('mousemove', function (e) { self.setMouse(e); });
    canvas.addEventListener('mouseenter', function () { self.mouse.inside = true; });
    canvas.addEventListener('mouseleave', function () { self.mouse.inside = false; self.fire = false; aiming(false); });
    canvas.addEventListener('mousedown', function (e) {
      self.setMouse(e);
      if (e.button === 0) { self.fire = true; aiming(true); }
      if (e.button === 2 && self.actions.carry) self.actions.carry();
    });
    window.addEventListener('mouseup', function (e) { if (e.button === 0) { self.fire = false; aiming(false); } });
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      if (self.actions.zoom) self.actions.zoom(e.deltaY > 0 ? 1 : -1);
    }, { passive: false });
  }

  Input.prototype.setMouse = function (e) {
    var r = this.canvas.getBoundingClientRect();
    this.mouse.nx = ((e.clientX - r.left) / r.width) * 2 - 1;
    this.mouse.ny = -((e.clientY - r.top) / r.height) * 2 + 1;
    this.mouse.inside = true;
  };

  /** Movement on the ground: screen up is -z. */
  Input.prototype.move = function () {
    var k = this.keys;
    var x = (k.d || k.arrowright ? 1 : 0) - (k.a || k.arrowleft ? 1 : 0);
    var z = (k.s || k.arrowdown ? 1 : 0) - (k.w || k.arrowup ? 1 : 0);
    return { x: x, z: z };
  };

  Input.prototype.firing = function () { return this.fire || !!this.keys[' ']; };

  CC.Input = Input;
})(typeof globalThis !== 'undefined' ? globalThis : this);
