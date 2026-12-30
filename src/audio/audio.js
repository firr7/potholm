// All sound is synthesised here: engines from per-cylinder pulses, everything else from noise and a few oscillators.
import { settings } from '../core/store.js';
import { clamp, clamp01, rng, smooth } from '../core/math.js';
import { renderTune, TUNES } from './tunes.js';

const SR = 44100;
export class Audio {
  constructor() {
    this.ctx = null;
    this.buf = {};
    this.engines = new Map();
    this.radios = new Map();
    this.tunes = {};
  }
  /** Browsers only allow sound after a click, so this is called from the first one. */
  start() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext ?? window.webkitAudioContext;
    if (!AC) return;
    const c = (this.ctx = new AC());
    this.master = c.createGain();
    this.comp = c.createDynamicsCompressor();
    this.comp.threshold.value = -16;
    this.comp.ratio.value = 5;
    const hp = this.filt('highpass', 28);
    this.master.connect(hp).connect(this.comp).connect(c.destination);
    this.fx = c.createGain();
    this.fx.connect(this.master);
    this.mus = c.createGain();
    this.mus.connect(this.master);
    this.volume();
    this.makeNoise();
    this.ambience();
  }
  volume() {
    if (!this.ctx) return;
    this.master.gain.value = settings.volume;
    this.mus.gain.value = settings.music * 0.75;
  }
  buffer(name, sec, fn, ch = 1) {
    if (this.buf[name]) return this.buf[name];
    const n = Math.floor(SR * sec),
      b = this.ctx.createBuffer(ch, n, SR);
    for (let k = 0; k < ch; k++) {
      const d = b.getChannelData(k),
        R = rng(name.length * 991 + k * 17 + name.charCodeAt(0));
      fn(d, n, R, k);
    }
    return (this.buf[name] = b);
  }
  makeNoise() {
    this.buffer('noise', 2, (d, n, R) => {
      for (let i = 0; i < n; i++) d[i] = R() * 2 - 1;
    });
    this.buffer('brown', 4, (d, n, R) => {
      let v = 0;
      for (let i = 0; i < n; i++) {
        v = (v + (R() * 2 - 1) * 0.04) * 0.995;
        d[i] = v * 5;
      }
      const f = 4000;
      for (let i = 0; i < f; i++) {
        const t = i / f;
        d[n - f + i] = d[n - f + i] * (1 - t) + d[i] * t;
      }
    });
    this.buffer('grit', 2, (d, n, R) => {
      let e = 0;
      for (let i = 0; i < n; i++) {
        if (R() < 0.004) e = R();
        e *= 0.985;
        d[i] = (R() * 2 - 1) * (0.25 + e);
      }
    });
  }
  loop(buf, out, gain = 0, rate = 1) {
    const c = this.ctx,
      s = c.createBufferSource(),
      g = c.createGain();
    s.buffer = buf;
    s.loop = true;
    s.playbackRate.value = rate;
    g.gain.value = gain;
    s.connect(g).connect(out);
    s.start(0, Math.random() * buf.duration * 0.9);
    return { s, g };
  }
  filt(type, f, q = 0.7) {
    const b = this.ctx.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    return b;
  }
  pan(ref = 5, roll = 1.4, max = 400) {
    const p = this.ctx.createPanner();
    p.panningModel = 'equalpower';
    p.distanceModel = 'inverse';
    p.refDistance = ref;
    p.rolloffFactor = roll;
    p.maxDistance = max;
    return p;
  }
  at(p, o) {
    if (p.positionX) {
      const t = this.ctx.currentTime;
      p.positionX.setTargetAtTime(o.x, t, 0.02);
      p.positionY.setTargetAtTime(o.y, t, 0.02);
      p.positionZ.setTargetAtTime(o.z, t, 0.02);
    } else p.setPosition(o.x, o.y, o.z);
  }
  listen(cam, inCar) {
    if (!this.ctx) return;
    const l = this.ctx.listener,
      p = cam.position,
      e = cam.matrixWorld.elements;
    if (l.positionX) {
      l.positionX.value = p.x;
      l.positionY.value = p.y;
      l.positionZ.value = p.z;
      l.forwardX.value = -e[8];
      l.forwardY.value = -e[9];
      l.forwardZ.value = -e[10];
      l.upX.value = e[4];
      l.upY.value = e[5];
      l.upZ.value = e[6];
    } else {
      l.setPosition(p.x, p.y, p.z);
      l.setOrientation(-e[8], -e[9], -e[10], e[4], e[5], e[6]);
    }
    this.inCar = inCar;
    this.lp = p;
  }

  // ---- one-shots
  env(g, t, a, d, v) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, t + a);
    g.gain.exponentialRampToValueAtTime(0.0008, t + a + d);
  }
  burst(out, { f = 1000, q = 1, type = 'bandpass', a = 0.002, d = 0.1, v = 0.5, buf = 'noise', rate = 1, t = 0, f2 }) {
    const c = this.ctx,
      T = c.currentTime + t,
      s = c.createBufferSource(),
      g = c.createGain(),
      b = this.filt(type, f, q);
    s.buffer = this.buf[buf];
    s.playbackRate.value = rate;
    if (f2) b.frequency.exponentialRampToValueAtTime(f2, T + a + d);
    s.connect(b).connect(g).connect(out);
    this.env(g, T, a, d, v);
    s.start(T, Math.random() * 1.4);
    s.stop(T + a + d + 0.05);
  }
  tone(out, { f = 200, f2 = f, type = 'sine', a = 0.002, d = 0.2, v = 0.3, t = 0 }) {
    const c = this.ctx,
      T = c.currentTime + t,
      o = c.createOscillator(),
      g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, T);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), T + a + d);
    o.connect(g).connect(out);
    this.env(g, T, a, d, v);
    o.start(T);
    o.stop(T + a + d + 0.05);
  }
  play(name, pos, vol = 1) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    if (pos && this.lp && Math.hypot(pos.x - this.lp.x, pos.z - this.lp.z) > 130) return;
    const g = this.ctx.createGain();
    g.gain.value = vol;
    let o = g;
    if (pos) {
      const p = this.pan(name === 'treehit' || name === 'crash' ? 14 : 4);
      this.at(p, { x: pos.x, y: pos.y ?? this.lp?.y ?? 0, z: pos.z });
      if (p.positionX) {
        p.positionX.value = pos.x;
        p.positionZ.value = pos.z;
      }
      g.connect(p).connect(this.fx);
    } else g.connect(this.fx);
    const B = (q) => this.burst(o, q),
      T = (q) => this.tone(o, q),
      R = 0.92 + Math.random() * 0.16;
    switch (name) {
      case 'click':
        B({ f: 2600, q: 3, d: 0.03, v: 0.5 });
        break;
      case 'tick':
        B({ f: 3400, q: 6, d: 0.015, v: 0.5 });
        break;
      case 'ui':
        B({ f: 1800, q: 1, d: 0.05, v: 0.22 });
        break;
      case 'paper':
        B({ f: 4200, q: 0.6, a: 0.02, d: 0.16, v: 0.26 });
        B({ f: 3000, q: 0.6, a: 0.01, d: 0.1, v: 0.2, t: 0.12 });
        break;
      case 'cash':
        T({ f: 1900, d: 0.4, v: 0.16 });
        T({ f: 2530, d: 0.5, v: 0.13, t: 0.07 });
        B({ f: 3600, q: 1, d: 0.08, v: 0.2 });
        break;
      case 'no':
        T({ f: 190, f2: 150, type: 'square', d: 0.12, v: 0.07 });
        break;
      case 'stamp':
        B({ f: 260, q: 0.8, d: 0.12, v: 1.1 });
        T({ f: 120, f2: 70, d: 0.1, v: 0.5 });
        break;
      case 'thud':
      case 'place':
      case 'wood':
        B({ f: 210 * R, q: 0.8, d: 0.12, v: 0.9 });
        T({ f: 95 * R, f2: 55, d: 0.12, v: 0.4 });
        break;
      case 'chop':
        B({ f: 1500 * R, q: 1.2, d: 0.05, v: 1 });
        B({ f: 380 * R, q: 2.5, d: 0.14, v: 1.2 });
        T({ f: 170 * R, f2: 90, d: 0.1, v: 0.5 });
        break;
      case 'split':
        B({ f: 1900, q: 0.8, d: 0.09, v: 1 });
        B({ f: 700, q: 2, d: 0.12, v: 0.9, t: 0.03 });
        B({ f: 300, q: 1, d: 0.12, v: 0.7, t: 0.22 });
        break;
      case 'treefall':
        for (let i = 0; i < 9; i++)
          B({ f: 700 + Math.random() * 1500, q: 3, d: 0.05, v: 0.5 + i * 0.05, t: i * 0.13 * Math.random() * 1.6 });
        B({ f: 500, f2: 1400, q: 0.5, a: 0.9, d: 0.5, v: 0.5, t: 0.4 });
        break;
      case 'treehit':
        B({ f: 120, q: 0.5, d: 0.5, v: 2.4, type: 'lowpass' });
        B({ f: 1200, q: 0.4, d: 0.7, v: 0.7 });
        T({ f: 60, f2: 32, d: 0.4, v: 1 });
        break;
      case 'whoosh':
        B({ f: 500, f2: 1400, q: 1.4, a: 0.08, d: 0.12, v: 0.35 });
        break;
      case 'ratchet':
        for (let i = 0; i < 6; i++) B({ f: 3000 + i * 60, q: 5, d: 0.018, v: 0.6, t: i * 0.035 });
        break;
      case 'pour':
        B({ f: 700, f2: 1300, q: 2.4, a: 0.1, d: 1.0, v: 0.35 });
        break;
      case 'part':
        B({ f: 900, q: 2, d: 0.06, v: 0.8 });
        T({ f: 640, d: 0.18, v: 0.12 });
        break;
      case 'snip':
        B({ f: 4400, q: 2, d: 0.03, v: 0.35 });
        break;
      case 'splash':
        B({ f: 900, f2: 400, q: 0.5, a: 0.01, d: 0.35, v: 0.8 });
        break;
      case 'plop':
        T({ f: 420, f2: 900, d: 0.07, v: 0.4 });
        B({ f: 1100, q: 1, d: 0.1, v: 0.35 });
        break;
      case 'reelout':
        for (let i = 0; i < 16; i++) B({ f: 3200, q: 6, d: 0.012, v: 0.35, t: i * 0.028 });
        break;
      case 'reelin':
        for (let i = 0; i < 12; i++) B({ f: 2600, q: 6, d: 0.014, v: 0.35, t: i * 0.055 });
        break;
      case 'snap':
        B({ f: 2600, q: 1, d: 0.06, v: 1 });
        T({ f: 900, f2: 200, d: 0.15, v: 0.3, type: 'triangle' });
        break;
      case 'garage':
        for (let i = 0; i < 7; i++) {
          B({ f: 2200 + Math.random() * 1200, q: 6, d: 0.05, v: 0.5, t: i * 0.17 });
          T({ f: 780 + Math.random() * 300, d: 0.1, v: 0.12, t: i * 0.17 });
        }
        B({ f: 5000, q: 0.4, a: 0.1, d: 0.9, v: 0.3, t: 1.2 });
        break;
      case 'morning':
        [523, 659, 784, 1046].forEach((f, i) => T({ f, d: 0.6, v: 0.1, t: i * 0.16, type: 'triangle' }));
        break;
      case 'sizzle':
        B({ f: 5200, q: 0.5, a: 0.05, d: 1.6, v: 0.3 });
        B({ f: 3200, q: 0.8, a: 0.02, d: 0.6, v: 0.3 });
        break;
      case 'scrub':
        B({ f: 1700, f2: 900, q: 0.7, a: 0.04, d: 0.12, v: 0.3 });
        break;
      default:
        B({ f: 800, d: 0.06, v: 0.3 });
    }
  }
  step(surf, v) {
    if (!this.ctx) return;
    const g = this.ctx.createGain();
    g.gain.value = v * 0.6;
    g.connect(this.fx);
    const r = 0.88 + Math.random() * 0.24;
    const S = [
      [340, 0.8, 0.07, 0.6],
      [1500, 0.5, 0.11, 0.55],
      [500, 0.5, 0.1, 0.5],
      [900, 0.4, 0.13, 0.32],
      [1100, 0.4, 0.13, 0.35],
      [260, 1.2, 0.08, 0.7],
      [180, 1.6, 0.1, 0.9],
    ][surf] ?? [400, 1, 0.08, 0.5];
    this.burst(g, { f: S[0] * r, q: S[1], d: S[2], v: S[3], buf: surf === 1 ? 'grit' : 'noise' });
    if (surf !== 3) this.tone(g, { f: 90 * r, f2: 60, d: 0.05, v: 0.22 });
  }
  door(pos, bit, open) {
    if (!this.ctx) return;
    const p = this.pan(4);
    this.at(p, pos);
    p.connect(this.fx);
    if (open) {
      this.burst(p, { f: 1400, q: 2, d: 0.05, v: 0.6 });
      this.burst(p, { f: 420, q: 1.4, d: 0.12, v: 0.35, t: 0.04 });
      return;
    }
    const b = bit >= 4;
    this.burst(p, { f: b ? 160 : 210, q: 0.7, d: 0.16, v: 1.7 });
    this.burst(p, { f: 1500, q: 1.5, d: 0.04, v: 0.6 });
    this.tone(p, { f: b ? 85 : 105, f2: 48, d: 0.13, v: 0.7 });
  }
  crash(pos, m) {
    if (!this.ctx) return;
    const p = this.pan(12),
      v = clamp(m / 7, 0.2, 1.4);
    this.at(p, pos);
    p.connect(this.fx);
    this.burst(p, { f: 190, q: 0.5, d: 0.25, v: 2 * v, type: 'lowpass' });
    this.burst(p, { f: 1700, q: 0.6, d: 0.22, v: 1.1 * v });
    this.tone(p, { f: 70, f2: 35, d: 0.2, v: v });
    if (m > 4)
      for (let i = 0; i < 7; i++)
        this.burst(p, { f: 3200 + Math.random() * 3500, q: 5, d: 0.08, v: 0.35 * v, t: 0.05 + Math.random() * 0.4 });
  }
  horn(on, car) {
    if (!this.ctx) return;
    if (on === !!car._horn) return;
    if (on) {
      const p = this.pan(12);
      this.at(p, car.pos);
      p.connect(this.fx);
      const g = this.ctx.createGain();
      g.gain.value = 0;
      g.gain.linearRampToValueAtTime(0.16, this.ctx.currentTime + 0.02);
      g.connect(p);
      const f = 300 + car.spec.tone * 90,
        o = [f, f * 1.26].map((q) => {
          const x = this.ctx.createOscillator();
          x.type = 'sawtooth';
          x.frequency.value = q;
          x.connect(g);
          x.start();
          return x;
        });
      car._horn = { o, g, p };
    } else {
      const h = car._horn;
      car._horn = null;
      h.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02);
      h.o.forEach((x) => x.stop(this.ctx.currentTime + 0.15));
    }
  }
  /** Hand-held motors: chainsaw, mowers */
  motor(kind, rev = 0.5, load = false) {
    if (!this.ctx) return;
    if (this._mk !== kind) {
      this._m?.s.stop();
      this._m = null;
      this._mk = kind;
      if (kind) {
        this._mf = this.filt('lowpass', 2600);
        this._mf.connect(this.fx);
        this._m = this.loop(
          this.engineBuf(
            kind,
            kind === 'saw' ? { cyl: 1, tone: 1.8, rough: 0.8 } : { cyl: 1, tone: 1.1, rough: 0.7 },
            1,
          ),
          this._mf,
          0,
        );
      }
    }
    if (this._m) {
      const t = this.ctx.currentTime;
      this._m.s.playbackRate.setTargetAtTime(
        (kind === 'saw' ? 0.5 + rev * 1.9 : 0.55 + rev) * (load ? 0.82 : 1),
        t,
        0.06,
      );
      this._m.g.gain.setTargetAtTime(0.1 + rev * 0.2, t, 0.05);
    }
  }

  // ---- engines
  engineBuf(id, spec, hard) {
    // eight engine cycles of cylinder pulses at 2000 rpm
    return this.buffer('eng' + id + hard, 0.48, (d, n, R) => {
      const cyl = spec.cyl,
        cyc = SR * 0.06,
        fires = Math.round(n / cyc) * cyl,
        ton = spec.tone;
      const off = Array.from({ length: cyl }, () => [
        1 + (R() - 0.5) * (0.12 + spec.rough * 0.9),
        (R() - 0.5) * 0.09 * (0.4 + spec.rough),
      ]);
      for (let k = 0; k < fires; k++) {
        const c = off[k % cyl],
          at = ((k + c[1]) / fires) * n,
          amp = c[0] * (0.9 + R() * 0.2 * (0.3 + spec.rough));
        const f1 = 95 * ton,
          f2 = 235 * ton,
          f3 = 610 * ton,
          len = Math.min(n, cyc * 1.6);
        for (let i = 0; i < len; i++) {
          const t = i / SR,
            j = Math.floor(at + i + n) % n;
          const e = Math.exp(-t * 34),
            s =
              Math.sin(6.283 * f1 * t) * e +
              Math.sin(6.283 * f2 * t) * Math.exp(-t * 60) * 0.7 +
              Math.sin(6.283 * f3 * t) * Math.exp(-t * 130) * (hard ? 0.75 : 0.22);
          d[j] += (s + (R() - 0.5) * Math.exp(-t * 170) * (hard ? 1.2 : 0.45)) * amp;
        }
      }
      let m = 0;
      for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(d[i]));
      for (let i = 0; i < n; i++) d[i] = Math.tanh((d[i] / m) * (hard ? 2.6 : 1.3)) * 0.8;
    });
  }
  makeEngine(car) {
    const c = this.ctx,
      p = this.pan(7, 1.5),
      f = this.filt('lowpass', 1200, 0.8),
      s = car.spec,
      id = car.o.m,
      e = {
        p,
        f,
        soft: this.loop(this.engineBuf(id, s, 0), f),
        hard: this.loop(this.engineBuf(id, s, 1), f),
        crank: null,
      };
    f.connect(p).connect(this.fx);
    const tf = this.filt('bandpass', 700, 0.6),
      sf = this.filt('bandpass', 1050, 3.2);
    tf.connect(p);
    sf.connect(p);
    e.roll = this.loop(this.buf.grit, tf);
    e.skid = this.loop(this.buf.noise, sf);
    e.tf = tf;
    e.sf = sf;
    e.wind = this.loop(this.buf.brown, p);
    e.sq = c.createOscillator();
    e.sq.type = 'triangle';
    e.sq.frequency.value = 2350;
    e.sqg = c.createGain();
    e.sqg.gain.value = 0;
    e.sq.connect(e.sqg).connect(p);
    e.sq.start();
    return e;
  }
  dropEngine(id) {
    const e = this.engines.get(id);
    if (!e) return;
    for (const k of ['soft', 'hard', 'roll', 'skid', 'wind']) e[k].s.stop();
    e.sq.stop();
    e.p.disconnect();
    this.engines.delete(id);
  }
  cars(list) {
    // list: nearest cars first
    if (!this.ctx) return;
    const act = list.filter((c) => c.flags & 17 || c.speed > 0.6).slice(0, 5),
      ids = new Set(act.map((c) => c.id));
    for (const id of [...this.engines.keys()]) if (!ids.has(id)) this.dropEngine(id);
    const T = this.ctx.currentTime,
      k = 0.035;
    for (const c of act) {
      let e = this.engines.get(c.id);
      if (!e) this.engines.set(c.id, (e = this.makeEngine(c)));
      const own = this.inCar === c;
      this.at(e.p, own ? this.lp : c.pos);
      const on = c.flags & 1,
        crank = c.flags & 16,
        miss = c.flags & 32,
        rpm = crank && !on ? 250 + Math.sin(T * 26) * 90 : Math.max(300, c.rpm),
        r = rpm / 2000;
      for (const q of [e.soft, e.hard]) q.s.playbackRate.setTargetAtTime(clamp(r, 0.1, 4.5), T, k);
      const hi = rpm / c.spec.red,
        ld = clamp01(c.load),
        g = on ? (miss ? 0.12 : 1) : crank ? 0.55 : 0;
      e.soft.g.gain.setTargetAtTime(g * (0.34 - ld * 0.16) * (own ? 0.75 : 1), T, k);
      e.hard.g.gain.setTargetAtTime(g * (0.05 + ld * 0.24 + hi * 0.08) * (own ? 0.75 : 1), T, k);
      e.f.frequency.setTargetAtTime((own ? 420 : 900) + hi * (own ? 1500 : 2600) + ld * (own ? 900 : 1800), T, 0.05);
      const sp = c.speed,
        loose = c.surf === 1 || c.surf === 2 || c.surf === 3;
      e.roll.g.gain.setTargetAtTime(c.surf >= 0 ? smooth(0.5, 22, sp) * (loose ? 0.42 : 0.12) : 0, T, 0.06);
      e.tf.frequency.setTargetAtTime(loose ? 900 + sp * 26 : 320 + sp * 18, T, 0.1);
      const sk = smooth(1.05, 2.4, c.slip) * (sp > 1 || c.slip > 1.5 ? 1 : 0);
      e.skid.g.gain.setTargetAtTime(sk * (loose ? 0.16 : 0.42), T, 0.05);
      e.sf.frequency.setTargetAtTime(loose ? 480 : 920 + Math.min(500, sp * 14) + Math.sin(T * 31) * 60, T, 0.04);
      e.sf.Q.value = loose ? 0.7 : 5;
      e.wind.g.gain.setTargetAtTime(own ? smooth(8, 45, sp) * 0.3 : 0, T, 0.1);
      const sq = on && c.o.w.belt < 0.25 ? smooth(0.25, 0.02, c.o.w.belt) * (0.008 + 0.016 * ld) : 0;
      e.sqg.gain.setTargetAtTime(own ? sq * 0.7 : sq, T, 0.08);
      e.sq.frequency.setTargetAtTime(1700 + rpm * 0.22, T, 0.05);
      if (c._horn) this.at(c._horn.p, c.pos);
    }
  }
  // ---- the outside
  ambience() {
    const B = this.buf;
    const w = this.filt('lowpass', 420);
    w.connect(this.fx);
    this.wind = this.loop(B.brown, w, 0.05);
    const r = this.filt('highpass', 1300);
    r.connect(this.fx);
    this.rainL = this.loop(B.noise, r, 0);
    const rr = this.filt('lowpass', 500);
    rr.connect(this.fx);
    this.roof = this.loop(B.grit, rr, 0);
    this.birdT = 2;
    this.cricket = this.ctx.createGain();
    this.cricket.gain.value = 0;
    const cf = this.filt('bandpass', 4300, 22),
      l = this.ctx.createOscillator(),
      lg = this.ctx.createGain();
    this.loop(B.noise, cf, 1);
    l.frequency.value = 17;
    l.type = 'square';
    lg.gain.value = 0.5;
    l.connect(lg);
    const am = this.ctx.createGain();
    am.gain.value = 0.5;
    lg.connect(am.gain);
    cf.connect(am).connect(this.cricket).connect(this.fx);
    l.start();
  }
  world(dt, { rain, night, indoor, alt, forest }) {
    if (!this.ctx) return;
    const T = this.ctx.currentTime,
      car = this.inCar,
      mute = indoor || car ? 0.25 : 1;
    this.wind.g.gain.setTargetAtTime((0.035 + smooth(25, 95, alt) * 0.14) * mute, T, 0.4);
    this.rainL.g.gain.setTargetAtTime(rain * 0.075 * mute, T, 0.3);
    this.roof.g.gain.setTargetAtTime(indoor || car ? rain * 0.5 : 0, T, 0.3);
    this.cricket.gain.setTargetAtTime(night > 0.5 && rain < 0.2 ? 0.05 * mute : 0, T, 0.8);
    this.birdT -= dt;
    if (this.birdT < 0) {
      this.birdT = 1.2 + Math.random() * (forest ? 4 : 8);
      if (night < 0.4 && rain < 0.3 && !indoor && !car && this.ctx.state === 'running') {
        const p = this.pan(9);
        this.at(p, {
          x: this.lp.x + (Math.random() - 0.5) * 50,
          y: this.lp.y + 6,
          z: this.lp.z + (Math.random() - 0.5) * 50,
        });
        p.connect(this.fx);
        const f = 2300 + Math.random() * 2200,
          n = 2 + Math.floor(Math.random() * 5),
          st = 0.09 + Math.random() * 0.1;
        for (let i = 0; i < n; i++)
          this.tone(p, {
            f: f * (1 + (i % 2) * 0.13),
            f2: f * (0.8 + Math.random() * 0.5),
            a: 0.01,
            d: 0.07,
            v: 0.1,
            t: i * st,
          });
      }
    }
  }
  // ---- radios: list of {key, pos|null, station 1..3, car}
  setRadios(list) {
    if (!this.ctx) return;
    const want = new Map(list.map((r) => [r.key, r]));
    for (const [k, r] of [...this.radios]) {
      const w = want.get(k);
      if (!w || w.station !== r.station) {
        r.n?.s.stop();
        r.p?.disconnect();
        this.radios.delete(k);
      }
    }
    for (const [k, w] of want) {
      let r = this.radios.get(k);
      if (!r) {
        this.radios.set(k, (r = { station: w.station }));
        const f = this.filt('bandpass', 1500, 0.45);
        r.p = this.pan(w.car ? 3 : 3.5, 1.5);
        f.connect(r.p).connect(this.mus);
        this.tune(w.station - 1)
          .then((b) => {
            if (this.radios.get(k) !== r) return;
            const s = this.ctx.createBufferSource(),
              g = this.ctx.createGain();
            s.buffer = b;
            s.loop = true;
            g.gain.value = 1.5;
            s.connect(g).connect(f);
            s.start(0, (Date.now() / 1000) % b.duration);
            r.n = { s, g };
          })
          .catch(() => {});
      }
      this.at(r.p, w.pos ?? this.lp);
    }
  }
  tune(i) {
    return (this.tunes[i] ??= renderTune(TUNES[i % TUNES.length]));
  }
}
