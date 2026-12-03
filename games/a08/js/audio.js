// a08 — soft procedural sound (WebAudio only, nothing loaded). Silent until the first touch.
(function () {
  'use strict';
  const A8 = window.A8;
  let ctx = null, master = null, noiseBuf = null, purrG = null, purrOn = 0, lastPurr = 0;

  function noise() {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    s.loopStart = Math.random() * 1.5; return s;
  }
  function env(g, t0, a, peak, d) {
    g.gain.cancelScheduledValues(t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
  }
  function blip(type, f0, f1, t0, a, d, peak, dest) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(f1, t0 + a + d);
    env(g, t0, a, peak, d);
    o.connect(g); g.connect(dest || master); o.start(t0); o.stop(t0 + a + d + 0.05);
  }
  function hiss(t0, a, d, peak, f, q, type, f1) {
    const s = noise(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
    fl.type = type || 'bandpass'; fl.frequency.setValueAtTime(f, t0); fl.Q.value = q;
    if (f1) fl.frequency.exponentialRampToValueAtTime(f1, t0 + a + d);
    env(g, t0, a, peak, d);
    s.connect(fl); fl.connect(g); g.connect(master); s.start(t0); s.stop(t0 + a + d + 0.05);
  }

  function ambience() {
    // night air: a low breath of wind in the gum leaves
    const s = noise(), lp = ctx.createBiquadFilter(), g = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
    lp.type = 'lowpass'; lp.frequency.value = 520; lp.Q.value = 0.3;
    g.gain.value = 0.035;
    lfo.frequency.value = 0.09; lg.gain.value = 0.02;
    lfo.connect(lg); lg.connect(g.gain);
    s.connect(lp); lp.connect(g); g.connect(master); s.start(); lfo.start();
    // crickets, far away: a soft pulsing trill
    const o = ctx.createOscillator(), og = ctx.createGain(), trem = ctx.createOscillator(), tg = ctx.createGain(), slow = ctx.createOscillator(), sg = ctx.createGain(), mix = ctx.createGain();
    o.type = 'sine'; o.frequency.value = 4150;
    og.gain.value = 0; trem.type = 'square'; trem.frequency.value = 31; tg.gain.value = 0.006;
    trem.connect(tg); tg.connect(og.gain);
    mix.gain.value = 0.5; slow.frequency.value = 0.27; sg.gain.value = 0.5;
    slow.connect(sg); sg.connect(mix.gain);
    o.connect(og); og.connect(mix); mix.connect(master);
    o.start(); trem.start(); slow.start();
    // purr bed (silent until stroked)
    const ps = noise(), pf = ctx.createBiquadFilter(), am = ctx.createGain(), amo = ctx.createOscillator(), amg = ctx.createGain();
    purrG = ctx.createGain(); purrG.gain.value = 0;
    pf.type = 'lowpass'; pf.frequency.value = 260;
    am.gain.value = 0.5; amo.type = 'sawtooth'; amo.frequency.value = 24; amg.gain.value = 0.5;
    amo.connect(amg); amg.connect(am.gain);
    ps.connect(pf); pf.connect(am); am.connect(purrG); purrG.connect(master);
    ps.start(); amo.start();
  }

  const audio = {
    unlock() {
      if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        ctx = new AC();
        master = ctx.createGain(); master.gain.value = 0.0001; master.connect(ctx.destination);
        master.gain.exponentialRampToValueAtTime(0.8, ctx.currentTime + 1.2);
        const n = ctx.sampleRate * 2; noiseBuf = ctx.createBuffer(1, n, ctx.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
        ambience();
        if (ctx.state === 'suspended') ctx.resume();
      } catch (e) { ctx = null; }
    },
    hush(on) {
      if (!ctx) return;
      try { if (on) ctx.suspend(); else ctx.resume(); } catch (e) { /* ignore */ }
    },
    // paws landing on bark + the limb's leaves shivering
    land(k) {
      if (!ctx) return; const t = ctx.currentTime;
      blip('sine', 150, 62, t, 0.006, 0.16, 0.34 * k);
      hiss(t, 0.004, 0.07, 0.16 * k, 1500, 0.8);
      hiss(t + 0.05, 0.08, 0.9, 0.07 * k, 5200, 0.6, 'highpass');
    },
    // air over the membrane
    whoosh(dur, toward) {
      if (!ctx) return; const t = ctx.currentTime;
      const s = noise(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      f.type = 'bandpass'; f.Q.value = 0.9;
      const g0 = toward ? 0.004 : 0.11, g1 = toward ? 0.15 : 0.004;
      f.frequency.setValueAtTime(toward ? 420 : 1100, t); f.frequency.exponentialRampToValueAtTime(toward ? 1250 : 380, t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(g0, t + 0.25);
      g.gain.exponentialRampToValueAtTime(g1, t + dur * 0.92);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.12);
      s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + dur + 0.2);
    },
    tap(k) {
      if (!ctx) return; const t = ctx.currentTime;
      blip('triangle', 520, 300, t, 0.003, 0.06, 0.12 * k + 0.02);
      hiss(t, 0.002, 0.03, 0.05 * k + 0.01, 2400, 1.5);
    },
    pick() {
      if (!ctx) return; const t = ctx.currentTime;
      blip('sine', 420, 760, t, 0.01, 0.09, 0.09);
    },
    // a leaf stalk snapping off the twig, and the spray shivering
    pluck() {
      if (!ctx) return; const t = ctx.currentTime;
      blip('triangle', 980, 520, t, 0.003, 0.06, 0.11);
      hiss(t, 0.004, 0.16, 0.12, 4600, 0.7, 'highpass');
    },
    // dry leaves brushing together
    rustle(k) {
      if (!ctx) return; const t = ctx.currentTime;
      hiss(t, 0.02, 0.2, 0.085 * k, 5200, 0.7, 'highpass');
      hiss(t + 0.08, 0.02, 0.22, 0.06 * k, 3300, 0.9);
      hiss(t + 0.19, 0.015, 0.16, 0.04 * k, 6200, 0.8, 'highpass');
    },
    // the tail closing round the stalk: a soft little rising "kurun"
    curl() {
      if (!ctx) return; const t = ctx.currentTime;
      blip('sine', 360, 860, t, 0.02, 0.2, 0.075);
      blip('sine', 720, 1500, t + 0.1, 0.02, 0.13, 0.04);
    },
    // a glider's little contented chirrup
    chirp(k) {
      if (!ctx) return; const t = ctx.currentTime;
      const n = k > 1 ? 3 : 2, base = 1900 + Math.random() * 300;
      for (let i = 0; i < n; i++) blip('sine', base * (1 + i * 0.08), base * (1.32 + i * 0.1), t + i * 0.085, 0.012, 0.055, 0.05 * Math.min(k, 1) + 0.02);
    },
    purr(on) {
      if (!ctx || !purrG) return;
      const t = ctx.currentTime;
      if (on) lastPurr = t;
      const want = on || t - lastPurr < 0.5 ? 0.3 : 0;
      if (want !== purrOn) { purrOn = want; purrG.gain.setTargetAtTime(want, t, want ? 0.25 : 0.4); }
    },
    // teeth through fruit: crisp for apple, soft and wet for grape, a tiny pop for a berry
    crunch(kind) {
      if (!ctx) return; const t = ctx.currentTime;
      if (kind === 0) {
        hiss(t, 0.002, 0.05, 0.2, 3400, 1.2); hiss(t + 0.035, 0.002, 0.06, 0.13, 2300, 1.4); hiss(t + 0.11, 0.002, 0.04, 0.06, 4200, 2);
      } else if (kind === 1) {
        hiss(t, 0.004, 0.09, 0.13, 900, 1.2); blip('sine', 300, 170, t, 0.004, 0.07, 0.07);
      } else {
        blip('sine', 520, 240, t, 0.003, 0.06, 0.1); hiss(t, 0.002, 0.04, 0.05, 1500, 1);
      }
    },
  };
  A8.audio = audio;
})();
