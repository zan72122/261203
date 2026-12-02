// Procedural Web Audio Foley Engine for Window Desk Optics
(function (global) {
  'use strict';

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.noiseBuf = null;
      this.peelNode = null;
      this.peelGain = null;
      this.peelFilter = null;
    }

    unlock() {
      if (this.muted) return;
      if (!this.ctx) {
        const AC = global.AudioContext || global.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this._buildNoiseBuffer();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }

    setMuted(m) {
      this.muted = !!m;
      if (this.muted) this.stopTapePeel();
    }

    _buildNoiseBuffer() {
      const sr = this.ctx.sampleRate;
      const len = sr * 2;
      const buf = this.ctx.createBuffer(1, len, sr);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        d[i] = Math.random() * 2 - 1;
      }
      this.noiseBuf = buf;
    }

    // Continuous subtle sticky cellophane peel while dragging tape
    startTapePeel() {
      if (this.muted) return;
      this.unlock();
      if (!this.ctx || !this.noiseBuf || this.peelNode) return;
      const now = this.ctx.currentTime;

      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2800, now);
      bp.Q.setValueAtTime(3.2, now);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.032, now + 0.05);

      src.connect(bp);
      bp.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(now);

      this.peelNode = src;
      this.peelFilter = bp;
      this.peelGain = gain;
    }

    updateTapePeel(speedNorm, lengthNorm) {
      if (!this.ctx || !this.peelGain || !this.peelFilter) return;
      const now = this.ctx.currentTime;
      const freq = 2300 + Math.min(1, lengthNorm) * 1900 + Math.min(1, speedNorm) * 1200;
      const amp = 0.006 + Math.min(1, speedNorm) * 0.042;
      this.peelFilter.frequency.setTargetAtTime(freq, now, 0.03);
      this.peelGain.gain.setTargetAtTime(amp, now, 0.03);
    }

    stopTapePeel() {
      if (!this.peelNode || !this.ctx) return;
      const now = this.ctx.currentTime;
      const node = this.peelNode;
      const gain = this.peelGain;
      this.peelNode = null;
      this.peelFilter = null;
      this.peelGain = null;
      try {
        gain.gain.cancelScheduledValues(now);
        gain.gain.setTargetAtTime(0.0001, now, 0.02);
        node.stop(now + 0.09);
      } catch (e) {}
    }

    // Crisp serrated tear + soft pat when tape sticks
    playTapeStick() {
      this.stopTapePeel();
      if (this.muted) return;
      this.unlock();
      if (!this.ctx || !this.noiseBuf) return;
      const now = this.ctx.currentTime;

      // Short snip noise
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(3400, now);
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.09, now);
      ng.gain.exponentialRampToValueAtTime(0.0008, now + 0.065);
      src.connect(hp);
      hp.connect(ng);
      ng.connect(this.ctx.destination);
      src.start(now);
      src.stop(now + 0.08);

      // Gentle soft tap on glass
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(280, now + 0.03);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.09);
      const og = this.ctx.createGain();
      og.gain.setValueAtTime(0.0001, now);
      og.gain.linearRampToValueAtTime(0.055, now + 0.035);
      og.gain.exponentialRampToValueAtTime(0.0005, now + 0.11);
      osc.connect(og);
      og.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.12);
    }

    // Tactile clear object sound: 0=spoon, 1=lid, 2=mica, 3=origami
    playObjectTouch(objIndex, isRotate) {
      if (this.muted) return;
      this.unlock();
      if (!this.ctx) return;
      const now = this.ctx.currentTime;

      if (objIndex === 2) {
        // Delicate crystalline mica glass chime
        const freqs = isRotate ? [1046.5, 1568.0] : [880.0, 1318.5];
        freqs.forEach((f, idx) => {
          const osc = this.ctx.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(f, now + idx * 0.02);
          const g = this.ctx.createGain();
          g.gain.setValueAtTime(0.0001, now + idx * 0.02);
          g.gain.linearRampToValueAtTime(0.045 / (idx + 1), now + idx * 0.02 + 0.01);
          g.gain.exponentialRampToValueAtTime(0.0004, now + 0.36);
          osc.connect(g);
          g.connect(this.ctx.destination);
          osc.start(now + idx * 0.02);
          osc.stop(now + 0.4);
        });
      } else if (objIndex === 3 && this.noiseBuf) {
        // Crisp cellophane origami crinkle
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuf;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(isRotate ? 4400 : 3800, now);
        bp.Q.setValueAtTime(2.0, now);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.07, now + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0006, now + 0.12);
        src.connect(bp);
        bp.connect(g);
        g.connect(this.ctx.destination);
        src.start(now);
        src.stop(now + 0.13);
      } else {
        // Light acrylic / polystyrene clink (spoon / cup lid)
        const base = objIndex === 0 ? 640 : 490;
        const osc = this.ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(isRotate ? base * 1.18 : base, now);
        osc.frequency.exponentialRampToValueAtTime(base * 0.65, now + 0.085);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.06, now);
        g.gain.exponentialRampToValueAtTime(0.0006, now + 0.095);
        osc.connect(g);
        g.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.11);
      }
    }

    // Optical polarizer rotation shimmer + soft brass detent
    playPolarizerTick(angleRad) {
      if (this.muted) return;
      this.unlock();
      if (!this.ctx) return;
      const now = this.ctx.currentTime;

      // Smooth pentatonic shimmer mapped to polarization angle
      const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
      const norm = ((angleRad % Math.PI) + Math.PI) % Math.PI;
      const idx = Math.floor((norm / Math.PI) * scale.length) % scale.length;
      const freq = scale[idx];

      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.032, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0004, now + 0.28);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.3);
    }

    // Curtain breeze whoosh + giant wooden polarizing lid closing + crystalline reveal chord!
    playBigTransformation() {
      if (this.muted) return;
      this.unlock();
      if (!this.ctx) return;
      const now = this.ctx.currentTime;

      // 1) Soft linen curtain glide whoosh (0.0s - 1.3s)
      if (this.noiseBuf) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuf;
        const lp = this.ctx.createBiquadFilter();
        lp.type = 'bandpass';
        lp.frequency.setValueAtTime(420, now);
        lp.frequency.linearRampToValueAtTime(980, now + 0.65);
        lp.frequency.linearRampToValueAtTime(340, now + 1.35);
        lp.Q.setValueAtTime(1.1, now);
        const ng = this.ctx.createGain();
        ng.gain.setValueAtTime(0.001, now);
        ng.gain.linearRampToValueAtTime(0.048, now + 0.45);
        ng.gain.exponentialRampToValueAtTime(0.0005, now + 1.45);
        src.connect(lp);
        lp.connect(ng);
        ng.connect(this.ctx.destination);
        src.start(now);
        src.stop(now + 1.5);
      }

      // 2) Warm resonant wooden lid thump as the giant polarizing frame lands (~1.25s)
      const thumpT = now + 1.22;
      const sub = this.ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(165, thumpT);
      sub.frequency.exponentialRampToValueAtTime(58, thumpT + 0.16);
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.0001, thumpT);
      sg.gain.linearRampToValueAtTime(0.14, thumpT + 0.012);
      sg.gain.exponentialRampToValueAtTime(0.0005, thumpT + 0.24);
      sub.connect(sg);
      sg.connect(this.ctx.destination);
      sub.start(thumpT);
      sub.stop(thumpT + 0.26);

      // 3) Luminous sunlit glass wind-chime chord right as full rainbow illuminates (~1.26s)
      const chord = [523.25, 659.25, 783.99, 987.77, 1318.51];
      chord.forEach((f, i) => {
        const t0 = thumpT + 0.04 + i * 0.075;
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, t0);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(0.046, t0 + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0003, t0 + 1.45);
        osc.connect(g);
        g.connect(this.ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 1.55);
      });
    }

    playLidOpen() {
      if (this.muted) return;
      this.unlock();
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(190, now);
      osc.frequency.exponentialRampToValueAtTime(360, now + 0.15);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.055, now);
      g.gain.exponentialRampToValueAtTime(0.0005, now + 0.18);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.2);
    }

    playUndo() {
      if (this.muted) return;
      this.unlock();
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(480, now);
      osc.frequency.exponentialRampToValueAtTime(320, now + 0.09);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.04, now);
      g.gain.exponentialRampToValueAtTime(0.0005, now + 0.1);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.11);
    }
  }

  global.SoundEngine = SoundEngine;
})(window);
