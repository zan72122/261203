// a02: tiny WebAudio voice — sniffs, crunches, a huff, pitter-patter. Starts on the first touch.
'use strict';
(function () {
  const A = window.A02, Au = (A.Audio = {});
  let ctx = null, master = null, noiseBuf = null, purrGain = null, purrLevel = 0, lastStep = 0;
  Au.unlock = function () {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try { ctx = new AC(); } catch (e) { ctx = null; return; }
    master = ctx.createGain(); master.gain.value = 0.6;
    const comp = ctx.createDynamicsCompressor(); master.connect(comp); comp.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // purr: low noise breathing at ~24Hz
    const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260;
    const am = ctx.createGain(); am.gain.value = 0.5;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 24; const lg = ctx.createGain(); lg.gain.value = 0.5;
    lfo.connect(lg); lg.connect(am.gain);
    purrGain = ctx.createGain(); purrGain.gain.value = 0;
    src.connect(lp); lp.connect(am); am.connect(purrGain); purrGain.connect(master);
    src.start(); lfo.start();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    setTimeout(birds, 5000);
  };
  function noise(o) {
    if (!ctx) return; const t = ctx.currentTime + (o.at || 0);
    const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.playbackRate.value = o.rate || 1;
    const f = ctx.createBiquadFilter(); f.type = o.type || 'bandpass'; f.frequency.setValueAtTime(o.f, t); f.Q.value = o.q || 1;
    if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, t + o.dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.g, t + (o.a || 0.004)); g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    src.connect(f); f.connect(g); g.connect(master); src.start(t, Math.random() * 1.5); src.stop(t + o.dur + 0.02);
  }
  function tone(o) {
    if (!ctx) return; const t = ctx.currentTime + (o.at || 0);
    const osc = ctx.createOscillator(); osc.type = o.type || 'sine'; osc.frequency.setValueAtTime(o.f, t);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, t + o.dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.g, t + (o.a || 0.005)); g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    osc.connect(g); g.connect(master); osc.start(t); osc.stop(t + o.dur + 0.02);
  }
  Au.sniff = () => { noise({ f: 2500, q: 1.1, dur: 0.075, g: 0.085, a: 0.02 }); noise({ f: 2900, q: 1.1, dur: 0.065, g: 0.065, a: 0.02, at: 0.115 }); };
  Au.crunch = (k) => {
    k = k || 1;
    for (let i = 0; i < 3; i++) noise({ f: 1700 + Math.random() * 1700, q: 2.2, dur: 0.035, g: 0.20 * k, at: i * 0.045 + Math.random() * 0.01 });
    noise({ f: 520, q: 1.2, dur: 0.05, g: 0.10 * k });
  };
  Au.huff = (k) => { k = k || 1; noise({ type: 'lowpass', f: 1500, f2: 260, q: 0.7, dur: 0.30, g: 0.30 * k, a: 0.012 }); };
  Au.step = (k) => { if (!ctx || ctx.currentTime - lastStep < 0.05) return; lastStep = ctx.currentTime; noise({ f: 3000 + Math.random() * 900, q: 3, dur: 0.014, g: 0.030 * (k || 1) }); };
  Au.bounce = (k) => { k = k || 1; tone({ f: 250, f2: 140, dur: 0.11, g: 0.30 * k }); noise({ type: 'lowpass', f: 900, dur: 0.03, g: 0.10 * k }); };
  Au.plop = (k) => { tone({ f: 190, f2: 120, dur: 0.05, g: 0.10 * (k || 1) }); noise({ f: 1200, q: 1, dur: 0.02, g: 0.04 }); };
  Au.pick = () => { tone({ f: 520, f2: 800, dur: 0.07, g: 0.06 }); };
  Au.knock = () => { tone({ f: 160, f2: 105, dur: 0.06, g: 0.20 }); noise({ f: 900, q: 1.5, dur: 0.02, g: 0.06 }); };
  Au.clink = (k) => { tone({ f: 2150, dur: 0.22, g: 0.04 * (k || 1) }); tone({ f: 3380, dur: 0.14, g: 0.025 * (k || 1) }); };
  Au.chirp = () => { tone({ f: 1050, f2: 1650, dur: 0.09, g: 0.06 }); tone({ f: 1250, f2: 1950, dur: 0.10, g: 0.06, at: 0.14 }); };
  Au.purr = (on) => { if (!ctx || on === purrLevel) return; purrLevel = on; purrGain.gain.setTargetAtTime(on ? 0.11 : 0, ctx.currentTime, 0.25); };
  function birds() {
    if (ctx && ctx.state === 'running') {
      const n = 2 + Math.floor(Math.random() * 3), base = 2900 + Math.random() * 900;
      for (let i = 0; i < n; i++) tone({ f: base, f2: base * (1.2 + Math.random() * 0.25), dur: 0.07, g: 0.010, at: i * 0.13 });
    }
    setTimeout(birds, 7000 + Math.random() * 9000);
  }
})();
