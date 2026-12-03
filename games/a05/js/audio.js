// a05 — soft garden sounds, all synthesised with WebAudio (starts after the first touch).
(function () {
  'use strict';
  var ctx = null, master = null, noiseBuf = null, started = false, lastAt = {};

  function ensure() {
    if (ctx) return ctx;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { ctx = new AC(); } catch (e) { return null; }
    master = ctx.createGain();
    master.gain.value = 0.55;
    var lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 9000;
    master.connect(lp); lp.connect(ctx.destination);
    var n = ctx.sampleRate * 2;
    noiseBuf = ctx.createBuffer(1, n, ctx.sampleRate);
    var d = noiseBuf.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    return ctx;
  }
  function ok(name, minGap) {
    if (!ctx || ctx.state !== 'running') return false;
    var t = ctx.currentTime;
    if (minGap && lastAt[name] && t - lastAt[name] < minGap) return false;
    lastAt[name] = t;
    return true;
  }
  function noise(o) {
    var t = ctx.currentTime + (o.at || 0);
    var src = ctx.createBufferSource();
    src.buffer = noiseBuf; src.loop = true;
    var f = ctx.createBiquadFilter();
    f.type = o.type || 'bandpass';
    f.frequency.setValueAtTime(o.f, t);
    if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, t + o.dur);
    f.Q.value = o.q || 1.2;
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(o.g, t + (o.a || 0.004));
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    src.connect(f); f.connect(g); g.connect(o.dest || master);
    src.start(t, Math.random() * 1.5); src.stop(t + o.dur + 0.03);
  }
  function tone(o) {
    var t = ctx.currentTime + (o.at || 0);
    var osc = ctx.createOscillator();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f, t);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, t + (o.sweep || o.dur));
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(o.g, t + (o.a || 0.006));
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    osc.connect(g); g.connect(master);
    osc.start(t); osc.stop(t + o.dur + 0.03);
  }
  // wooden-bar note: soft and round
  function bar(f, at, g) {
    tone({ f: f, dur: 0.5, g: g || 0.07, at: at, a: 0.004 });
    tone({ f: f * 4.0, dur: 0.09, g: (g || 0.07) * 0.25, at: at, a: 0.002 });
  }

  // ---- ambience: light wind in the hedge, small birds now and then ----
  function ambience() {
    var src = ctx.createBufferSource();
    src.buffer = noiseBuf; src.loop = true;
    var f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 620;
    var g = ctx.createGain(); g.gain.value = 0.02;
    var lfo = ctx.createOscillator(); lfo.frequency.value = 0.11;
    var lg = ctx.createGain(); lg.gain.value = 0.011;
    lfo.connect(lg); lg.connect(g.gain);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(); lfo.start();
    // leaves
    var s2 = ctx.createBufferSource(); s2.buffer = noiseBuf; s2.loop = true;
    var f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 4200; f2.Q.value = 0.6;
    var g2 = ctx.createGain(); g2.gain.value = 0.0045;
    var l2 = ctx.createOscillator(); l2.frequency.value = 0.07;
    var lg2 = ctx.createGain(); lg2.gain.value = 0.003;
    l2.connect(lg2); lg2.connect(g2.gain);
    s2.connect(f2); f2.connect(g2); g2.connect(master);
    s2.start(1.3); l2.start();
    function bird() {
      if (ctx.state === 'running') {
        var kind = Math.random(), base = 2600 + Math.random() * 1900, n = 2 + Math.floor(Math.random() * 4), i;
        var vol = 0.012 + Math.random() * 0.014;
        for (i = 0; i < n; i++) {
          if (kind < 0.5) tone({ f: base * (1 + 0.04 * i), f2: base * 1.35, dur: 0.07, sweep: 0.05, g: vol, at: i * 0.115 });
          else tone({ f: base * 1.3, f2: base * 0.9, dur: 0.09, sweep: 0.07, g: vol, at: i * 0.16 });
        }
      }
      setTimeout(bird, 2600 + Math.random() * 7000);
    }
    setTimeout(bird, 1500);
  }

  var S = {
    unlock: function () {
      var c = ensure();
      if (!c) return;
      if (c.state === 'suspended') c.resume();
      if (!started) { started = true; ambience(); }
    },
    visible: function (on) { if (!ctx) return; if (on) ctx.resume(); else ctx.suspend(); },
    thump: function (v) {
      if (!ok('thump', 0.05)) return;
      tone({ f: 120, f2: 52, dur: 0.11, g: 0.16 * v });
      noise({ f: 2800, dur: 0.09, g: 0.018 * v, q: 0.7, a: 0.01 });
    },
    chew: function (v) {
      if (!ok('chew', 0.09)) return;
      noise({ f: 1700 + Math.random() * 1500, dur: 0.035, g: 0.05 * v, q: 2.2 });
    },
    crunch: function (v) {
      if (!ok('crunch', 0.1)) return;
      noise({ f: 2400, dur: 0.05, g: 0.15 * v, q: 1.4 });
      noise({ f: 3400, dur: 0.04, g: 0.10 * v, q: 1.8, at: 0.03 });
      noise({ f: 1600, dur: 0.06, g: 0.09 * v, q: 1.2, at: 0.065 });
      tone({ f: 420, f2: 180, dur: 0.05, g: 0.05 * v });
    },
    sniff: function () {
      if (!ok('sniff', 0.13)) return;
      noise({ f: 5200, dur: 0.07, g: 0.014, q: 0.8, a: 0.02 });
    },
    happy: function () {
      if (!ok('happy', 0.3)) return;
      bar(880, 0, 0.06); bar(1174.7, 0.11, 0.06); bar(1318.5, 0.22, 0.05);
    },
    whee: function () {
      if (!ok('whee', 0.2)) return;
      tone({ f: 560, f2: 1150, dur: 0.22, sweep: 0.17, g: 0.05 });
    },
    alert: function () {
      if (!ok('alert', 0.5)) return;
      bar(1318.5, 0, 0.05); bar(1568, 0.09, 0.05);
    },
    dig: function () {
      if (!ok('dig', 0.05)) return;
      noise({ f: 800 + Math.random() * 900, dur: 0.055, g: 0.07, q: 1.1 });
    },
    whoosh: function () {
      if (!ok('whoosh', 0.3)) return;
      noise({ f: 380, f2: 1700, dur: 0.34, g: 0.06, q: 0.9, a: 0.08 });
    },
    soil: function (v) {
      if (!ok('soil', 0.035)) return;
      noise({ type: 'lowpass', f: 420, dur: 0.05, g: 0.06 * v, q: 0.5 });
    },
    pop: function () {
      if (!ok('pop', 0.2)) return;
      tone({ f: 280, f2: 720, dur: 0.09, sweep: 0.06, g: 0.13 });
      noise({ type: 'lowpass', f: 500, dur: 0.08, g: 0.07 });
    },
    pop2: function () {
      if (!ok('pop2', 0.2)) return;
      tone({ f: 400, f2: 980, dur: 0.09, sweep: 0.06, g: 0.12 });
      bar(1568, 0.05, 0.05);
    },
    shake: function () {
      if (!ok('shake', 0.5)) return;
      for (var i = 0; i < 8; i++) noise({ f: 1300 + (i % 2) * 500, dur: 0.05, g: 0.045, q: 0.9, at: i * 0.1, a: 0.012 });
    },
    fanfare: function () {
      if (!ok('fanfare', 1)) return;
      var n = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      for (var i = 0; i < n.length; i++) bar(n[i], 0.15 + i * 0.12, 0.065);
    },
    pluck: function () {
      if (!ok('pluck', 0.1)) return;
      tone({ f: 540, f2: 500, dur: 0.12, g: 0.07, type: 'triangle' });
      noise({ f: 4200, dur: 0.08, g: 0.02, q: 0.7, a: 0.01 });
    },
    rustle: function (v) {
      if (!ok('rustle', 0.07)) return;
      noise({ f: 3200 + Math.random() * 2400, dur: 0.13, g: 0.028 * v, q: 0.6, a: 0.025 });
    },
    stroke: function (v) {
      if (!ok('stroke', 0.07)) return;
      noise({ type: 'lowpass', f: 1300, dur: 0.14, g: 0.022 * v, q: 0.4, a: 0.04 });
    },
    purr: function () {
      if (!ok('purr', 0.085)) return;
      noise({ f: 2300, dur: 0.014, g: 0.03, q: 2.5, a: 0.002 });
      tone({ f: 170, dur: 0.03, g: 0.018 });
    },
    boop: function () {
      if (!ok('boop', 0.12)) return;
      tone({ f: 520, f2: 700, dur: 0.1, sweep: 0.07, g: 0.09 });
    },
    // ---- binky / flop ----
    boing: function (i) {
      // push-off: a springy rising chirp, a little higher with every leap of the show
      if (!ok('boing', 0.12)) return;
      var f = 300 * Math.pow(1.16, Math.min(i, 5));
      tone({ f: f, f2: f * 2.3, dur: 0.30, sweep: 0.24, g: 0.075, type: 'triangle' });
      tone({ f: f * 2, f2: f * 3.4, dur: 0.18, sweep: 0.15, g: 0.02, at: 0.03 });
      noise({ f: 1500, f2: 5200, dur: 0.20, g: 0.02, q: 0.8, a: 0.04 });
    },
    twirl: function (kind) {
      // air rushing through the coat as the body wrings round
      if (!ok('twirl', 0.15)) return;
      var n = kind === 2 ? 3 : (kind === 1 ? 2 : 1);
      for (var k = 0; k < n; k++) noise({ f: 900 + k * 300, f2: 3600 + k * 500, dur: 0.16, g: 0.03, q: 1.1, a: 0.05, at: k * 0.17 });
    },
    hopNote: function (i, last) {
      // each landing rings one step up a wooden scale
      if (!ok('hopNote', 0.1)) return;
      var sc = [659.25, 783.99, 880, 1046.5, 1174.7];
      bar(sc[Math.min(i, sc.length - 1)], 0.02, 0.06);
      if (last) bar(sc[Math.min(i, sc.length - 1)] * 1.5, 0.02, 0.035);
    },
    yay: function () {
      if (!ok('yay', 0.5)) return;
      bar(1046.5, 0.10, 0.055); bar(1318.5, 0.19, 0.055); bar(1568, 0.28, 0.06);
    },
    flop: function () {
      // the whole rabbit landing on its side in the grass
      if (!ok('flop', 0.4)) return;
      tone({ f: 105, f2: 46, dur: 0.17, g: 0.2 });
      noise({ type: 'lowpass', f: 380, dur: 0.14, g: 0.09, q: 0.5 });
      noise({ f: 3600, dur: 0.22, g: 0.03, q: 0.6, a: 0.03, at: 0.03 });
      tone({ f: 620, f2: 420, dur: 0.16, sweep: 0.14, g: 0.035, at: 0.16 });
    },
    rip: function () {
      // a tuft of grass torn off at the root
      if (!ok('rip', 0.15)) return;
      noise({ f: 3000, f2: 1100, dur: 0.10, g: 0.07, q: 1.3, a: 0.004 });
      noise({ f: 5200, dur: 0.12, g: 0.022, q: 0.6, a: 0.02, at: 0.03 });
    },
    sigh: function () {
      if (!ok('sigh', 1.2)) return;
      noise({ f: 1100, f2: 520, dur: 0.62, g: 0.014, q: 0.7, a: 0.2 });
    },
    tap: function () {
      if (!ok('tap', 0.1)) return;
      noise({ f: 2600, dur: 0.07, g: 0.03, q: 0.8, a: 0.008 });
      tone({ f: 190, f2: 120, dur: 0.06, g: 0.05 });
    }
  };
  window.A05.Audio = S;
})();
