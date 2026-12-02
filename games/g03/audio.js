(() => {
  'use strict';

  class ParkAudio {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.unlocked = false;
      this.masterGain = null;
      this.noiseBuffer = null;
      this.windGain = null;
      this.windFilter = null;
      this.chimeScale = [261.63, 293.66, 329.63, 392.00, 440.00, 523.25, 587.33, 659.25];
    }

    unlock() {
      if (this.unlocked && this.ctx) {
        if (this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        return;
      }
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;

      try {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : 0.72;
        this.masterGain.connect(this.ctx.destination);

        // Pre-build 2-second soft pink-ish noise buffer for breeze, whoosh, and petal rustle
        const sampleRate = this.ctx.sampleRate;
        const length = sampleRate * 2;
        this.noiseBuffer = this.ctx.createBuffer(1, length, sampleRate);
        const data = this.noiseBuffer.getChannelData(0);
        let b0 = 0, b1 = 0, b2 = 0;
        for (let i = 0; i < length; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.997 * b0 + white * 0.029;
          b1 = 0.985 * b1 + white * 0.032;
          b2 = 0.950 * b2 + white * 0.048;
          data[i] = (b0 + b1 + b2 + white * 0.015) * 1.4;
        }

        // Gentle spring park breeze ambience
        const windSrc = this.ctx.createBufferSource();
        windSrc.buffer = this.noiseBuffer;
        windSrc.loop = true;

        this.windFilter = this.ctx.createBiquadFilter();
        this.windFilter.type = 'bandpass';
        this.windFilter.frequency.value = 340;
        this.windFilter.Q.value = 0.9;

        this.windGain = this.ctx.createGain();
        this.windGain.gain.value = 0.032;

        windSrc.connect(this.windFilter);
        this.windFilter.connect(this.windGain);
        this.windGain.connect(this.masterGain);
        windSrc.start();

        if (this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        this.unlocked = true;
      } catch (_) {
        // Ignore audio init errors gracefully
      }
    }

    setMuted(flag) {
      this.muted = !!flag;
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.72, this.ctx.currentTime, 0.04);
      }
    }

    toggleMute() {
      this.setMuted(!this.muted);
      return this.muted;
    }

    handleEvents(events, physics) {
      if (!this.unlocked || !this.ctx || this.muted) return;
      const now = this.ctx.currentTime;

      // Modulate breeze subtly with swing speed and blizzard intensity
      if (this.windGain && this.windFilter) {
        const swingSpeed = Math.abs(physics.swing.omega);
        const blizzardBoost = physics.phase === 'blizzard' ? 0.22 : (physics.phase === 'carpeted' ? 0.04 : 0);
        const targetWind = Math.min(0.32, 0.028 + swingSpeed * 0.018 + blizzardBoost);
        const targetFreq = 320 + swingSpeed * 110 + (physics.phase === 'blizzard' ? 540 : 0);
        this.windGain.gain.setTargetAtTime(targetWind, now, 0.12);
        this.windFilter.frequency.setTargetAtTime(targetFreq, now, 0.14);
      }

      for (const ev of events) {
        if (ev.type === 'branch_tap' || ev.type === 'branch_release') {
          this._playBranchWood(ev.goodPhase, ev.amplitude || 0.2, ev.depth || 0.25);
        } else if (ev.type === 'branch_grab') {
          this._playSoftCreak(0.08);
        } else if (ev.type === 'bottom_cross') {
          this._playSwingWhoosh(ev.speed);
          if (ev.resonant || ev.peakAngle > 0.65) {
            this._playResonantMarimba(ev.peakAngle, ev.resonant);
          }
        } else if (ev.type === 'bird_chirp') {
          this._playSparrowChirp(ev.pitch || 1.0);
        } else if (ev.type === 'blizzard_start') {
          this._playBlizzardCascade();
        }
      }
    }

    _playBranchWood(goodPhase, amplitude, depth) {
      const ctx = this.ctx;
      const now = ctx.currentTime;

      // Low woody spring thump / elastic flex
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const baseFreq = goodPhase ? 128 : 96;
      osc.frequency.setValueAtTime(baseFreq * 1.12, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.68, now + 0.16);

      const amp = Math.min(0.26, 0.12 + depth * 0.22);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(amp, now + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.24);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.26);

      // Soft blossom-leaf rustle burst
      if (this.noiseBuffer) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const filt = ctx.createBiquadFilter();
        filt.type = 'highpass';
        filt.frequency.value = 1400;
        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.001, now);
        nGain.gain.linearRampToValueAtTime(goodPhase ? 0.09 : 0.045, now + 0.02);
        nGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.22);
        src.connect(filt);
        filt.connect(nGain);
        nGain.connect(this.masterGain);
        src.start(now, Math.random() * 0.8, 0.25);
      }

      // Warm organic wood-chime harmonic when pumping in phase!
      if (goodPhase) {
        const idx = Math.min(this.chimeScale.length - 1, Math.floor((amplitude / 1.85) * (this.chimeScale.length - 1)));
        const freq = this.chimeScale[idx];
        const chime = ctx.createOscillator();
        const cGain = ctx.createGain();
        chime.type = 'sine';
        chime.frequency.setValueAtTime(freq, now);
        cGain.gain.setValueAtTime(0.001, now);
        cGain.gain.linearRampToValueAtTime(0.11, now + 0.012);
        cGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.45);
        chime.connect(cGain);
        cGain.connect(this.masterGain);
        chime.start(now);
        chime.stop(now + 0.48);
      }
    }

    _playSoftCreak(vol) {
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(175, now);
      osc.frequency.linearRampToValueAtTime(142, now + 0.14);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(vol, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.16);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.18);
    }

    _playSwingWhoosh(speedNorm) {
      if (!this.noiseBuffer || speedNorm < 0.08) return;
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filt = ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.setValueAtTime(240 + speedNorm * 480, now);
      filt.frequency.exponentialRampToValueAtTime(160 + speedNorm * 220, now + 0.36);
      filt.Q.value = 1.4;

      const gain = ctx.createGain();
      const peak = Math.min(0.24, 0.03 + speedNorm * 0.18);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(peak, now + 0.07);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.38);

      src.connect(filt);
      filt.connect(gain);
      gain.connect(this.masterGain);
      src.start(now, Math.random() * 0.9, 0.42);
    }

    _playResonantMarimba(peakAngle, isResonant) {
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const idx = Math.min(this.chimeScale.length - 1, Math.floor((peakAngle / 1.9) * this.chimeScale.length));
      const freq = this.chimeScale[idx] * (isResonant ? 2.0 : 1.0);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      const peak = isResonant ? 0.085 : 0.04;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(peak, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.55);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.58);
    }

    _playSparrowChirp(pitch) {
      const ctx = this.ctx;
      const now = ctx.currentTime;
      // Realistic double-chirp "chui-chui!"
      for (let i = 0; i < 2; i++) {
        const t0 = now + i * 0.11;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        const f1 = 2900 * pitch;
        const f2 = 3850 * pitch;
        osc.frequency.setValueAtTime(f1, t0);
        osc.frequency.exponentialRampToValueAtTime(f2, t0 + 0.045);
        osc.frequency.exponentialRampToValueAtTime(f1 * 0.92, t0 + 0.085);

        gain.gain.setValueAtTime(0.0008, t0);
        gain.gain.linearRampToValueAtTime(0.055, t0 + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.09);

        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(t0);
        osc.stop(t0 + 0.1);
      }
    }

    _playBlizzardCascade() {
      const ctx = this.ctx;
      const now = ctx.currentTime;

      // Lush sweeping blossom-wind swell
      if (this.noiseBuffer) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        src.loop = true;
        const filt = ctx.createBiquadFilter();
        filt.type = 'bandpass';
        filt.frequency.setValueAtTime(420, now);
        filt.frequency.exponentialRampToValueAtTime(1650, now + 1.2);
        filt.frequency.exponentialRampToValueAtTime(520, now + 4.8);
        filt.Q.value = 0.7;

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.28, now + 0.75);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 5.2);

        src.connect(filt);
        filt.connect(gain);
        gain.connect(this.masterGain);
        src.start(now);
        src.stop(now + 5.4);
      }

      // Shimmering pentatonic blossom-bell cascade
      const notes = [392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.5];
      notes.forEach((freq, idx) => {
        const t = now + idx * 0.13 + Math.random() * 0.04;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.0008, t);
        g.gain.linearRampToValueAtTime(0.085, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0006, t + 1.4);
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(t);
        osc.stop(t + 1.45);
      });
    }
  }

  window.ParkAudio = ParkAudio;
})();
