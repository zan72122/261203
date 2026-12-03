'use strict';
// ---- gentle synthesized sound (WebAudio), started by the first touch ----
const Snd = (() => {
  let ac = null, master = null, noiseBuf = null, started = false, nextBird = 3;
  function start() {
    if (started) { if (ac && ac.state === 'suspended') ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try { ac = new AC(); } catch (e) { return; }
    started = true;
    master = ac.createGain(); master.gain.value = 0.0; master.connect(ac.destination);
    master.gain.linearRampToValueAtTime(0.55, ac.currentTime + 1.5);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // wind in the leaves: filtered noise that swells slowly
    const src = ac.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2400; bp.Q.value = 0.5;
    const g = ac.createGain(); g.gain.value = 0.02;
    const lfo = ac.createOscillator(); lfo.frequency.value = 0.11; const lg = ac.createGain(); lg.gain.value = 0.014;
    lfo.connect(lg); lg.connect(g.gain); lfo.start();
    src.connect(bp); bp.connect(g); g.connect(master); src.start();
    if (ac.state === 'suspended') ac.resume();
  }
  const env = (g, t, a, d, v) => { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); };
  function tone(f0, f1, dur, vol, type, delay) {
    const t = ac.currentTime + (delay || 0), o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
    env(g, t, 0.006, dur, vol); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(freq, q, dur, vol, delay, type) {
    const t = ac.currentTime + (delay || 0), s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf; s.loop = true; f.type = type || 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    env(g, t, 0.004, dur, vol); s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  }
  function play(type, v) {
    if (!started || !ac || ac.state !== 'running') return;
    v = v == null ? 1 : v;
    switch (type) {
      case 'tock': tone(560, 260, 0.07, 0.16 * v, 'sine'); noise(1800, 1.2, 0.03, 0.10 * v); break;
      case 'step': noise(4200, 0.8, 0.04, 0.035 * v); break;
      case 'claw': noise(3300, 2.5, 0.022, 0.05 * v); break;
      case 'crack': noise(1700, 1.6, 0.05, 0.16); tone(900, 500, 0.03, 0.06, 'triangle'); break;
      case 'grab': noise(3000, 1, 0.03, 0.04); break;
      case 'stuff': { const n = Math.min(v, 9), f = 300 * Math.pow(2, n * 2 / 12); tone(f, f * 1.5, 0.11, 0.14, 'sine'); tone(f * 2, f * 3, 0.08, 0.04, 'sine', 0.02); break; }
      case 'pop': { const n = Math.min(v, 9), f = 420 * Math.pow(2, n * 2 / 12); tone(f * 1.4, f, 0.09, 0.12, 'sine'); break; }
      case 'clack': tone(880, 620, 0.045, 0.10, 'triangle'); noise(2600, 2, 0.02, 0.07); break;
      case 'chirp': tone(3400, 2500, 0.05, 0.07 * v, 'sine'); tone(3600, 2600, 0.05, 0.06 * v, 'sine', 0.09); break;
      case 'squeak': tone(2900, 3500, 0.06, 0.05 * v, 'sine'); break;
      case 'nib': noise(2700, 2.2, 0.018, 0.06 * v); break;
      case 'rub': noise(5200, 0.7, 0.09, 0.012); break;
      case 'happy': tone(660, 700, 0.09, 0.06, 'sine'); tone(880, 930, 0.09, 0.06, 'sine', 0.1); tone(1100, 1180, 0.14, 0.06, 'sine', 0.2); break;
      case 'rustle': noise(4200, 0.6, 0.55, 0.11); noise(2500, 0.7, 0.4, 0.07, 0.08); break;
      case 'leaf': noise(5200, 0.9, 0.07, 0.03 * v); break;
      case 'husk': noise(3800, 2, 0.015, 0.03); break;
      case 'take': tone(520, 780, 0.08, 0.07, 'sine'); break;
      case 'dig': noise(1500, 1.3, 0.05, 0.075 * v); noise(520, 0.9, 0.04, 0.05 * v); break;
      case 'rake': noise(1100, 0.9, 0.07, 0.05 * v); break;
      case 'pat': tone(170, 95, 0.07, 0.13 * v, 'sine'); noise(600, 1, 0.03, 0.04 * v); break;
      case 'crunch': noise(1900, 1.8, 0.045, 0.13); tone(700, 420, 0.03, 0.05, 'triangle'); break;
      case 'found': tone(780, 1040, 0.09, 0.07, 'sine'); tone(1040, 1320, 0.12, 0.06, 'sine', 0.09); break;
    }
  }
  function update(dt) {
    if (!started || !ac || ac.state !== 'running') return;
    nextBird -= dt;
    if (nextBird < 0) { // a small bird, far away
      nextBird = 4 + Math.random() * 7;
      const f = 2600 + Math.random() * 1600, n = 2 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) tone(f * (1 + 0.08 * i), f * (1.2 + 0.05 * i), 0.07, 0.018, 'sine', i * 0.13);
    }
  }
  const pause = on => { if (ac) { if (on) ac.suspend(); else ac.resume(); } };
  return { start, play, update, pause };
})();
