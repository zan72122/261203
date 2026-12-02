(function () {
  'use strict';

  class G06Audio {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.noiseBuffer = null;
      this.muted = false;
      this.unlocked = false;

      // Continuous swirl sound node
      this.swirlGain = null;
      this.swirlFilter = null;
      this.swirlTarget = 0;

      // Continuous pour sound node
      this.pourGain = null;
      this.pourFilter = null;
      this.pourActive = false;

      this._lastIceSound = 0;
      this._lastClinkSound = 0;
    }

    unlock() {
      if (this.unlocked && this.ctx) {
        if (this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.72;
        this.master.connect(this.ctx.destination);

        // Create 2-second pink/white noise buffer for water & steam
        const len = this.ctx.sampleRate * 2;
        this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = this.noiseBuffer.getChannelData(0);
        let b0 = 0, b1 = 0, b2 = 0;
        for (let i = 0; i < len; i++) {
          const w = Math.random() * 2 - 1;
          b0 = 0.997 * b0 + w * 0.029;
          b1 = 0.985 * b1 + w * 0.032;
          b2 = 0.950 * b2 + w * 0.048;
          data[i] = (b0 + b1 + b2 + w * 0.18) * 1.1;
        }

        this._setupContinuousNodes();
        this.unlocked = true;
        if (this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
      } catch (e) {
        // Ignore audio errors on restricted environments
      }
    }

    _setupContinuousNodes() {
      if (!this.ctx || !this.noiseBuffer) return;

      // Water swirl loop
      const swirlSrc = this.ctx.createBufferSource();
      swirlSrc.buffer = this.noiseBuffer;
      swirlSrc.loop = true;

      this.swirlFilter = this.ctx.createBiquadFilter();
      this.swirlFilter.type = 'bandpass';
      this.swirlFilter.frequency.value = 520;
      this.swirlFilter.Q.value = 1.6;

      this.swirlGain = this.ctx.createGain();
      this.swirlGain.gain.value = 0;

      swirlSrc.connect(this.swirlFilter);
      this.swirlFilter.connect(this.swirlGain);
      this.swirlGain.connect(this.master);
      swirlSrc.start();

      // Hot water pour loop
      const pourSrc = this.ctx.createBufferSource();
      pourSrc.buffer = this.noiseBuffer;
      pourSrc.loop = true;

      this.pourFilter = this.ctx.createBiquadFilter();
      this.pourFilter.type = 'bandpass';
      this.pourFilter.frequency.value = 950;
      this.pourFilter.Q.value = 0.9;

      const pourLow = this.ctx.createBiquadFilter();
      pourLow.type = 'lowshelf';
      pourLow.frequency.value = 320;
      pourLow.gain.value = 5;

      this.pourGain = this.ctx.createGain();
      this.pourGain.gain.value = 0;

      pourSrc.connect(this.pourFilter);
      this.pourFilter.connect(pourLow);
      pourLow.connect(this.pourGain);
      this.pourGain.connect(this.master);
      pourSrc.start();
    }

    setMuted(muted) {
      this.muted = !!muted;
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(this.muted ? 0 : 0.72, this.ctx.currentTime, 0.04);
      }
    }

    toggleMute() {
      this.setMuted(!this.muted);
      return this.muted;
    }

    playPlop(species = 0, isHot = false) {
      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;

      // Water droplet bubble pitch rise
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const base = species === 0 ? 340 : species === 1 ? 410 : 480;
      const jitter = (Math.random() - 0.5) * 35;

      osc.type = 'sine';
      osc.frequency.setValueAtTime(base * 0.72 + jitter, t);
      osc.frequency.exponentialRampToValueAtTime(base * (isHot ? 1.75 : 1.48) + jitter, t + 0.085);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.22, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);

      osc.connect(gain);
      gain.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.16);

      // Crystalline sugar tink
      const tink = this.ctx.createOscillator();
      const tGain = this.ctx.createGain();
      tink.type = 'triangle';
      tink.frequency.setValueAtTime(1650 + species * 280 + Math.random() * 200, t);
      tGain.gain.setValueAtTime(0.001, t);
      tGain.gain.linearRampToValueAtTime(0.05, t + 0.005);
      tGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.075);

      tink.connect(tGain);
      tGain.connect(this.master);
      tink.start(t);
      tink.stop(t + 0.09);

      // Extra fizzy sizzle if dropped into hot water!
      if (isHot && this.noiseBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 2600;
        const nGain = this.ctx.createGain();
        nGain.gain.setValueAtTime(0.001, t);
        nGain.gain.linearRampToValueAtTime(0.09, t + 0.03);
        nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
        src.connect(hp);
        hp.connect(nGain);
        nGain.connect(this.master);
        src.start(t, Math.random());
        src.stop(t + 0.38);
      }
    }

    playIceCrack(intensity = 0.6) {
      if (!this.ctx || this.muted) return;
      const now = performance.now();
      if (now - this._lastIceSound < 110) return;
      this._lastIceSound = now;

      const t = this.ctx.currentTime;
      const freqs = [2200, 3150, 4400];
      freqs.forEach((f, idx) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f + (Math.random() - 0.5) * 320, t + idx * 0.012);
        osc.frequency.exponentialRampToValueAtTime(f * 0.78, t + 0.09 + idx * 0.015);
        g.gain.setValueAtTime(0.001, t + idx * 0.012);
        g.gain.linearRampToValueAtTime(0.075 * intensity / (idx + 1), t + idx * 0.012 + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0008, t + 0.13 + idx * 0.02);
        osc.connect(g);
        g.connect(this.master);
        osc.start(t + idx * 0.012);
        osc.stop(t + 0.18);
      });
    }

    playGlassClink(pitch = 1.0) {
      if (!this.ctx || this.muted) return;
      const now = performance.now();
      if (now - this._lastClinkSound < 160) return;
      this._lastClinkSound = now;

      const t = this.ctx.currentTime;
      const base = 1480 * pitch;
      [1, 2.32].forEach((mult, i) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(base * mult, t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(i === 0 ? 0.08 : 0.03, t + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0006, t + (i === 0 ? 0.34 : 0.16));
        osc.connect(g);
        g.connect(this.master);
        osc.start(t);
        osc.stop(t + 0.38);
      });
    }

    playTeapotNudge() {
      if (!this.ctx || this.muted) return;
      this.playGlassClink(0.86 + Math.random() * 0.14);
      // Soft steam puff
      if (this.noiseBuffer) {
        const t = this.ctx.currentTime;
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1850;
        bp.Q.value = 1.2;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.07, t + 0.04);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
        src.connect(bp);
        bp.connect(g);
        g.connect(this.master);
        src.start(t, Math.random());
        src.stop(t + 0.3);
      }
    }

    playPourStartChime() {
      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      // Warm soft resonant glass harmonic
      [523.25, 659.25, 783.99].forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t + i * 0.09);
        g.gain.setValueAtTime(0.001, t + i * 0.09);
        g.gain.linearRampToValueAtTime(0.045, t + i * 0.09 + 0.08);
        g.gain.exponentialRampToValueAtTime(0.0008, t + i * 0.09 + 1.1);
        osc.connect(g);
        g.connect(this.master);
        osc.start(t + i * 0.09);
        osc.stop(t + i * 0.09 + 1.15);
      });
    }

    updateSwirl(speedNorm) {
      if (!this.ctx || !this.swirlGain || this.muted) return;
      const t = this.ctx.currentTime;
      const clamped = Math.min(1, Math.max(0, speedNorm));
      this.swirlGain.gain.setTargetAtTime(clamped * 0.14, t, 0.06);
      this.swirlFilter.frequency.setTargetAtTime(340 + clamped * 680, t, 0.08);
    }

    updatePour(active, progress) {
      if (!this.ctx || !this.pourGain) return;
      const t = this.ctx.currentTime;
      if (active && !this.muted) {
        // Pour pitch gently rises as hot water fills and warms the dish
        const freq = 680 + progress * 480 + Math.sin(t * 7.3) * 90;
        this.pourFilter.frequency.setTargetAtTime(freq, t, 0.07);
        this.pourGain.gain.setTargetAtTime(0.26, t, 0.12);
        // Occasional warm bubble bloop during pour
        if (Math.random() < 0.12) {
          this._playPourBubble();
        }
      } else {
        this.pourGain.gain.setTargetAtTime(0, t, 0.18);
      }
    }

    _playPourBubble() {
      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const f = 360 + Math.random() * 420;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f * 0.85, t);
      osc.frequency.exponentialRampToValueAtTime(f * 1.45, t + 0.055);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.055, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.075);
      osc.connect(g);
      g.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.085);
    }
  }

  window.G06Audio = G06Audio;
})();
