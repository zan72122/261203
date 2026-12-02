// Procedural Web Audio API Living-Room Acoustics & Glass Prism Chimes
(function (global) {
  'use strict';

  // Warm sunlit C-major / D-major pentatonic crystal glass harmonics
  const CHIME_FREQS = [
    523.25, // C5
    587.33, // D5
    659.25, // E5
    783.99, // G5
    880.00, // A5
    1046.50, // C6
    1174.66, // D6
    1318.51, // E6
    1567.98, // G6
    1760.00, // A6
    2093.00, // C7
    2349.32, // D7
  ];

  class LivingRoomAudio {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.noiseBuffer = null;
      this.muted = false;
      this.lastChimeTime = 0;
    }

    ensureContext() {
      if (this.muted) return null;
      if (!this.ctx) {
        const AudioCtx = global.AudioContext || global.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.52;

        // Gentle compressor to keep 12-prism symphony warm and never clipping
        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -16;
        comp.knee.value = 18;
        comp.ratio.value = 4;
        comp.attack.value = 0.005;
        comp.release.value = 0.16;

        this.master.connect(comp);
        comp.connect(this.ctx.destination);
        this.noiseBuffer = this._createNoiseBuffer(this.ctx);
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    _createNoiseBuffer(ctx) {
      const length = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      // Soft pink-ish noise for realistic breeze & fabric rustles
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.950 * b2 + white * 0.048;
        data[i] = (b0 + b1 + b2 + white * 0.08) * 1.4;
      }
      return buffer;
    }

    setMuted(muted) {
      this.muted = muted;
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(muted ? 0 : 0.52, this.ctx.currentTime, 0.04);
      }
    }

    toggleMute() {
      this.setMuted(!this.muted);
      return this.muted;
    }

    playChime(noteIdx, intensity, flip) {
      const ctx = this.ensureContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      // Gentle polyphony spacing so fast 12-pendulum motion shimmers like a harp
      if (now - this.lastChimeTime < 0.045) return;
      this.lastChimeTime = now;

      const baseFreq = CHIME_FREQS[Math.abs(noteIdx) % CHIME_FREQS.length];
      const gainLevel = (0.045 + intensity * 0.095) * (flip ? 1.15 : 0.85);
      const decay = flip ? 1.55 : 1.05;

      // Fundamental glass sine
      const osc1 = ctx.createOscillator();
      const g1 = ctx.createGain();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(baseFreq, now);
      g1.gain.setValueAtTime(0.0001, now);
      g1.gain.linearRampToValueAtTime(gainLevel, now + 0.007);
      g1.gain.exponentialRampToValueAtTime(0.0001, now + decay);
      osc1.connect(g1);
      g1.connect(this.master);
      osc1.start(now);
      osc1.stop(now + decay + 0.05);

      // Crystal glass bell overtone (~2.76x harmonic)
      const osc2 = ctx.createOscillator();
      const g2 = ctx.createGain();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(baseFreq * 2.756, now);
      g2.gain.setValueAtTime(0.0001, now);
      g2.gain.linearRampToValueAtTime(gainLevel * 0.22, now + 0.004);
      g2.gain.exponentialRampToValueAtTime(0.0001, now + decay * 0.35);
      osc2.connect(g2);
      g2.connect(this.master);
      osc2.start(now);
      osc2.stop(now + decay * 0.4 + 0.05);
    }

    playGrab() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;

      // Soft warm wood-and-glass touch
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(190, now + 0.055);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.11, now + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.08);
    }

    playRelease(height, count) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;

      // Soft release swoosh + twin/rainbow crystal sparkle
      this._playBreeze(0.28, 700 + height * 500, 0.08);
      const chimes = count > 2 ? 4 : 2;
      for (let i = 0; i < chimes; i++) {
        const delay = i * 0.035;
        const freq = CHIME_FREQS[(Math.floor(height * 6) + i * 2) % CHIME_FREQS.length];
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + delay);
        g.gain.setValueAtTime(0.0001, now + delay);
        g.gain.linearRampToValueAtTime(0.075, now + delay + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, now + delay + 0.85);
        osc.connect(g);
        g.connect(this.master);
        osc.start(now + delay);
        osc.stop(now + delay + 0.9);
      }
    }

    playFlick(count) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      this._playBreeze(0.32, 950, 0.11);
      const base = Math.floor(Math.random() * 5);
      this.playChime(base + (count > 2 ? 3 : 0), 0.75, true);
    }

    playRatchet(notch) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;

      // Warm wooden peg ratchet click
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      const pitch = 460 + notch * 24;
      osc.frequency.setValueAtTime(pitch, now);
      osc.frequency.exponentialRampToValueAtTime(pitch * 0.55, now + 0.042);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.11, now + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.06);

      // Tiny eager glass clink from the perched rainbow prisms
      const osc2 = ctx.createOscillator();
      const g2 = ctx.createGain();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(CHIME_FREQS[(notch + 2) % CHIME_FREQS.length], now + 0.025);
      g2.gain.setValueAtTime(0.0001, now + 0.025);
      g2.gain.linearRampToValueAtTime(0.04, now + 0.03);
      g2.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
      osc2.connect(g2);
      g2.connect(this.master);
      osc2.start(now + 0.025);
      osc2.stop(now + 0.32);
    }

    playPerchTap() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      for (let i = 0; i < 3; i++) {
        const delay = i * 0.04;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(CHIME_FREQS[4 + i * 2], now + delay);
        g.gain.setValueAtTime(0.0001, now + delay);
        g.gain.linearRampToValueAtTime(0.065, now + delay + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0001, now + delay + 0.5);
        osc.connect(g);
        g.connect(this.master);
        osc.start(now + delay);
        osc.stop(now + delay + 0.55);
      }
    }

    // THE BIG TRANSFORMATION FOLEY: Latch clack + curtain slide + warm breeze + rainbow crystal cascade!
    playBigTransformation() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;

      // 1. Crisp wooden stopper latch CLACK!
      const clack = ctx.createOscillator();
      const clackG = ctx.createGain();
      clack.type = 'triangle';
      clack.frequency.setValueAtTime(520, now);
      clack.frequency.exponentialRampToValueAtTime(160, now + 0.075);
      clackG.gain.setValueAtTime(0.0001, now);
      clackG.gain.linearRampToValueAtTime(0.24, now + 0.004);
      clackG.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
      clack.connect(clackG);
      clackG.connect(this.master);
      clack.start(now);
      clack.stop(now + 0.11);

      // 2. Sheer curtain rings gliding across brass rod + golden afternoon breeze swell
      this._playBreeze(1.85, 620, 0.19);
      for (let r = 0; r < 6; r++) {
        const t = now + 0.06 + r * 0.065;
        const ring = ctx.createOscillator();
        const rg = ctx.createGain();
        ring.type = 'sine';
        ring.frequency.setValueAtTime(1900 + r * 140, t);
        rg.gain.setValueAtTime(0.0001, t);
        rg.gain.linearRampToValueAtTime(0.032, t + 0.004);
        rg.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
        ring.connect(rg);
        rg.connect(this.master);
        ring.start(t);
        ring.stop(t + 0.15);
      }

      // 3. Sweeping 10-prism sunlit crystal harp glissando as the rainbow fan drops!
      for (let i = 0; i < 10; i++) {
        const t = now + 0.12 + i * 0.075;
        const freq = CHIME_FREQS[i];
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.095, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 2.1);
        osc.connect(g);
        g.connect(this.master);
        osc.start(t);
        osc.stop(t + 2.2);
      }
    }

    playCurtain() {
      this._playBreeze(0.75, 560, 0.13);
    }

    playPlant() {
      this._playBreeze(0.32, 1800, 0.085);
    }

    playSofa() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(135, now);
      osc.frequency.exponentialRampToValueAtTime(58, now + 0.13);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.16, now + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.18);
    }

    playMug() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1640, now);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.085, now + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.38);
    }

    _playBreeze(duration, centerFreq, volume) {
      const ctx = this.ensureContext();
      if (!ctx || !this.noiseBuffer) return;
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(centerFreq * 0.7, now);
      filter.frequency.exponentialRampToValueAtTime(centerFreq * 1.25, now + duration * 0.35);
      filter.frequency.exponentialRampToValueAtTime(centerFreq * 0.6, now + duration);
      filter.Q.value = 1.6;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(volume, now + duration * 0.22);
      g.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      src.connect(filter);
      filter.connect(g);
      g.connect(this.master);
      src.start(now);
      src.stop(now + duration + 0.05);
    }
  }

  global.LivingRoomAudio = LivingRoomAudio;
})(window);
