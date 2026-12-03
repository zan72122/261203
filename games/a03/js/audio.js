// audio.js — やさしい効果音（WebAudio 合成のみ。最初のタップ後に鳴りはじめる）
(function () {
  'use strict';
  var H = window.HAM, ctx = null, master = null, noiseBuf = null, wheelNode = null, wheelGain = null, wheelLfo = null, lastTick = 0, lastSq = 0;
  var SCALE = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.5, 1568.0, 1760.0, 2093.0]; // ドレミソラ…
  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return ctx; }
    var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    try { ctx = new AC(); } catch (e) { return null; }
    master = ctx.createGain(); master.gain.value = 0.55;
    var comp = ctx.createDynamicsCompressor(); master.connect(comp); comp.connect(ctx.destination);
    var n = ctx.sampleRate; noiseBuf = ctx.createBuffer(1, n, n);
    var d = noiseBuf.getChannelData(0); for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    return ctx;
  }
  function tone(freq, t0, dur, vol, type, slide) {
    var o = ctx.createOscillator(), g = ctx.createGain(); o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0); if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(vol, t0 + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(master); o.start(t0); o.stop(t0 + dur + 0.02);
  }
  function noise(t0, dur, vol, freq, q, type) {
    var s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    var f = ctx.createBiquadFilter(); f.type = type || 'bandpass'; f.frequency.value = freq; f.Q.value = q || 1;
    var g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(vol, t0 + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(f); f.connect(g); g.connect(master); s.start(t0, Math.random() * 0.8); s.stop(t0 + dur + 0.02);
  }
  H.audio = {
    unlock: function () { if (!document.hidden) ensure(); },
    pause: function (hidden) { if (!ctx) return; try { if (hidden) ctx.suspend(); else ctx.resume(); } catch (e) { } },
    // 種が落ちる・当たる
    tick: function (pitch, vol) {
      if (!ctx || ctx.state !== 'running') return; var t = ctx.currentTime; if (t - lastTick < 0.03) return; lastTick = t;
      noise(t, 0.05, 0.16 * vol, 2600 * pitch, 2.5); tone(1500 * pitch, t, 0.05, 0.05 * vol, 'triangle', 0.6);
    },
    // 頬袋にぽこっ（詰めるほど音が高くなる）
    pop: function (n) {
      if (!ctx || ctx.state !== 'running') return; var t = ctx.currentTime;
      var f = SCALE[Math.min(SCALE.length - 1, Math.floor((n - 1) / 2))];
      tone(f * 0.5, t, 0.11, 0.2, 'sine', 1.9); tone(f, t + 0.03, 0.22, 0.13, 'sine');
    },
    // 頬袋から出る（下がっていく）
    plip: function (n) {
      if (!ctx || ctx.state !== 'running') return; var t = ctx.currentTime;
      var f = SCALE[Math.min(SCALE.length - 1, Math.floor(n / 2))];
      tone(f, t, 0.16, 0.12, 'sine', 0.75); noise(t, 0.04, 0.07, 3000, 2);
    },
    crunch: function () {
      if (!ctx || ctx.state !== 'running') return; var t = ctx.currentTime;
      noise(t, 0.035, 0.11, 3400 + Math.random() * 1500, 3);
    },
    squeak: function () {
      if (!ctx || ctx.state !== 'running') return; var t = ctx.currentTime; if (t - lastSq < 0.5) return; lastSq = t;
      var f = 1900 + Math.random() * 500;
      tone(f, t, 0.09, 0.05, 'sine', 1.25); tone(f * 1.2, t + 0.1, 0.12, 0.04, 'sine', 0.85);
    },
    // 季節の合図。冬：高いところから降りてくるガラスの鈴と、遠い風。春：のぼっていくあたたかい音と小鳥
    season: function (cold) {
      if (!ctx || ctx.state !== 'running') return; var t = ctx.currentTime, i;
      if (cold) {
        var dn = [2093.0, 1760.0, 1568.0, 1318.5, 1174.66, 1046.5, 880.0];
        for (i = 0; i < dn.length; i++) { tone(dn[i], t + 1.0 + i * 0.26, 0.9, 0.07, 'sine'); tone(dn[i] * 2.005, t + 1.0 + i * 0.26, 0.5, 0.025, 'sine'); }
        var s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
        var f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.4; f.frequency.setValueAtTime(380, t); f.frequency.linearRampToValueAtTime(760, t + 2.6); f.frequency.linearRampToValueAtTime(420, t + 5.5);
        var g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.085, t + 2.2); g.gain.linearRampToValueAtTime(0.0001, t + 6.0);
        s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + 6.2);
      } else {
        var up = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568.0];
        for (i = 0; i < up.length; i++) { tone(up[i], t + 0.5 + i * 0.2, 0.7, 0.085, 'triangle'); tone(up[i] * 0.5, t + 0.5 + i * 0.2, 0.9, 0.05, 'sine'); }
        for (i = 0; i < 5; i++) { var bt = t + 2.2 + i * 0.17 + (i > 2 ? 0.5 : 0); tone(2700 + (i % 3) * 320, bt, 0.09, 0.05, 'sine', 1.35); }
      }
    },
    // 毛が生え変わる一段（段が進むほど高く、最後はきらっと和音）
    molt: function (stage, cold) {
      if (!ctx || ctx.state !== 'running') return; var t = ctx.currentTime, i;
      var base = cold ? [1046.5, 1318.5, 1568.0] : [783.99, 659.25, 523.25];
      var f0 = base[Math.min(2, stage - 1)];
      for (i = 0; i < 3; i++) noise(t + i * 0.09, 0.07, 0.06, 2400 + i * 500, 1.2);     // ぶるぶるっ
      tone(f0, t + 0.12, 0.3, 0.1, 'sine', 1.0); tone(f0 * 1.5, t + 0.22, 0.34, 0.08, 'sine'); tone(f0 * 2, t + 0.32, 0.5, 0.07, 'sine');
      if (stage === 3) { tone(f0 * 2.52, t + 0.5, 0.9, 0.05, 'sine'); tone(f0 * 3, t + 0.62, 1.0, 0.045, 'sine'); tone(f0 * 4, t + 0.74, 1.2, 0.035, 'sine'); }
    },
    sand: function () {
      if (!ctx || ctx.state !== 'running') return; var t = ctx.currentTime;
      noise(t, 0.16, 0.07, 5200, 0.7, 'highpass');
    },
    // 回し車：速さに応じたカラカラ
    wheel: function (v) {
      if (!ctx || ctx.state !== 'running') return;
      if (!wheelNode) {
        wheelNode = ctx.createBufferSource(); wheelNode.buffer = noiseBuf; wheelNode.loop = true;
        var f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.8;
        wheelGain = ctx.createGain(); wheelGain.gain.value = 0;
        var trem = ctx.createGain(); trem.gain.value = 0.5;
        wheelLfo = ctx.createOscillator(); wheelLfo.type = 'square'; wheelLfo.frequency.value = 9;
        var lg = ctx.createGain(); lg.gain.value = 0.5; wheelLfo.connect(lg); lg.connect(trem.gain);
        wheelNode.connect(f); f.connect(trem); trem.connect(wheelGain); wheelGain.connect(master);
        wheelNode.start(); wheelLfo.start();
      }
      var t = ctx.currentTime;
      wheelGain.gain.setTargetAtTime(v * 0.09, t, 0.08); wheelLfo.frequency.setTargetAtTime(5 + v * 13, t, 0.1);
    }
  };
})();
