// a06 — guinea pig voices synthesised with WebAudio (nothing is loaded). Starts after the first touch.
(function () {
  'use strict';
  var A = window.A06;
  var Au = (A.Audio = {});
  var ctx = null, master = null, noiseBuf = null, purrNodes = null, purrLevel = 0;

  function ensure() {
    if (ctx) { if (ctx.state !== 'running') wake(); return ctx.state === 'running' ? ctx : null; }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { ctx = new AC(); } catch (e) { return null; }
    master = ctx.createGain(); master.gain.value = 0.55;
    var comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.2;
    master.connect(comp); comp.connect(ctx.destination);
    var n = ctx.sampleRate * 1.5; noiseBuf = ctx.createBuffer(1, n, ctx.sampleRate);
    var d = noiseBuf.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    wake();
    return ctx.state === 'running' ? ctx : null;   // nothing is queued while it is still asleep
  }
  function wake() { try { var r = ctx.resume && ctx.resume(); if (r && r.catch) r.catch(function () { }); } catch (e) { } }
  // Safari only lets sound start from the end of a touch, so this is called on both press and release
  Au.unlock = function () { Au.on = true; ensure(); };
  function out(pan) {
    var g = ctx.createGain();
    if (ctx.createStereoPanner) { var p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, (pan || 0) * 0.7)); g.connect(p); p.connect(master); }
    else g.connect(master);
    return g;
  }
  function noise(t, dur, type, freq, q, gain, pan, attack) {
    var s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    var f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    var g = out(pan);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + (attack || 0.004)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g);
    s.start(t, Math.random()); s.stop(t + dur + 0.02);
    return f;
  }

  // "wheek!": a whistle that sweeps upward, with a reedy second partial
  Au.wheek = function (voice, n, strength, pan) {
    if (!Au.on || !ensure()) return;
    var t0 = ctx.currentTime + 0.01, per = 0.34;
    for (var i = 0; i < n; i++) {
      var t = t0 + i * per, f0 = (760 + Math.random() * 90) * voice, f1 = (2350 + Math.random() * 350) * voice, dur = 0.24 + Math.random() * 0.04;
      var g = out(pan), peak = 0.11 * strength;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak * 0.5, t + 0.03); g.gain.linearRampToValueAtTime(peak, t + dur * 0.75); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.05);
      var bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 2.2;
      bp.frequency.setValueAtTime(f0 * 1.6, t); bp.frequency.exponentialRampToValueAtTime(f1 * 1.15, t + dur);
      bp.connect(g);
      var o = ctx.createOscillator(); o.type = 'triangle';
      o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1 * 0.62, t + dur * 0.45); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
      var o2 = ctx.createOscillator(); o2.type = 'sawtooth'; var g2 = ctx.createGain(); g2.gain.value = 0.22;
      o2.frequency.setValueAtTime(f0, t); o2.frequency.exponentialRampToValueAtTime(f1 * 0.62, t + dur * 0.45); o2.frequency.exponentialRampToValueAtTime(f1, t + dur);
      var vib = ctx.createOscillator(); vib.frequency.value = 32; var vg = ctx.createGain(); vg.gain.value = 26 * voice;
      vib.connect(vg); vg.connect(o.frequency); vg.connect(o2.frequency);
      o.connect(bp); o2.connect(g2); g2.connect(bp);
      o.start(t); o2.start(t); vib.start(t); o.stop(t + dur + 0.08); o2.stop(t + dur + 0.08); vib.stop(t + dur + 0.08);
    }
  };
  // "putt-putt": soft bubbling contact call
  Au.putt = function (voice, n, pan) {
    if (!Au.on || !ensure()) return;
    var t0 = ctx.currentTime + 0.01;
    for (var i = 0; i < n; i++) {
      var t = t0 + i * 0.13 + Math.random() * 0.015, f = (420 + Math.random() * 120) * voice;
      var o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 1.5, t + 0.03); o.frequency.exponentialRampToValueAtTime(f * 0.8, t + 0.07);
      var g = out(pan);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.085, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.085);
      o.connect(g); o.start(t); o.stop(t + 0.1);
    }
  };
  // tiny teeth: crisp for carrot, papery for leaf
  Au.crunch = function (type, pan) {
    if (!Au.on || !ensure()) return;
    var t = ctx.currentTime + 0.005;
    if (type === 'carrot') { noise(t, 0.05, 'bandpass', 2600 + Math.random() * 900, 1.4, 0.2, pan); noise(t + 0.012, 0.035, 'bandpass', 1200, 1.2, 0.09, pan); }
    else { noise(t, 0.07, 'bandpass', 3800 + Math.random() * 1500, 0.9, 0.11, pan, 0.01); }
  };
  Au.munch = function (type, pan) {
    if (!Au.on || !ensure()) return;
    var t = ctx.currentTime + 0.005;
    noise(t, 0.03, 'bandpass', (type === 'carrot' ? 2100 : 3100) + Math.random() * 900, 1.6, type === 'carrot' ? 0.085 : 0.05, pan);
  };
  Au.rustle = function (dur) {
    if (!Au.on || !ensure()) return;
    var t = ctx.currentTime + 0.01;
    for (var i = 0; i < 7; i++) noise(t + i * dur / 7 + Math.random() * 0.05, 0.16 + Math.random() * 0.12, 'bandpass', 2600 + Math.random() * 2600, 0.7, 0.07, (Math.random() - 0.5), 0.04);
  };
  // hay: dry papery rustling (a pile being poured, somebody pushing through it)
  Au.hay = function (dur, pan, gain) {
    if (!Au.on || !ensure()) return;
    var t = ctx.currentTime + 0.01, n = Math.max(3, Math.round(dur * 9));
    for (var i = 0; i < n; i++) noise(t + i * dur / n + Math.random() * 0.04, 0.09 + Math.random() * 0.1, 'bandpass', 2200 + Math.random() * 3400, 0.8, 0.06 * (gain || 1), (pan || 0) + (Math.random() - 0.5) * 0.3, 0.02);
  };
  Au.hayTick = function (pan) {
    if (!Au.on || !ensure()) return;
    noise(ctx.currentTime + 0.005, 0.07 + Math.random() * 0.06, 'bandpass', 2600 + Math.random() * 3000, 0.9, 0.045, pan, 0.012);
  };
  // a face pops out of the hay
  Au.pop = function (pan) {
    if (!Au.on || !ensure()) return;
    var t = ctx.currentTime + 0.005, o = ctx.createOscillator(), g = out(pan);
    o.type = 'sine'; o.frequency.setValueAtTime(380, t); o.frequency.exponentialRampToValueAtTime(1050, t + 0.07);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.13, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
    o.connect(g); o.start(t); o.stop(t + 0.13);
  };
  // rumble strut: a low motor-boat purr that swells and fades
  Au.rumble = function (voice, dur, pan) {
    if (!Au.on || !ensure()) return;
    var t = ctx.currentTime + 0.01, f = 82 * (0.72 + 0.28 * voice);
    var o = ctx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * 1.14, t + dur * 0.5); o.frequency.linearRampToValueAtTime(f * 0.96, t + dur);
    var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 430; lp.Q.value = 1.4;
    var am = ctx.createGain(); am.gain.value = 0.55;
    var lfo = ctx.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 13.5; var lg = ctx.createGain(); lg.gain.value = 0.45;
    lfo.connect(lg); lg.connect(am.gain);
    var g = out(pan);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.3, t + 0.16); g.gain.linearRampToValueAtTime(0.24, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(lp); lp.connect(am); am.connect(g);
    o.start(t); lfo.start(t); o.stop(t + dur + 0.05); lfo.stop(t + dur + 0.05);
  };
  Au.thump = function (pan, gain) {
    if (!Au.on || !ensure()) return;
    var t = ctx.currentTime + 0.005, o = ctx.createOscillator(), g = out(pan);
    o.type = 'sine'; o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(58, t + 0.09);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.22 * (gain || 1), t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    o.connect(g); o.start(t); o.stop(t + 0.15);
    noise(t, 0.05, 'lowpass', 700, 0.5, 0.05 * (gain || 1), pan);
  };
  Au.hop = function (voice, pan) {
    if (!Au.on || !ensure()) return;
    var t = ctx.currentTime + 0.005, o = ctx.createOscillator(), g = out(pan), f = 980 * voice;
    o.type = 'sine'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 1.9, t + 0.07);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.06, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    o.connect(g); o.start(t); o.stop(t + 0.12);
  };
  Au.kiss = function (pan) {
    if (!Au.on || !ensure()) return;
    var t = ctx.currentTime + 0.005, o = ctx.createOscillator(), g = out(pan);
    o.type = 'sine'; o.frequency.setValueAtTime(1500, t); o.frequency.exponentialRampToValueAtTime(3200, t + 0.06);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.07, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
    o.connect(g); o.start(t); o.stop(t + 0.1);
  };
  // purr: low pulsing rumble while being stroked
  Au.purr = function (level, voice) {
    if (!Au.on || !ensure()) return;
    if (!purrNodes) {
      var o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 62;
      var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 340; lp.Q.value = 1.2;
      var am = ctx.createGain(); am.gain.value = 0.5;
      var lfo = ctx.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 17; var lg = ctx.createGain(); lg.gain.value = 0.5;
      lfo.connect(lg); lg.connect(am.gain);
      var g = ctx.createGain(); g.gain.value = 0;
      o.connect(lp); lp.connect(am); am.connect(g); g.connect(master);
      o.start(); lfo.start();
      purrNodes = { o: o, g: g, lfo: lfo };
    }
    purrLevel = level;
    purrNodes.o.frequency.setTargetAtTime(58 * (0.8 + 0.3 * (voice || 1)), ctx.currentTime, 0.1);
    purrNodes.g.gain.setTargetAtTime(level * 0.2, ctx.currentTime, 0.12);
  };
})();
