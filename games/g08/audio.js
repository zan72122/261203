// Procedural Web Audio sound engine for sunlit engawa & mirror acoustics
window.EngawaAudio = (function () {
  let ctx = null;
  let enabled = true;
  let lastClinkTime = 0;

  // Japanese yo / pentatonic frequencies (D4, E4, G4, A4, B4, D5, E5, G5, A5)
  const SCALE = [293.66, 329.63, 392.00, 440.00, 493.88, 587.33, 659.25, 783.99, 880.00];

  function ensureContext() {
    if (!enabled) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try {
        ctx = new AC();
      } catch (e) {
        return null;
      }
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function unlock() {
    ensureContext();
  }

  function setEnabled(v) {
    enabled = !!v;
  }

  function isEnabled() {
    return enabled;
  }

  // Crisp glass marble / mirror clink
  function playGlassClink(intensity = 0.5, pitchFactor = 1.0) {
    const ac = ensureContext();
    if (!ac) return;
    const now = ac.currentTime;
    if (now - lastClinkTime < 0.045) return;
    lastClinkTime = now;

    const gainVal = Math.min(0.18, 0.04 + intensity * 0.14);
    const baseFreq = (1850 + Math.random() * 240) * pitchFactor;

    [1, 2.71].forEach((mult, idx) => {
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq * mult, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * mult * 0.985, now + 0.12);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(gainVal * (idx === 0 ? 1 : 0.35), now + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, now + (idx === 0 ? 0.16 : 0.07));
      osc.connect(g);
      g.connect(ac.destination);
      osc.start(now);
      osc.stop(now + 0.18);
    });
  }

  // Soft wooden knock / ohajiki clack on cedar floorboards
  function playWoodTap(intensity = 0.6, pitchFactor = 1.0) {
    const ac = ensureContext();
    if (!ac) return;
    const now = ac.currentTime;

    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'triangle';
    const f = (380 + Math.random() * 60) * pitchFactor;
    osc.frequency.setValueAtTime(f, now);
    osc.frequency.exponentialRampToValueAtTime(f * 0.52, now + 0.065);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(Math.min(0.16, 0.05 + intensity * 0.1), now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
    osc.connect(g);
    g.connect(ac.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  // Little brass bell (suzu) gentle chime
  function playBellChime(intensity = 0.7) {
    const ac = ensureContext();
    if (!ac) return;
    const now = ac.currentTime;
    const gainVal = Math.min(0.14, 0.04 + intensity * 0.09);

    [2637, 3951, 5274].forEach((freq, i) => {
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq + (Math.random() - 0.5) * 20, now);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(gainVal / (i + 1), now + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.34 - i * 0.07);
      osc.connect(g);
      g.connect(ac.destination);
      osc.start(now);
      osc.stop(now + 0.36);
    });
  }

  // Soft petal / origami flutter swoosh
  function playFlutter() {
    const ac = ensureContext();
    if (!ac) return;
    const now = ac.currentTime;
    const len = Math.floor(ac.sampleRate * 0.14);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI);
    }
    const src = ac.createBufferSource();
    src.buffer = buf;

    const filter = ac.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1100, now);
    filter.frequency.linearRampToValueAtTime(1800, now + 0.12);
    filter.Q.value = 2.0;

    const g = ac.createGain();
    g.gain.setValueAtTime(0.06, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);

    src.connect(filter);
    filter.connect(g);
    g.connect(ac.destination);
    src.start(now);
  }

  // Musical resonance note when mirror snaps into Dihedral Group D_n
  function playDihedralSnap(n) {
    const ac = ensureContext();
    if (!ac) return;
    const now = ac.currentTime;
    const idx = Math.max(0, Math.min(SCALE.length - 2, n - 1));
    const freqs = [SCALE[idx], SCALE[idx + 2] || SCALE[idx] * 1.5];

    freqs.forEach((freq, i) => {
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.045);
      g.gain.setValueAtTime(0.0001, now + i * 0.045);
      g.gain.linearRampToValueAtTime(0.11 / (i * 0.5 + 1), now + i * 0.045 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.045 + 0.55);
      osc.connect(g);
      g.connect(ac.destination);
      osc.start(now + i * 0.045);
      osc.stop(now + i * 0.045 + 0.6);
    });
  }

  // Gentle breeze across engawa
  function playBreeze() {
    const ac = ensureContext();
    if (!ac) return;
    const now = ac.currentTime;
    const len = Math.floor(ac.sampleRate * 0.75);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      data[i] = (Math.random() * 2 - 1) * Math.sin(t * Math.PI);
    }
    const src = ac.createBufferSource();
    src.buffer = buf;

    const filter = ac.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(480, now);
    filter.frequency.exponentialRampToValueAtTime(980, now + 0.35);
    filter.frequency.exponentialRampToValueAtTime(520, now + 0.72);
    filter.Q.value = 3.2;

    const g = ac.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.08, now + 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.75);

    src.connect(filter);
    filter.connect(g);
    g.connect(ac.destination);
    src.start(now);

    // Subtle wind-chime accent
    setTimeout(() => playBellChime(0.45), 160);
  }

  // Warm cascading koto/celesta bloom chord when 3rd mirror closes into infinite kaleidoscope
  function playBigChangeBloom() {
    const ac = ensureContext();
    if (!ac) return;
    const now = ac.currentTime;

    // Wooden latch click first
    playWoodTap(0.95, 0.8);

    // Rising pentatonic shimmer arpeggio
    const notes = [293.66, 392.00, 440.00, 587.33, 659.25, 783.99, 880.00, 1174.66];
    notes.forEach((freq, i) => {
      const t = now + 0.08 + i * 0.075;
      const osc = ac.createOscillator();
      const osc2 = ac.createOscillator();
      const g = ac.createGain();

      osc.type = 'triangle';
      osc2.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      osc2.frequency.setValueAtTime(freq * 2, t);

      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.095, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.15);

      const g2 = ac.createGain();
      g2.gain.value = 0.28;

      osc.connect(g);
      osc2.connect(g2);
      g2.connect(g);
      g.connect(ac.destination);

      osc.start(t);
      osc2.start(t);
      osc.stop(t + 1.2);
      osc2.stop(t + 1.2);
    });
  }

  // Soft warm descending chord when opening back to engawa
  function playOpenMirrors() {
    const ac = ensureContext();
    if (!ac) return;
    const now = ac.currentTime;
    playWoodTap(0.75, 0.95);
    const notes = [659.25, 587.33, 440.00, 392.00];
    notes.forEach((freq, i) => {
      const t = now + 0.05 + i * 0.06;
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.08, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      osc.connect(g);
      g.connect(ac.destination);
      osc.start(t);
      osc.stop(t + 0.52);
    });
  }

  function playPickup() {
    const ac = ensureContext();
    if (!ac) return;
    const now = ac.currentTime;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(480, now);
    osc.frequency.exponentialRampToValueAtTime(660, now + 0.07);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.065, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);
    osc.connect(g);
    g.connect(ac.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  return {
    unlock,
    setEnabled,
    isEnabled,
    playGlassClink,
    playWoodTap,
    playBellChime,
    playFlutter,
    playDihedralSnap,
    playBreeze,
    playBigChangeBloom,
    playOpenMirrors,
    playPickup
  };
})();
