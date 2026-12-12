const CAFE_PROGRESSION = [
  // Fmaj7: F3, A3, C4, E4 + pentatonic top notes
  { chord: [174.61, 220.0, 261.63, 329.63], bells: [523.25, 659.25, 698.46, 880.0] },
  // Em7: E3, G3, B3, D4
  { chord: [164.81, 196.0, 246.94, 293.66], bells: [587.33, 659.25, 783.99, 987.77] },
  // Dm9: D3, F3, C4, E4
  { chord: [146.83, 174.61, 261.63, 329.63], bells: [523.25, 587.33, 698.46, 880.0] },
  // Cmaj9: C3, E3, G3, D4
  { chord: [130.81, 164.81, 196.0, 293.66], bells: [523.25, 659.25, 783.99, 1046.5] },
  // Bbmaj7: Bb2, D3, F3, A3
  { chord: [116.54, 146.83, 174.61, 220.0], bells: [587.33, 698.46, 880.0, 1046.5] },
  // Am7: A2, E3, G3, C4
  { chord: [110.0, 164.81, 196.0, 261.63], bells: [523.25, 659.25, 783.99, 880.0] },
  // Gm9: G2, D3, F3, A3
  { chord: [98.0, 146.83, 174.61, 220.0], bells: [587.33, 698.46, 783.99, 1174.66] },
  // C9sus/C9: C3, G3, Bb3, D4
  { chord: [130.81, 196.0, 233.08, 293.66], bells: [523.25, 587.33, 783.99, 1046.5] }
];

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.compressor = null;
    this.masterGain = null;
    this.sfxGain = null;
    this.bgmGain = null;
    this.delayNode = null;
    this.muted = false;
    this._ready = false;

    this._noiseBuf = null;
    this._pourNodes = null;
    this._stirNodes = null;

    this._bgmTimer = null;
    this._bgmStep = 0;
    this._bgmNextTime = 0;
    this._onVisibilityChange = null;

    this._lastImpactMs = 0;
    this._lastPopMs = 0;
    this._lastClinkMs = 0;
    this._lastShakeMs = 0;
    this._lastPourDropMs = 0;
  }

  isMuted() {
    return this.muted;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0.0 : 0.92, this.ctx.currentTime, 0.04);
      if (!this.muted) {
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        this._bgmNextTime = Math.max(this._bgmNextTime, this.ctx.currentTime + 0.06);
      }
    }
  }

  toggleMuted() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  unlock() {
    if (typeof window === 'undefined') return false;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;

    try {
      if (!this.ctx) {
        this.ctx = new AudioCtx();
        this._initGraph();
        this._ready = true;
      }
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      this._startBgmLoop();
      return true;
    } catch {
      return false;
    }
  }

  _canSchedule() {
    if (!this._ready || !this.ctx || this.muted) return false;
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return true;
  }

  _createNoiseBuffer(seconds = 2.5) {
    const sampleRate = this.ctx.sampleRate;
    const len = Math.floor(sampleRate * seconds);
    const buf = this.ctx.createBuffer(1, len, sampleRate);
    const data = buf.getChannelData(0);

    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let peak = 0.0001;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.9965 * b0 + white * 0.035;
      b1 = 0.982 * b1 + white * 0.045;
      b2 = 0.935 * b2 + white * 0.068;
      const sample = b0 + b1 + b2 + white * 0.14;
      data[i] = sample;
      const a = Math.abs(sample);
      if (a > peak) peak = a;
    }

    const norm = 0.95 / peak;
    for (let i = 0; i < len; i++) {
      data[i] *= norm;
    }
    return buf;
  }

  _initGraph() {
    this.compressor = this.ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -10;
    this.compressor.knee.value = 12;
    this.compressor.ratio.value = 4;
    this.compressor.attack.value = 0.004;
    this.compressor.release.value = 0.16;
    this.compressor.connect(this.ctx.destination);

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0.0 : 0.92;
    this.masterGain.connect(this.compressor);

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 1.0;
    this.sfxGain.connect(this.masterGain);

    this.bgmGain = this.ctx.createGain();
    this.bgmGain.gain.value = 0.26;
    this.bgmGain.connect(this.masterGain);

    // Warm tape-like echo bus shared by relaxing BGM & celebration chimes
    this.delayNode = this.ctx.createDelay(1.0);
    this.delayNode.delayTime.value = 0.34;
    const delayFilter = this.ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.value = 1800;
    const delayFeedback = this.ctx.createGain();
    delayFeedback.gain.value = 0.28;
    const delayWet = this.ctx.createGain();
    delayWet.gain.value = 0.24;

    this.delayNode.connect(delayFilter);
    delayFilter.connect(delayFeedback);
    delayFeedback.connect(this.delayNode);
    delayFilter.connect(delayWet);
    delayWet.connect(this.masterGain);
    this.bgmGain.connect(this.delayNode);

    this._noiseBuf = this._createNoiseBuffer(2.5);
    this._initContinuousLoops();

    this._onVisibilityChange = () => {
      if (!this.ctx) return;
      if (document.hidden && this.ctx.state === 'running') {
        this.ctx.suspend().catch(() => {});
      } else if (!document.hidden && !this.muted && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
        this._bgmNextTime = this.ctx.currentTime + 0.08;
      }
    };
    document.addEventListener('visibilitychange', this._onVisibilityChange);
  }

  _initContinuousLoops() {
    // 1. Dual-band Pour Stream (warm body + sparkling upper trickle)
    const pourSrc = this.ctx.createBufferSource();
    pourSrc.buffer = this._noiseBuf;
    pourSrc.loop = true;

    const mainFilter = this.ctx.createBiquadFilter();
    mainFilter.type = 'bandpass';
    mainFilter.frequency.value = 620;
    mainFilter.Q.value = 1.4;

    const sparkleFilter = this.ctx.createBiquadFilter();
    sparkleFilter.type = 'bandpass';
    sparkleFilter.frequency.value = 2150;
    sparkleFilter.Q.value = 1.1;

    const mainGain = this.ctx.createGain();
    mainGain.gain.value = 0.0;
    const sparkleGain = this.ctx.createGain();
    sparkleGain.gain.value = 0.0;

    pourSrc.connect(mainFilter);
    mainFilter.connect(mainGain);
    mainGain.connect(this.sfxGain);

    pourSrc.connect(sparkleFilter);
    sparkleFilter.connect(sparkleGain);
    sparkleGain.connect(this.sfxGain);

    pourSrc.start();
    this._pourNodes = { mainFilter, mainGain, sparkleFilter, sparkleGain };

    // 2. Continuous Stir Swirl Loop (dedicated solely to glass rod stirring)
    const stirSrc = this.ctx.createBufferSource();
    stirSrc.buffer = this._noiseBuf;
    stirSrc.loop = true;

    const stirFilter = this.ctx.createBiquadFilter();
    stirFilter.type = 'bandpass';
    stirFilter.frequency.value = 380;
    stirFilter.Q.value = 1.2;

    const stirGain = this.ctx.createGain();
    stirGain.gain.value = 0.0;

    stirSrc.connect(stirFilter);
    stirFilter.connect(stirGain);
    stirGain.connect(this.sfxGain);
    stirSrc.start();
    this._stirNodes = { filter: stirFilter, gain: stirGain };
  }

  _startBgmLoop() {
    if (this._bgmTimer || !this.ctx) return;
    this._bgmNextTime = this.ctx.currentTime + 0.06;

    const tick = () => {
      if (!this.ctx || !this._ready || this.muted || document.hidden) return;
      if (this.ctx.state !== 'running') return;

      const horizon = this.ctx.currentTime + 0.65;
      while (this._bgmNextTime < horizon) {
        this._scheduleBgmBeat(this._bgmStep, this._bgmNextTime);
        this._bgmStep += 1;
        this._bgmNextTime += 0.45;
      }
    };

    tick();
    this._bgmTimer = setInterval(tick, 220);
  }

  _scheduleBgmBeat(step, t) {
    const barIdx = Math.floor(step / 4) % CAFE_PROGRESSION.length;
    const beatInBar = step % 4;
    const harmony = CAFE_PROGRESSION[barIdx];

    if (beatInBar === 0) {
      // Soft Rhodes electric-piano pad voicing
      harmony.chord.forEach((freq, idx) => {
        const noteStart = t + idx * 0.028;
        const osc = this.ctx.createOscillator();
        const overtone = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, noteStart);
        overtone.type = 'triangle';
        overtone.frequency.setValueAtTime(freq * 2, noteStart);

        const overGain = this.ctx.createGain();
        overGain.gain.value = 0.16;

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1150, noteStart);

        const amp = idx === 0 ? 0.17 : 0.115;
        gain.gain.setValueAtTime(0.0001, noteStart);
        gain.gain.linearRampToValueAtTime(amp, noteStart + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.0001, noteStart + 1.75);

        osc.connect(filter);
        overtone.connect(overGain);
        overGain.connect(filter);
        filter.connect(gain);
        gain.connect(this.bgmGain);

        osc.start(noteStart);
        overtone.start(noteStart);
        osc.stop(noteStart + 1.80);
        overtone.stop(noteStart + 1.80);
      });
    }

    // Gentle sparse music-box melody notes on selected beats
    const playBell = beatInBar === 1 || beatInBar === 3 || (beatInBar === 2 && barIdx % 2 === 1);
    if (playBell && Math.random() < 0.78) {
      const bellFreq = harmony.bells[Math.floor(Math.random() * harmony.bells.length)];
      const humanDelay = (Math.random() - 0.5) * 0.018;
      const bellStart = Math.max(this.ctx.currentTime + 0.01, t + humanDelay);

      const { osc, gain } = this._createTone();
      osc.frequency.setValueAtTime(bellFreq, bellStart);
      const peak = 0.075 + Math.random() * 0.045;
      this._scheduleTone(osc, gain, {
        time: bellStart, peak, attack: 0.012, decay: 0.85,
        stop: bellStart + 0.90, output: this.bgmGain
      });
    }
  }

  _createTone(type = 'sine') {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    return { osc, gain };
  }

  _scheduleTone(osc, gain, { time, peak, attack, decay, stop, output = this.sfxGain, delay = null }) {
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(peak, time + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + decay);
    osc.connect(gain);
    gain.connect(output);
    if (delay) gain.connect(delay);
    osc.start(time);
    osc.stop(stop);
  }

  _playWaterDroplet(freqStart, freqEnd, peak = 0.18, dur = 0.085) {
    const now = this.ctx.currentTime;
    const { osc, gain } = this._createTone();
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(freqEnd, now + dur * 0.75);
    this._scheduleTone(osc, gain, {
      time: now, peak, attack: 0.008, decay: dur, stop: now + dur + 0.015
    });
  }

  _playNoiseBurst({ startFreq, peakFreq, endFreq, q = 1.3, peakGain = 0.35, duration = 0.24 }) {
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuf;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = q;
    filter.frequency.setValueAtTime(startFreq, now);
    if (peakFreq) {
      filter.frequency.exponentialRampToValueAtTime(peakFreq, now + duration * 0.35);
    }
    if (endFreq) {
      filter.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
    }

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peakGain, now + Math.min(0.03, duration * 0.22));
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);

    src.start(now, Math.random() * 1.4, duration + 0.04);
  }

  _playGlassPing(freq, volume = 0.22, duration = 0.18) {
    if (!this._canSchedule()) return;
    const now = this.ctx.currentTime;
    const { osc, gain } = this._createTone();
    osc.frequency.setValueAtTime(freq, now);
    this._scheduleTone(osc, gain, {
      time: now, peak: volume, attack: 0.004, decay: duration, stop: now + duration + 0.02
    });
  }

  updatePour(isPouring, fillFrac = 0, creaminess = 0.2) {
    if (!this._ready || !this._pourNodes || !this.ctx) return;
    const now = this.ctx.currentTime;
    const { mainFilter, mainGain, sparkleFilter, sparkleGain } = this._pourNodes;

    if (isPouring && !this.muted) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      const pitchShift = creaminess > 0.6 ? 0.85 : 1.05;
      const bodyFreq = (520 + fillFrac * 560) * pitchShift;
      const topFreq = (1900 + fillFrac * 780) * pitchShift;
      mainFilter.frequency.setTargetAtTime(bodyFreq, now, 0.05);
      sparkleFilter.frequency.setTargetAtTime(topFreq, now, 0.05);
      mainGain.gain.setTargetAtTime(0.56, now, 0.04);
      sparkleGain.gain.setTargetAtTime(0.22, now, 0.04);

      const ms = performance.now();
      if (ms - this._lastPourDropMs > 85 + Math.random() * 35) {
        this._lastPourDropMs = ms;
        const dropF = (480 + fillFrac * 380 + Math.random() * 190) * pitchShift;
        this._playWaterDroplet(dropF, dropF * 1.45, 0.18, 0.075);
      }
    } else {
      mainGain.gain.setTargetAtTime(0.0, now, 0.07);
      sparkleGain.gain.setTargetAtTime(0.0, now, 0.06);
    }
  }

  updateStir(stirSpeed = 0, hasLiquid = true) {
    if (!this._ready || !this._stirNodes || !this.ctx) return;
    const now = this.ctx.currentTime;
    const { filter, gain } = this._stirNodes;
    const speedMag = Math.min(8.0, Math.abs(stirSpeed));
    if (speedMag > 0.35 && hasLiquid && !this.muted) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      const norm = Math.min(1.0, (speedMag - 0.35) / 5.5);
      filter.frequency.setTargetAtTime(320 + norm * 460, now, 0.06);
      gain.gain.setTargetAtTime(norm * 0.38, now, 0.05);
      const ms = performance.now();
      if (norm > 0.45 && ms - this._lastClinkMs > 260) {
        this._lastClinkMs = ms;
        this._playGlassPing(1850 + Math.random() * 550, 0.18, 0.16);
      }
    } else {
      gain.gain.setTargetAtTime(0.0, now, 0.08);
    }
  }

  playToppingSplash(type, hasLiquid = true) {
    if (!this._canSchedule()) return;
    const ms = performance.now();
    if (ms - this._lastImpactMs < 45) return;
    this._lastImpactMs = ms;

    if (!hasLiquid || type === 'ice') {
      const f1 = type === 'ice' ? 2150 + Math.random() * 360 : 1280 + Math.random() * 260;
      this._playGlassPing(f1, 0.26, 0.20);
      this._playGlassPing(f1 * 1.68, 0.14, 0.14);
    }

    if (hasLiquid) {
      const isSoftQ = ['pudding', 'jelly', 'boba', 'shiratama', 'cream_puff'].includes(type);
      const startF = isSoftQ ? 185 + Math.random() * 45 : 250 + Math.random() * 75;
      this._playWaterDroplet(startF, startF * 2.08, 0.34, 0.135);
      this._playNoiseBurst({
        startFreq: 1650, endFreq: 950, q: 1.4, peakGain: 0.24, duration: 0.068
      });
    }
  }

  playPopCrackle() {
    if (!this._canSchedule()) return;
    const ms = performance.now();
    if (ms - this._lastPopMs < 65) return;
    this._lastPopMs = ms;

    const now = this.ctx.currentTime;
    const { osc, gain } = this._createTone('triangle');
    const f = 2800 + Math.random() * 2600;
    osc.frequency.setValueAtTime(f, now);
    osc.frequency.exponentialRampToValueAtTime(f * 0.42, now + 0.018);
    this._scheduleTone(osc, gain, {
      time: now, peak: 0.22, attack: 0.002, decay: 0.022, stop: now + 0.026
    });
  }

  playShake() {
    if (!this._canSchedule()) return;
    const ms = performance.now();
    if (ms - this._lastShakeMs < 200) return;
    this._lastShakeMs = ms;

    this._playNoiseBurst({
      startFreq: 280, peakFreq: 760, endFreq: 340,
      q: 1.3, peakGain: 0.48, duration: 0.28
    });
    this._playGlassPing(1950 + Math.random() * 240, 0.12, 0.12);
  }

  playCupBonk() {
    if (!this._canSchedule()) return;
    this._playGlassPing(580, 0.34, 0.24);
    this._playGlassPing(1180, 0.20, 0.20);
    this._playGlassPing(2240, 0.12, 0.14);
  }

  playChime(variant = 'save') {
    if (!this._canSchedule()) return;
    const notes = variant === 'fusion' ? [783.99, 987.77, 1174.66] : [1046.5, 1318.51, 1567.98];
    notes.forEach((freq, idx) => {
      const t = this.ctx.currentTime + idx * 0.09;
      const { osc, gain } = this._createTone();
      osc.frequency.setValueAtTime(freq, t);
      this._scheduleTone(osc, gain, {
        time: t, peak: 0.22, attack: 0.014, decay: 0.52,
        stop: t + 0.55, delay: this.delayNode
      });
    });
  }

  dispose() {
    if (this._bgmTimer) {
      clearInterval(this._bgmTimer);
      this._bgmTimer = null;
    }
    if (this._onVisibilityChange) {
      document.removeEventListener('visibilitychange', this._onVisibilityChange);
      this._onVisibilityChange = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this._pourNodes = null;
    this._stirNodes = null;
    this.compressor = null;
    this.masterGain = null;
    this.sfxGain = null;
    this.bgmGain = null;
    this.delayNode = null;
    this._ready = false;
  }
}
