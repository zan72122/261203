// a07 — sound: everything synthesised with WebAudio (no samples). Starts on the first touch.
(function () {
  'use strict';
  var A = (window.A07 = window.A07 || {});
  var Au = (A.Audio = {});
  var ctx = null, master = null, noiseBuf = null, ready = false;

  function mk() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try { ctx = new AC(); } catch (e) { return false; }
    master = ctx.createGain(); master.gain.value = 0.0;
    var comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 4; comp.attack.value = 0.005; comp.release.value = 0.25;
    master.connect(comp); comp.connect(ctx.destination);
    master.gain.linearRampToValueAtTime(0.85, ctx.currentTime + 1.2);
    // 2 s of white noise shared by every noisy sound
    var n = ctx.sampleRate * 2;
    noiseBuf = ctx.createBuffer(1, n, ctx.sampleRate);
    var d = noiseBuf.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    ambience();
    return true;
  }

  Au.unlock = function () {
    if (!ctx) { if (!mk()) return; }
    if (ctx.state === 'suspended' && ctx.resume) ctx.resume();
    ready = true;
  };

  function now() { return ctx.currentTime; }
  function env(g, t, a, peak, d, hold) {
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
    if (hold) g.gain.setValueAtTime(Math.max(0.0002, peak), t + a + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + (hold || 0) + d);
  }
  // filtered noise burst
  function noise(t, dur, type, f0, f1, q, peak, attack) {
    var s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    var f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q || 1;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    var g = ctx.createGain(); env(g, t, attack || 0.004, peak, dur);
    s.connect(f); f.connect(g); g.connect(master);
    s.start(t, Math.random() * 1.5); s.stop(t + dur + (attack || 0.004) + 0.05);
    return g;
  }
  // pitched blip with a frequency glide
  function tone(t, dur, type, f0, f1, peak, attack, dest) {
    var o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    var g = ctx.createGain(); env(g, t, attack || 0.005, peak, dur);
    o.connect(g); g.connect(dest || master);
    o.start(t); o.stop(t + dur + (attack || 0.005) + 0.05);
    return o;
  }
  function ok() { return ready && ctx && ctx.state === 'running'; }

  // quiet indoor-exhibit bed: a pump hum, water trickling down the slide
  function ambience() {
    var s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    var f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1900; f.Q.value = 0.7;
    var g = ctx.createGain(); g.gain.value = 0.012;
    var lfo = ctx.createOscillator(); lfo.frequency.value = 0.31;
    var lg = ctx.createGain(); lg.gain.value = 0.005;
    lfo.connect(lg); lg.connect(g.gain);
    var lfo2 = ctx.createOscillator(); lfo2.frequency.value = 0.13;
    var lg2 = ctx.createGain(); lg2.gain.value = 500;
    lfo2.connect(lg2); lg2.connect(f.frequency);
    s.connect(f); f.connect(g); g.connect(master);
    s.start(); lfo.start(); lfo2.start();
    var s2 = ctx.createBufferSource(); s2.buffer = noiseBuf; s2.loop = true;
    var f2 = ctx.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = 160;
    var g2 = ctx.createGain(); g2.gain.value = 0.03;
    s2.connect(f2); f2.connect(g2); g2.connect(master); s2.start(0, 0.7);
    // random little drips forever
    (function drip() {
      if (ctx.state === 'running') {
        var t = now() + 0.02, f0 = 900 + Math.random() * 1500;
        tone(t, 0.06, 'sine', f0, f0 * 1.9, 0.012 + Math.random() * 0.012, 0.003);
      }
      setTimeout(drip, 500 + Math.random() * 2600);
    })();
  }

  // ----- the otter's voice: short bright squeaks, a little rough -----
  Au.squeak = function (pitch) {
    if (!ok()) return;
    var t = now() + 0.01, p = (pitch || 1) * (0.94 + Math.random() * 0.12);
    var n = Math.random() < 0.45 ? 2 : 1;
    for (var i = 0; i < n; i++) {
      var tt = t + i * 0.13, f0 = 1450 * p * (i ? 1.08 : 1);
      var o = ctx.createOscillator(); o.type = 'triangle';
      o.frequency.setValueAtTime(f0 * 0.82, tt);
      o.frequency.exponentialRampToValueAtTime(f0 * 1.22, tt + 0.045);
      o.frequency.exponentialRampToValueAtTime(f0 * 0.9, tt + 0.11);
      var vib = ctx.createOscillator(); vib.frequency.value = 62;
      var vg = ctx.createGain(); vg.gain.value = f0 * 0.05;
      vib.connect(vg); vg.connect(o.frequency);
      var f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = f0 * 1.9; f.Q.value = 1.4;
      var g = ctx.createGain(); env(g, tt, 0.012, 0.16, 0.10);
      o.connect(f); f.connect(g); g.connect(master);
      var o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.setValueAtTime(f0 * 0.82, tt); o2.frequency.exponentialRampToValueAtTime(f0 * 1.2, tt + 0.05);
      var g2 = ctx.createGain(); env(g2, tt, 0.012, 0.07, 0.10);
      o2.connect(g2); g2.connect(master);
      o.start(tt); vib.start(tt); o2.start(tt);
      o.stop(tt + 0.2); vib.stop(tt + 0.2); o2.stop(tt + 0.2);
    }
  };
  Au.sniff = function () {
    if (!ok()) return;
    var t = now();
    for (var i = 0; i < 3; i++) noise(t + i * 0.13, 0.07, 'bandpass', 2600, 3800, 2.5, 0.035, 0.02);
  };
  Au.crunch = function () {
    if (!ok()) return;
    var t = now();
    for (var i = 0; i < 4; i++) noise(t + i * 0.017 + Math.random() * 0.006, 0.035, 'bandpass', 1500 + Math.random() * 1800, 700, 3, 0.16 - i * 0.02);
    noise(t, 0.07, 'lowpass', 900, 200, 0.7, 0.10);
  };
  Au.chew = function () {
    if (!ok()) return;
    var t = now();
    noise(t, 0.03, 'bandpass', 1100 + Math.random() * 900, 600, 3, 0.045);
  };
  Au.lick = function () {
    if (!ok()) return;
    var t = now();
    for (var i = 0; i < 4; i++) noise(t + i * 0.16, 0.08, 'bandpass', 2000, 3400, 2, 0.022, 0.03);
  };
  Au.gulp = function () {
    if (!ok()) return;
    tone(now(), 0.11, 'sine', 300, 150, 0.14, 0.01);
  };
  // water
  Au.plop = function () {
    if (!ok()) return;
    var t = now(), f = 380 + Math.random() * 260;
    tone(t, 0.09, 'sine', f, f * 2.3, 0.10, 0.004);
    noise(t, 0.10, 'bandpass', 1800, 900, 1.2, 0.03);
  };
  Au.splash = function (power) {
    if (!ok()) return;
    var t = now(), p = Math.min(2.5, power || 1);
    noise(t, 0.16 + 0.10 * p, 'bandpass', 2600, 700, 0.6, 0.11 * p, 0.006);
    noise(t + 0.03, 0.45 + 0.25 * p, 'lowpass', 1500, 320, 0.5, 0.07 * p, 0.03);
    tone(t, 0.14, 'sine', 170, 80, 0.10 * p, 0.005);
    // the falling spray patters back onto the surface
    var n = Math.floor(5 + p * 7);
    for (var i = 0; i < n; i++) {
      var tt = t + 0.25 + Math.random() * (0.5 + 0.2 * p), f0 = 700 + Math.random() * 1900;
      tone(tt, 0.045, 'sine', f0, f0 * 1.8, 0.018 + Math.random() * 0.02, 0.003);
    }
  };
  Au.slosh = function () {
    if (!ok()) return;
    var t = now();
    noise(t, 0.5, 'bandpass', 700, 1500, 0.8, 0.06, 0.12);
    for (var i = 0; i < 5; i++) { var f0 = 500 + Math.random() * 900; tone(t + 0.1 + Math.random() * 0.5, 0.05, 'sine', f0, f0 * 1.7, 0.02, 0.003); }
  };
  Au.slide = function () {
    if (!ok()) return;
    var t = now();
    // wet body on plastic: a rising hiss
    noise(t, 1.5, 'bandpass', 900, 3200, 1.1, 0.085, 0.35);
    tone(t + 0.1, 1.3, 'sine', 240, 520, 0.02, 0.3);
  };
  // the big shake: a fast flutter of fur and flung water
  Au.shake = function (dur) {
    if (!ok()) return;
    var t = now(), d = dur || 1.5;
    var s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    var f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.8;
    f.frequency.setValueAtTime(900, t); f.frequency.linearRampToValueAtTime(2400, t + d * 0.4); f.frequency.linearRampToValueAtTime(1300, t + d);
    var trem = ctx.createGain(); trem.gain.value = 0.5;
    var lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 19;
    var lg = ctx.createGain(); lg.gain.value = 0.5;
    lfo.connect(lg); lg.connect(trem.gain);
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.2, t + d * 0.15);
    g.gain.setValueAtTime(0.2, t + d * 0.75); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    s.connect(f); f.connect(trem); trem.connect(g); g.connect(master);
    s.start(t, 0.3); lfo.start(t); s.stop(t + d + 0.1); lfo.stop(t + d + 0.1);
    // drops spattering everywhere
    for (var i = 0; i < 26; i++) {
      var tt = t + 0.12 + Math.random() * d, f0 = 1200 + Math.random() * 2600;
      tone(tt, 0.03, 'sine', f0, f0 * 1.6, 0.012 + Math.random() * 0.02, 0.002);
    }
  };
  Au.poof = function () {
    if (!ok()) return;
    var t = now();
    noise(t, 0.3, 'lowpass', 1400, 300, 0.5, 0.07, 0.05);
    tone(t, 0.25, 'sine', 420, 840, 0.045, 0.04);
    tone(t + 0.09, 0.3, 'sine', 630, 1260, 0.035, 0.04);
  };
  // small things
  Au.step = function (wet) {
    if (!ok()) return;
    var t = now();
    if (wet) noise(t, 0.045, 'bandpass', 1500, 800, 1.2, 0.022, 0.004);
    else noise(t, 0.03, 'lowpass', 500, 180, 0.6, 0.02, 0.003);
  };
  Au.pat = function () {
    if (!ok()) return;
    var t = now();
    noise(t, 0.05, 'lowpass', 800, 250, 0.7, 0.07);
  };
  Au.pebble = function () {
    if (!ok()) return;
    var t = now(), f0 = 2300 + Math.random() * 1300;
    tone(t, 0.035, 'sine', f0, f0 * 0.93, 0.07, 0.001);
    tone(t, 0.02, 'triangle', f0 * 2.31, f0 * 2.1, 0.03, 0.001);
  };
  // the stone landing in a soft paw
  Au.tok = function (v) {
    if (!ok()) return;
    var t = now(), f0 = 1350 + Math.random() * 800, k = v || 1;
    tone(t, 0.028, 'sine', f0, f0 * 0.88, 0.040 * k, 0.001);
    noise(t, 0.018, 'bandpass', 2600, 1500, 2, 0.018 * k, 0.001);
  };
  // fur rustling as something goes under the arm (or comes out)
  Au.tuck = function () {
    if (!ok()) return;
    var t = now();
    noise(t, 0.15, 'bandpass', 1700, 900, 0.8, 0.055, 0.03);
    noise(t + 0.13, 0.13, 'bandpass', 1100, 2100, 0.8, 0.04, 0.03);
  };
  // a twirl under water
  Au.swirl = function () {
    if (!ok()) return;
    var t = now();
    noise(t, 0.9, 'bandpass', 420, 1300, 1.2, 0.07, 0.25);
    for (var i = 0; i < 7; i++) { var f0 = 500 + Math.random() * 900; tone(t + 0.1 + Math.random() * 0.8, 0.05, 'sine', f0, f0 * 1.8, 0.016, 0.003); }
  };
  Au.pick = function () {
    if (!ok()) return;
    var t = now();
    noise(t, 0.06, 'bandpass', 1300, 2400, 1.5, 0.05, 0.01);
    tone(t, 0.05, 'sine', 1900, 2300, 0.02, 0.004);     // a tick off the steel rim
  };
  Au.tick = function () {
    if (!ok()) return;
    // a knuckle on thick acrylic
    var t = now();
    tone(t, 0.06, 'sine', 240, 170, 0.09, 0.002);
    noise(t, 0.02, 'lowpass', 1200, 500, 0.6, 0.03);
  };
  ['touchend', 'pointerup', 'click', 'mouseup', 'keydown'].forEach(function (ev) { document.addEventListener(ev, function () { Au.unlock(); }, { passive: true }); });
  // hidden pages suspend audio; resume politely
  document.addEventListener('visibilitychange', function () {
    if (!ctx) return;
    if (document.hidden) { if (ctx.suspend) ctx.suspend(); }
    else if (ready && ctx.resume) ctx.resume();
  });
})();
