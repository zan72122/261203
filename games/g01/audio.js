// Procedural kitchen sound engine using Web Audio API
// Warm, crisp, tactile, non-startling sounds for a 5-year-old.

class KitchenAudio {
  constructor() {
    this.ctx = null;
    this.noiseBuffer = null;
    this.unlocked = false;
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this._createNoiseBuffer();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this.unlocked = true;
  }

  _createNoiseBuffer() {
    const sampleRate = this.ctx.sampleRate;
    const len = sampleRate * 1.0;
    const buf = this.ctx.createBuffer(1, len, sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
  }

  // Crisp vegetable snap! scale: 1 (big), 2 (medium), 3 (small), 4 (tiny)
  playSnap(scale = 1, volume = 0.75) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    // Pentatonic harmonic pitch mapping based on scale (smaller = brighter!)
    const baseFreqs = {
      1: [261.6, 293.7, 329.6, 392.0],       // C4, D4, E4, G4
      2: [392.0, 440.0, 523.3, 587.3],       // G4, A4, C5, D5
      3: [587.3, 659.3, 784.0, 880.0],       // D5, E5, G5, A5
      4: [880.0, 1046.5, 1174.7, 1318.5],    // A5, C6, D6, E6
    };
    const pool = baseFreqs[Math.min(4, Math.max(1, scale))] || baseFreqs[1];
    const freq = pool[Math.floor(Math.random() * pool.length)] * (0.97 + Math.random() * 0.06);

    // 1. Crisp fiber crack (short bandpass noise burst)
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1400 + scale * 750, now);
      filter.Q.setValueAtTime(2.6, now);

      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.0001, now);
      ng.gain.exponentialRampToValueAtTime(0.32 * volume, now + 0.004);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.042);

      src.connect(filter);
      filter.connect(ng);
      ng.connect(this.ctx.destination);
      src.start(now);
      src.stop(now + 0.055);
    }

    // 2. Juicy woody "poki!" pitch pop
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq * 0.72, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.48, now + 0.025);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.96, now + 0.095);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.24 * volume, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);

    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  // Soft wooden cutting board bounce ("tok")
  playWoodTap(scale = 1, intensity = 0.5) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const clamped = Math.min(1, Math.max(0.1, intensity));

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    const base = 170 + scale * 65 + Math.random() * 30;
    osc.frequency.setValueAtTime(base * 1.35, now);
    osc.frequency.exponentialRampToValueAtTime(base * 0.72, now + 0.055);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.14 * clamped, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);

    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  // Cheerful water drop / splash ("plop!" / "bloop!")
  playWaterPlop(scale = 1, intensity = 0.8) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const clamped = Math.min(1, Math.max(0.15, intensity));

    const startFreq = 220 + scale * 110 + Math.random() * 45;
    const endFreq = startFreq * (2.15 + Math.random() * 0.35);

    // Rising bubble chirp
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.085);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.2 * clamped, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);

    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);

    // Gentle splash shimmer
    if (this.noiseBuffer && clamped > 0.3) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2200 + scale * 400, now);
      filter.Q.setValueAtTime(1.4, now);

      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.0001, now);
      ng.gain.exponentialRampToValueAtTime(0.08 * clamped, now + 0.015);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

      src.connect(filter);
      filter.connect(ng);
      ng.connect(this.ctx.destination);
      src.start(now);
      src.stop(now + 0.18);
    }
  }

  // Subtle organic creak when Romanesco is loosening ("mishi...")
  playCreak(intensity = 0.5) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.048;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(190 + i * 35 + Math.random() * 25, t);
      osc.frequency.exponentialRampToValueAtTime(125 + i * 20, t + 0.032);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.075 * intensity, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.038);

      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.045);
    }
  }

  // Gentle breathy chime on Macro Zoom transition
  playZoom(zoomIn = true) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const notes = zoomIn ? [392.0, 523.3, 659.3, 784.0] : [784.0, 659.3, 523.3, 392.0];

    notes.forEach((f, idx) => {
      const t = now + idx * 0.075;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.08, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);

      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.42);
    });
  }
}

window.KitchenAudio = KitchenAudio;
