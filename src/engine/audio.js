// Fully synthesized sound design (Web Audio): no files, no autoplay.
const IN_SCALE = [293.66, 311.13, 392.0, 440.0, 466.16, 587.33, 622.25, 783.99];

export class AudioFX {
  constructor() {
    this.on = false;
    this.ctx = null;
  }

  async toggle() {
    if (!this.ctx) this.init();
    const t = this.ctx.currentTime;
    if (this.on) {
      this.on = false;
      this.master.gain.setTargetAtTime(0, t, 0.15);
    } else {
      await this.ctx.resume();
      this.on = true;
      this.master.gain.setTargetAtTime(0.85, t, 0.25);
      this.koto(0.12);
    }
    return this.on;
  }

  init() {
    const ctx = (this.ctx = new (window.AudioContext || window.webkitAudioContext)());
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 5;
    this.master.connect(comp).connect(ctx.destination);
    this.dry = ctx.createGain();
    this.dry.connect(this.master);
    this.verb = ctx.createConvolver();
    this.verb.buffer = this.impulse(3.4, 2.4);
    const vg = ctx.createGain();
    vg.gain.value = 0.5;
    this.verb.connect(vg).connect(this.master);
    this.noise = this.makeNoise(2.5);

    // wind bed
    this.windF = ctx.createBiquadFilter();
    this.windF.type = 'bandpass';
    this.windF.frequency.value = 450;
    this.windF.Q.value = 0.7;
    this.windG = ctx.createGain();
    this.windG.gain.value = 0.04;
    this.loop().connect(this.windF).connect(this.windG).connect(this.dry);
    // rain bed
    this.rainF = ctx.createBiquadFilter();
    this.rainF.type = 'highpass';
    this.rainF.frequency.value = 1500;
    this.rainG = ctx.createGain();
    this.rainG.gain.value = 0;
    this.loop().connect(this.rainF).connect(this.rainG).connect(this.dry);
    // drone
    this.droneG = ctx.createGain();
    this.droneG.gain.value = 0.0;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    [[55, 'sine', 0.5], [82.4, 'sine', 0.22], [110.6, 'triangle', 0.08], [164.8, 'sine', 0.04]].forEach(([f, type, g]) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.07 + Math.random() * 0.1;
      const lg = ctx.createGain();
      lg.gain.value = f * 0.004;
      lfo.connect(lg).connect(o.frequency);
      const gg = ctx.createGain();
      gg.gain.value = g;
      o.connect(gg).connect(this.droneG);
      o.start();
      lfo.start();
    });
    this.droneG.connect(lp);
    lp.connect(this.dry);
    lp.connect(this.verb);
    this.kotoTimer = setInterval(() => {
      if (this.on && Math.random() < 0.45) this.koto(0.05 + Math.random() * 0.05);
    }, 2400);
  }

  destroy() {
    clearInterval(this.kotoTimer);
    if (this.ctx) this.ctx.close();
  }

  makeNoise(sec) {
    const b = this.ctx.createBuffer(1, this.ctx.sampleRate * sec, this.ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }
  impulse(sec, decay) {
    const ctx = this.ctx;
    const len = ctx.sampleRate * sec;
    const b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return b;
  }
  loop() {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    s.start();
    return s;
  }
  src() {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    return s;
  }
  out(node, verb = 0.3) {
    node.connect(this.dry);
    if (verb > 0) {
      const g = this.ctx.createGain();
      g.gain.value = verb;
      node.connect(g).connect(this.verb);
    }
  }
  env(g, t, a, peak, d) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  setEnv(rain, wind, battle) {
    if (!this.ctx || !this.on) return;
    const t = this.ctx.currentTime;
    this.rainG.gain.setTargetAtTime(rain * 0.16, t, 0.4);
    this.windG.gain.setTargetAtTime(0.03 + wind * 0.13, t, 0.4);
    this.windF.frequency.setTargetAtTime(350 + wind * 700, t, 0.6);
    this.droneG.gain.setTargetAtTime(0.13 + battle * 0.12, t, 1.2);
  }

  play(name, power = 1) {
    if (!this.ctx || !this.on) return;
    const fn = this[`s_${name}`];
    if (fn) fn.call(this, this.ctx.currentTime, power);
  }

  // ── voices ────────────────────────────────────────────────────────────────
  koto(vol = 0.08) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const f = IN_SCALE[(Math.random() * IN_SCALE.length) | 0] * (Math.random() < 0.3 ? 0.5 : 1);
    [[1, 'triangle', 1], [2.01, 'sine', 0.3], [3, 'sine', 0.12]].forEach(([m, type, g]) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(f * m * 1.012, t);
      o.frequency.exponentialRampToValueAtTime(f * m, t + 0.08);
      const gg = ctx.createGain();
      this.env(gg, t, 0.004, vol * g, 2.6);
      o.connect(gg);
      this.out(gg, 0.7);
      o.start(t);
      o.stop(t + 3);
    });
  }
  s_drone() {}
  s_taiko(t, p = 1) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.4);
    const g = ctx.createGain();
    this.env(g, t, 0.005, 0.9 * p, 1.1);
    o.connect(g);
    this.out(g, 0.5);
    o.start(t);
    o.stop(t + 1.3);
    const n = this.src();
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 260;
    const ng = ctx.createGain();
    this.env(ng, t, 0.003, 0.5 * p, 0.18);
    n.connect(f).connect(ng);
    this.out(ng, 0.3);
    n.start(t);
    n.stop(t + 0.3);
  }
  s_clash(t, p = 1) {
    const ctx = this.ctx;
    const base = 1150 * (0.94 + Math.random() * 0.12);
    [1, 1.51, 2.37, 3.12, 4.43, 5.86, 7.1].forEach((r, i) => {
      const o = ctx.createOscillator();
      o.frequency.value = base * r;
      const g = ctx.createGain();
      this.env(g, t, 0.002, (0.2 / (i + 1)) * p, 1.9 - i * 0.2);
      o.connect(g);
      this.out(g, 0.8);
      o.start(t);
      o.stop(t + 2.2);
    });
    const n = this.src();
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 2200;
    const ng = ctx.createGain();
    this.env(ng, t, 0.001, 0.7 * p, 0.14);
    n.connect(f).connect(ng);
    this.out(ng, 0.4);
    n.start(t);
    n.stop(t + 0.3);
    this.s_taiko(t, 0.6 * p);
  }
  s_unsheath(t) {
    const ctx = this.ctx;
    const n = this.src();
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 10;
    f.frequency.setValueAtTime(1500, t);
    f.frequency.exponentialRampToValueAtTime(7500, t + 1.3);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5, t + 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
    n.connect(f).connect(g);
    this.out(g, 0.5);
    n.start(t);
    n.stop(t + 1.5);
    const o = ctx.createOscillator();
    o.frequency.value = 4200;
    const og = ctx.createGain();
    this.env(og, t + 1.2, 0.02, 0.06, 2.2);
    o.connect(og);
    this.out(og, 0.9);
    o.start(t + 1.1);
    o.stop(t + 3.6);
  }
  whoosh(t, dur, f0, f1, vol) {
    const ctx = this.ctx;
    const n = this.src();
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.4;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.5);
    f.frequency.exponentialRampToValueAtTime(f0, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.45);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    n.connect(f).connect(g);
    this.out(g, 0.25);
    n.start(t);
    n.stop(t + dur + 0.05);
  }
  s_swish(t, p = 1) {
    this.whoosh(t, 0.34, 350, 1700, 0.6 * p);
  }
  s_gust(t) {
    this.whoosh(t, 3, 250, 900, 0.45);
  }
  s_step(t, p = 1) {
    const ctx = this.ctx;
    const n = this.src();
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 700;
    const g = ctx.createGain();
    this.env(g, t, 0.004, 0.35 * p, 0.1);
    n.connect(f).connect(g);
    this.out(g, 0.15);
    n.start(t);
    n.stop(t + 0.2);
  }
  s_click(t) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.value = 1900;
    const g = ctx.createGain();
    this.env(g, t, 0.001, 0.12, 0.03);
    o.connect(g);
    this.out(g, 0.6);
    o.start(t);
    o.stop(t + 0.06);
    const o2 = ctx.createOscillator();
    o2.frequency.value = 3600;
    const g2 = ctx.createGain();
    this.env(g2, t, 0.001, 0.08, 0.4);
    o2.connect(g2);
    this.out(g2, 0.8);
    o2.start(t);
    o2.stop(t + 0.5);
  }
  s_grip(t) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(70, t);
    o.frequency.linearRampToValueAtTime(110, t + 0.25);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 900;
    f.Q.value = 3;
    const g = ctx.createGain();
    this.env(g, t, 0.03, 0.07, 0.25);
    o.connect(f).connect(g);
    this.out(g, 0.2);
    o.start(t);
    o.stop(t + 0.4);
  }
  s_eyes(t) {
    this.s_taiko(t, 1);
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.frequency.value = 2640;
    const g = ctx.createGain();
    this.env(g, t + 0.05, 0.01, 0.07, 2.5);
    o.connect(g);
    this.out(g, 1);
    o.start(t);
    o.stop(t + 3);
  }
  s_thunder(t) {
    const ctx = this.ctx;
    const n = this.src();
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(900, t);
    f.frequency.exponentialRampToValueAtTime(120, t + 2.5);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(1.0, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.25, t + 0.8);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 4);
    n.loop = true;
    n.connect(f).connect(g);
    this.out(g, 0.6);
    n.start(t);
    n.stop(t + 4.2);
    this.s_taiko(t + 0.05, 1);
  }
  s_slash(t) {
    this.whoosh(t, 0.22, 600, 4200, 0.9);
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(80, t + 0.1);
    o.frequency.exponentialRampToValueAtTime(28, t + 1.8);
    const g = ctx.createGain();
    this.env(g, t + 0.1, 0.01, 1.0, 2.2);
    o.connect(g);
    this.out(g, 0.7);
    o.start(t);
    o.stop(t + 2.6);
    [5200, 7800].forEach((fr) => {
      const s = ctx.createOscillator();
      s.frequency.value = fr;
      const sg = ctx.createGain();
      this.env(sg, t + 0.1, 0.002, 0.05, 3);
      s.connect(sg);
      this.out(sg, 1);
      s.start(t);
      s.stop(t + 3.3);
    });
  }
  s_cut(t) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(6200, t);
    o.frequency.exponentialRampToValueAtTime(3000, t + 1.5);
    const g = ctx.createGain();
    this.env(g, t, 0.002, 0.06, 1.6);
    o.connect(g);
    this.out(g, 1);
    o.start(t);
    o.stop(t + 1.8);
  }
  s_dissolve(t) {
    const ctx = this.ctx;
    const n = this.src();
    n.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.setValueAtTime(400, t);
    f.frequency.exponentialRampToValueAtTime(9000, t + 3.5);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.3, t + 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 3.8);
    n.connect(f).connect(g);
    this.out(g, 0.8);
    n.start(t);
    n.stop(t + 4);
    for (let i = 0; i < 8; i++) {
      const o = ctx.createOscillator();
      o.frequency.value = 2000 + Math.random() * 5000;
      const og = ctx.createGain();
      this.env(og, t + i * 0.25, 0.005, 0.02, 0.8);
      o.connect(og);
      this.out(og, 1);
      o.start(t + i * 0.25);
      o.stop(t + i * 0.25 + 1);
    }
  }
  s_gong(t) {
    const ctx = this.ctx;
    [98, 196.6, 293.1, 393.7, 524.2, 661].forEach((f, i) => {
      const o = ctx.createOscillator();
      o.frequency.value = f;
      const g = ctx.createGain();
      this.env(g, t, 0.01, 0.22 / (i + 1), 6.5 - i * 0.6);
      o.connect(g);
      this.out(g, 0.8);
      o.start(t);
      o.stop(t + 7);
    });
  }
}
