'use strict';
// a04 audio: WebAudio で合成するやさしい音（最初のタップで開始）。素材ファイルは使わない。
(function () {
  const A = window.A04;
  const { clamp } = A;
  const Au = (A.Audio = { ctx: null, on: false });
  let ctx = null, master = null, noiseBuf = null;
  let slideG = null, slideF = null, swimG = null, lapG = null;
  let slideV = 0, swimV = 0, lapT = 0;
  const rnd = Math.random;

  Au.start = function () {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { ctx = new AC(); } catch (e) { return; }
    Au.ctx = ctx; Au.on = true;
    master = ctx.createGain(); master.gain.value = 0.0;
    master.gain.linearRampToValueAtTime(0.8, ctx.currentTime + 1.2);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 5;
    master.connect(comp); comp.connect(ctx.destination);
    // ノイズ素材
    const n = ctx.sampleRate * 2;
    noiseBuf = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    let b = 0;
    for (let i = 0; i < n; i++) { const w = rnd() * 2 - 1; b = b * 0.6 + w * 0.4; d[i] = w * 0.6 + b * 0.4; }
    // 常に鳴っている層: 水のちゃぷちゃぷ / 腹すべり / 水中の流れ
    lapG = loopNoise('lowpass', 420, 0.7, 0.0);
    slideG = loopNoise('bandpass', 1500, 0.8, 0.0, (f) => { slideF = f; });
    swimG = loopNoise('lowpass', 300, 0.5, 0.0);
    if (ctx.state === 'suspended') ctx.resume();
  };
  function loopNoise(type, freq, q, gain, cb) {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    s.playbackRate.value = 0.8 + rnd() * 0.4;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.value = gain;
    s.connect(f); f.connect(g); g.connect(master);
    s.start();
    if (cb) cb(f);
    return g;
  }
  function burst(o) { // ノイズの短い音
    if (!ctx) return;
    const t = ctx.currentTime + (o.delay || 0);
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    s.playbackRate.value = o.rate || 1;
    const f = ctx.createBiquadFilter(); f.type = o.type || 'bandpass'; f.Q.value = o.q || 0.8;
    f.frequency.setValueAtTime(o.f0, t);
    if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, t + o.dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(o.gain, t + (o.att || 0.005));
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    s.connect(f); f.connect(g); g.connect(master);
    s.start(t, rnd() * 1.5, o.dur + 0.05);
  }
  function tone(o) { // 音程のある短い音（周波数の折れ線）
    if (!ctx) return;
    const t = ctx.currentTime + (o.delay || 0);
    const os = ctx.createOscillator(); os.type = o.wave || 'sine';
    os.frequency.setValueAtTime(o.f[0], t);
    const seg = o.dur / (o.f.length - 1);
    for (let i = 1; i < o.f.length; i++) os.frequency.exponentialRampToValueAtTime(o.f[i], t + seg * i);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(o.gain, t + (o.att || 0.012));
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    let node = os;
    if (o.bp) { const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = o.bp; f.Q.value = o.q || 2; os.connect(f); node = f; }
    node.connect(g); g.connect(master);
    os.start(t); os.stop(t + o.dur + 0.05);
  }

  Au.update = function (dt) {
    if (!ctx) return;
    const t = ctx.currentTime;
    slideG.gain.setTargetAtTime(clamp(slideV * 0.035, 0, 0.11), t, 0.08);
    if (slideF) slideF.frequency.setTargetAtTime(900 + slideV * 420, t, 0.1);
    swimG.gain.setTargetAtTime(clamp(swimV * 0.03, 0, 0.1), t, 0.12);
    slideV = 0; swimV = 0;
    lapT += dt;
    lapG.gain.setTargetAtTime(0.022 + 0.016 * Math.sin(lapT * 1.3) * Math.sin(lapT * 0.37), t, 0.2);
  };
  Au.pause = function (p) { if (!ctx) return; if (p) ctx.suspend(); else ctx.resume(); };

  Au.slide = function (sp) { if (sp > slideV) slideV = sp; };
  Au.swim = function (sp, z) { const v = sp * clamp(1.4 + z * 0.35, 0.25, 1.3); if (v > swimV) swimV = v; };
  Au.step = function (snow, z) {
    const near = clamp(1.5 + z * 0.3, 0.35, 1.2);
    if (snow) burst({ f0: 2100 + rnd() * 500, f1: 900, dur: 0.07, gain: 0.03 * near, q: 1.2 });
    else burst({ type: 'lowpass', f0: 900, f1: 300, dur: 0.09, gain: 0.04 * near });
  };
  Au.splash = function (p) {
    burst({ type: 'lowpass', f0: 3200, f1: 500, dur: 0.5 + p * 0.4, gain: 0.1 + 0.22 * p, att: 0.01 });
    burst({ type: 'bandpass', f0: 5200, f1: 2600, dur: 0.3 + p * 0.3, gain: 0.03 + 0.07 * p, q: 0.7, delay: 0.03 });
    const n = Math.round(3 + p * 6);
    for (let i = 0; i < n; i++) { const f = 320 + rnd() * 500; tone({ f: [f, f * 1.9], dur: 0.05 + rnd() * 0.04, gain: 0.03, delay: 0.1 + rnd() * 0.6 }); }
  };
  Au.plop = function () {
    tone({ f: [520, 190], dur: 0.11, gain: 0.09 });
    tone({ f: [340, 760], dur: 0.07, gain: 0.05, delay: 0.09 });
    burst({ type: 'lowpass', f0: 2400, f1: 600, dur: 0.18, gain: 0.05 });
  };
  Au.toss = function () { burst({ f0: 700, f1: 1700, dur: 0.22, gain: 0.02, q: 1.5, att: 0.08 }); };
  Au.thud = function (v) {
    tone({ f: [130, 60], dur: 0.14, gain: 0.22 * v });
    burst({ type: 'lowpass', f0: 1400, f1: 300, dur: 0.16, gain: 0.07 * v });
  };
  Au.peck = function () { burst({ type: 'highpass', f0: 2600, dur: 0.03, gain: 0.05 }); };
  Au.gulp = function () {
    tone({ f: [300, 150], dur: 0.08, gain: 0.1 });
    tone({ f: [170, 360], dur: 0.07, gain: 0.08, delay: 0.1 });
  };
  Au.chirp = function (size) { // うれしいときの短い声
    const k = 1.08 / (size || 1);
    tone({ wave: 'triangle', f: [880 * k, 1320 * k, 1100 * k], dur: 0.13, gain: 0.06 });
    tone({ wave: 'triangle', f: [990 * k, 1480 * k, 1250 * k], dur: 0.13, gain: 0.06, delay: 0.17 });
  };
  Au.coo = function (size) { // なでられたときの低いのどの声
    const k = 1 / (size || 1);
    for (let i = 0; i < 3; i++) tone({ wave: 'triangle', f: [330 * k, 392 * k, 350 * k], dur: 0.16, gain: 0.045, delay: i * 0.2, bp: 700, q: 1.5 });
  };
  Au.call = function (size) { // ジェンツーの「あー、あ、あー」というラッパのような声（ひかえめに）
    const k = 1 / (size || 1);
    for (let i = 0; i < 5; i++) {
      const up = i % 2 === 0;
      tone({ wave: 'sawtooth', f: up ? [400 * k, 470 * k, 430 * k] : [560 * k, 610 * k], dur: up ? 0.2 : 0.1, gain: up ? 0.05 : 0.025, delay: i * 0.24, bp: up ? 1100 : 1500, q: 3, att: 0.03 });
    }
  };
  // 小石: 0=くわえる 1=石の上に置く 2=くちばしでこつこつ
  Au.pebble = function (kind, z) {
    const near = clamp(1.5 + (z || 0) * 0.3, 0.35, 1.2);
    if (kind === 0) {
      tone({ f: [2300 + rnd() * 500, 1500], dur: 0.035, gain: 0.05 * near });
      burst({ type: 'highpass', f0: 3200, dur: 0.025, gain: 0.04 * near });
    } else if (kind === 1) {
      tone({ f: [1250 + rnd() * 300, 700], dur: 0.05, gain: 0.09 * near });
      burst({ f0: 1800, f1: 900, dur: 0.05, gain: 0.06 * near, q: 2 });
      tone({ f: [900 + rnd() * 200, 600], dur: 0.04, gain: 0.05 * near, delay: 0.09 });
    } else tone({ f: [1700 + rnd() * 400, 1100], dur: 0.03, gain: 0.04 * near });
  };
  Au.squawk = function (size) { // 石を取られておこった声「ガッ、ガー」
    const k = 1 / (size || 1);
    tone({ wave: 'sawtooth', f: [520 * k, 640 * k, 560 * k], dur: 0.14, gain: 0.06, bp: 1700, q: 2.5, att: 0.01 });
    tone({ wave: 'sawtooth', f: [560 * k, 700 * k, 520 * k], dur: 0.32, gain: 0.065, bp: 1900, q: 2.5, att: 0.02, delay: 0.2 });
    burst({ f0: 2400, f1: 1800, dur: 0.3, gain: 0.018, q: 1.5, delay: 0.2 });
  };
  Au.huh = function (size) { // あれ？
    const k = 1.05 / (size || 1);
    tone({ wave: 'triangle', f: [620 * k, 930 * k], dur: 0.16, gain: 0.05 });
  };
  Au.poof = function (k) { burst({ f0: 620 + 160 * (k || 0), f1: 240, dur: 0.20, gain: 0.05, q: 0.7 }); };     // 換羽: ふくらむ
  Au.fluff = function () { for (let i = 0; i < 3; i++) burst({ f0: 3400, f1: 1500, dur: 0.07, gain: 0.014, q: 0.8, delay: i * 0.05 }); };   // 羽が抜けて舞う
  Au.shake = function () { for (let i = 0; i < 9; i++) burst({ f0: 2600, f1: 1800, dur: 0.06, gain: 0.025, q: 1, delay: i * 0.085 }); };
  Au.flap = function (v) { for (let i = 0; i < 6; i++) burst({ type: 'lowpass', f0: 500, f1: 200, dur: 0.07, gain: 0.05 * v, delay: 0.2 + i * 0.19 }); };
})();
