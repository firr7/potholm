// The running game: owns the scene, steps the simulation, keeps views in line with the state, and finds out what you are pointing at.
import * as THREE from 'three';
import { Terrain } from '../world/terrain.js';
import { World, QUALITY } from '../world/index.js';
import { Sky } from '../gfx/sky.js';
import { L, SignSheet, makeTextures } from '../gfx/textures.js';
import { U, initMaterials, mats } from '../gfx/material.js';
import { modelGeo } from '../gfx/models.js';
import { G, Physics, initRapier } from '../sim/physics.js';
import { makeEnv } from './env.js';
import { CarUnit } from '../view/car.js';
import { Npc, Person, Remote, lookOf } from '../view/people.js';
import { ChopTree, HouseUnit, ItemUnit, Lawn } from '../view/things.js';
import { Me } from './me.js';
import { FUEL_PRICE, FURN, ITEMS, itemKg, itemName } from '../data/items.js';
import { PLOT, PLOTS } from '../world/layout.js';
import { encodePose } from '../net/pose.js';
import { keyName } from '../core/input.js';
import { settings } from '../core/store.js';
import { clamp, damp, lerp, qRot, round, smooth } from '../core/math.js';

const ZQ = new THREE.Quaternion();
const FIX = 1 / 60;
export class Game {
  constructor(canvas, ui, audio, input) {
    Object.assign(this, { ui, audio, input });
    this.canvas = canvas;
    this.time = 0;
    this.alpha = 0;
    this.acc = 0;
    this.wet = 0;
    this.playing = false;
    this.ses = null;
    this.cars = new Map();
    this.items = new Map();
    this.people = new Map();
    this.trees = new Map();
    this.lawns = new Map();
    this.fares = new Map();
    this.houses = [];
    this.rested = [];
    this._v = new THREE.Vector3();
    this._q = new THREE.Quaternion();
    this.sendT = 0;
    this.auto = 1;
    this.arUp = 0;
    this.stats = { fps: 60, ms: 0 };
  }
  async load(progress) {
    const pause = () => new Promise((r) => setTimeout(r));
    const c = this.canvas;
    const r = (this.r = new THREE.WebGLRenderer({
      canvas: c,
      antialias: QUALITY[settings.quality].aa,
      powerPreference: 'high-performance',
    }));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.info.autoReset = false;
    r.setClearColor('#8a8478');
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(settings.fov, 1.6, 0.09, 2300);
    this.scene.add(this.cam);
    progress(0.04, 'Mixing paint');
    await pause();
    const signs = new SignSheet();
    initMaterials(makeTextures(), signs, L);
    progress(0.2, 'Laying roads');
    await pause();
    this.T = new Terrain();
    progress(0.36, 'Putting up houses');
    await pause();
    const physics = initRapier();
    this.world = new World(this.scene, this.T, signs);
    for (const p of this.world.build()) {
      progress(0.36 + p * 0.4, p > 0.8 ? 'Planting trees' : 'Putting up houses');
      await pause();
    }
    progress(0.8, 'Checking gravity');
    await physics;
    this.ph = new Physics(this.T);
    this.world.colliders(this.ph);
    this.world.freeze();
    this.D = this.world.D;
    this.env = makeEnv(this.D, this.T);
    this.sky = new Sky(this.scene);
    this.lampGrid();
    this.makeParticles();
    this.makeGlows();
    this.npcs = this.D.npcs.map((n) => new Npc(this, n));
    this.hose = new THREE.Line(
      new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(30), 3)),
      new THREE.LineBasicMaterial({ color: '#22201e' }),
    );
    this.hose.visible = false;
    this.hose.frustumCulled = false;
    this.scene.add(this.hose);
    this.mirrorRT = new THREE.WebGLRenderTarget(256, 96);
    this.mirrorCam = new THREE.PerspectiveCamera(38, 256 / 96, 0.3, 170);
    this.quality();
    addEventListener('resize', () => this.resize());
    progress(0.94, 'Warming up');
    await pause();
    this.menuCam(0);
    this.sky.update(1080, 0, this.cam, this._v.set(0, 0, 0), 0.016);
    this.world.update(this.cam);
    r.compile(this.scene, this.cam);
    this.render();
    progress(1, 'Ready');
  }
  quality() {
    const q = QUALITY[settings.quality] ?? QUALITY.medium;
    this.q = q;
    this.world.setQuality(q);
    const s = this.sky.sun;
    s.castShadow = q.shadow > 0;
    if (q.shadow && s.shadow.mapSize.x !== q.shadow) {
      s.shadow.mapSize.set(q.shadow, q.shadow);
      s.shadow.map?.dispose();
      s.shadow.map = null;
    }
    this.sky.extent(settings.quality === 'high' ? 48 : 36);
    for (const l of this.spots_ ?? []) {
      l.removeFromParent();
      l.target.removeFromParent();
    }
    this.spots_ = Array.from({ length: q.lights }, () => {
      const l = new THREE.SpotLight('#ffe9c4', 0, 75, 0.62, 0.65, 1.15);
      this.scene.add(l, l.target);
      return l;
    });
    for (const l of this.points_ ?? []) l.removeFromParent();
    this.points_ = Array.from({ length: q.points }, () => {
      const l = new THREE.PointLight('#ffb468', 0, 11, 1.3);
      this.scene.add(l);
      return l;
    });
    U.uCrunch.value = settings.crunch;
    this.resize();
  }
  resize() {
    const w = innerWidth,
      h = innerHeight;
    this.r.setPixelRatio(
      Math.min(devicePixelRatio, this.q === QUALITY.high ? 1.25 : 1) *
        settings.scale *
        this.q.scale *
        (settings.autoscale ? this.auto : 1),
    );
    this.r.setSize(w, h, false);
    this.canvas.style.imageRendering = settings.scale * this.q.scale * this.auto < 0.95 ? 'pixelated' : '';
    this.cam.aspect = w / h;
    this.cam.fov = settings.fov;
    this.cam.updateProjectionMatrix();
  }
  /** Trades sharpness for frame rate when the GPU cannot keep up, and gives it back when it can. */
  autoRes(dt) {
    if (!settings.autoscale || document.hidden) return;
    this.arT = (this.arT ?? 0) + dt;
    this.arN = (this.arN ?? 0) + 1;
    if (this.arT < 2) return;
    const f = this.arN / this.arT;
    this.arT = this.arN = 0;
    let a = this.auto;
    const top = this.arTop ?? 1;
    if (this.arWas) {
      // Did the last step down help? If not, the graphics chip is not what holds us back: undo it and leave it alone.
      if (f < this.arWas.f * 1.06) {
        a = this.arWas.a;
        this.arRest = 45;
      }
      this.arWas = null;
    } else if ((this.arRest = (this.arRest ?? 0) - 1) > 0);
    else if (f < 50 && a > 0.5) {
      this.arWas = { f, a };
      if (this.arRose) this.arTop = a - 0.05; // it was the step up that was too much: do not try that again
      a = Math.max(0.5, a - (f < 30 ? 0.2 : f < 42 ? 0.12 : 0.06));
      this.arRose = false;
      this.arUp = 0;
    } else if (f > 57 && a < top) {
      if (++this.arUp > 5) {
        a = Math.min(top, a + 0.05);
        this.arUp = 0;
        this.arRose = true;
      }
    } else this.arUp = 0;
    if (a !== this.auto) {
      this.auto = a;
      this.resize();
    }
  }
  key(a) {
    return keyName(a);
  }
  def(it) {
    return ITEMS[it.d];
  }

  // ---- small effects
  lampGrid() {
    this.lampCells = new Map();
    for (const l of this.D.lamps) {
      const k = Math.floor(l[0] / 24) + ',' + Math.floor(l[2] / 24);
      if (!this.lampCells.has(k)) this.lampCells.set(k, []);
      this.lampCells.get(k).push(l);
    }
  }
  lampAt(p) {
    const n = U.uNight.value;
    if (n < 0.02) return 0;
    let v = 0;
    const a = Math.floor(p.x / 24),
      b = Math.floor(p.z / 24);
    for (let i = a - 1; i <= a + 1; i++)
      for (let j = b - 1; j <= b + 1; j++)
        for (const l of this.lampCells.get(i + ',' + j) ?? []) {
          const d = Math.hypot(l[0] - p.x, l[1] - p.y, l[2] - p.z);
          if (d < l[3]) v += l[4] * (1 - d / l[3]) ** 1.5;
        }
    return Math.min(0.9, v * 0.8) * n;
  }
  makeParticles() {
    const n = (this.pn = 260),
      g = new THREE.BufferGeometry();
    this.pp = new Float32Array(n * 3);
    this.pc = new Float32Array(n * 4);
    this.pd = Array.from({ length: n }, () => ({ l: 0 }));
    g.setAttribute('position', new THREE.BufferAttribute(this.pp, 3));
    g.setAttribute('c', new THREE.BufferAttribute(this.pc, 4));
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { ...U, uH: { value: 700 } },
      vertexShader:
        'attribute vec4 c; uniform float uH; varying vec4 vC; void main(){ vC = c; vec4 q = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * q; gl_PointSize = c.a > 0.0 ? uH * fract(c.a) * 4.0 / max(0.3, -q.z) : 0.0; }',
      fragmentShader:
        'uniform vec3 uHorizon; varying vec4 vC; void main(){ vec2 p = gl_PointCoord - 0.5; float d = length(p); if (d > 0.5 || vC.a <= 0.0) discard; gl_FragColor = vec4(vC.rgb * (0.25 + uHorizon * 0.9), floor(vC.a) / 100.0 * smoothstep(0.5, 0.2, d)); }',
    });
    this.pm = m;
    const p = new THREE.Points(g, m);
    p.frustumCulled = false;
    p.renderOrder = 7;
    this.scene.add(p);
    this.pg = g;
    this.pi = 0;
  }
  puff(x, y, z, n = 5, col = [0.6, 0.55, 0.45], o = {}) {
    for (let i = 0; i < n; i++) {
      const d = this.pd[this.pi];
      Object.assign(d, {
        x: x + (Math.random() - 0.5) * 0.3,
        y,
        z: z + (Math.random() - 0.5) * 0.3,
        vx: (Math.random() - 0.5) * 2 + (o.vx ?? 0),
        vy: Math.random() * (o.up ?? 2),
        vz: (Math.random() - 0.5) * 2 + (o.vz ?? 0),
        l: o.life ?? 0.6,
        L: o.life ?? 0.6,
        s: o.size ?? 0.06,
        gr: o.grow ?? 0,
        g: o.g ?? 6,
        a: o.a ?? 0.9,
        c: col,
      });
      this.pi = (this.pi + 1) % this.pn;
    }
  }
  particles(dt) {
    for (let i = 0; i < this.pn; i++) {
      const d = this.pd[i];
      if (d.l <= 0) {
        this.pc[i * 4 + 3] = 0;
        continue;
      }
      d.l -= dt;
      d.vy -= d.g * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      const k = clamp(d.l / d.L, 0, 1),
        s = Math.min(0.24, d.s + d.gr * (1 - k));
      this.pp[i * 3] = d.x;
      this.pp[i * 3 + 1] = d.y;
      this.pp[i * 3 + 2] = d.z;
      this.pc[i * 4] = d.c[0];
      this.pc[i * 4 + 1] = d.c[1];
      this.pc[i * 4 + 2] = d.c[2];
      this.pc[i * 4 + 3] = d.l > 0 ? Math.max(1, Math.floor(d.a * 100 * Math.min(1, k * 1.6))) + s : 0;
    }
    this.pg.attributes.position.needsUpdate = true;
    this.pg.attributes.c.needsUpdate = true;
  }
  makeGlows() {
    const n = 72,
      g = new THREE.BufferGeometry();
    this.gp = new Float32Array(n * 3);
    this.gc = new Float32Array(n * 4);
    g.setAttribute('position', new THREE.BufferAttribute(this.gp, 3));
    g.setAttribute('c', new THREE.BufferAttribute(this.gc, 4));
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uH: { value: 700 } },
      vertexShader:
        'attribute vec4 c; uniform float uH; varying vec3 vC; void main(){ vec4 q = modelViewMatrix * vec4(position, 1.0); vC = c.rgb * exp(q.z * 0.004); gl_Position = projectionMatrix * q; gl_PointSize = c.a > 0.0 ? min(160.0, uH * c.a / max(1.0, -q.z)) : 0.0; }',
      fragmentShader:
        'varying vec3 vC; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC * pow(max(0.0, 1.0 - d), 2.2), 1.0); }',
    });
    this.gm = m;
    const p = new THREE.Points(g, m);
    p.frustumCulled = false;
    p.renderOrder = 9;
    this.scene.add(p);
    this.gg = g;
  }
  /** Soft dark patches under cars and people. The low sun throws shadows far to the side, these glue things to the ground. */
  contact() {
    const M = (this.blobs ??= (() => {
      const m = new THREE.InstancedMesh(
        new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          blending: THREE.MultiplyBlending,
          premultipliedAlpha: true,
          vertexShader: `varying vec2 vQ; varying float vA; void main(){ vQ = position.xz; vA = instanceColor.r; vec4 p = viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0); p.xyz *= 0.982; gl_Position = projectionMatrix * p; }`,
          fragmentShader: `varying vec2 vQ; varying float vA; void main(){ vec2 q = abs(vQ); float d = mix(max(q.x, q.y), length(q), 0.55); gl_FragColor = vec4(vec3(1.0 - vA * smoothstep(1.0, 0.5, d)), 1.0); }`,
        }),
        64,
      );
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(64 * 3), 3);
      m.frustumCulled = false;
      m.renderOrder = 2;
      this.scene.add(m);
      return m;
    })());
    const m4 = this._bm ?? (this._bm = new THREE.Matrix4()),
      P = this._bp ?? (this._bp = new THREE.Vector3()),
      S = this._bs ?? (this._bs = new THREE.Vector3()),
      C = this.cam.position,
      o = this._bo ?? (this._bo = {});
    let n = 0;
    const put = (q, sx, sz, a) => {
      const d = Math.hypot(P.x - C.x, P.z - C.z),
        g = this.T.ground(P.x, P.z, o).y,
        up = P.y - g;
      a *= 1 - smooth(38, 60, d);
      if (up > 0.35 && up < 4 && !this.nearFloor(P)) {
        a *= 1 - smooth(0.35, 1.8, up);
        P.y = g;
      } else if (Math.abs(up) < 0.12) P.y = Math.max(P.y, g);
      if (a < 0.02 || n >= 64) return;
      P.y += 0.03;
      M.setMatrixAt(n, m4.compose(P, q, S.set(sx, 1, sz)));
      M.instanceColor.setX(n++, a);
    };
    for (const c of this.cars.values()) {
      if (!c.g.visible) continue;
      const s = c.spec.shape,
        z = -(s.f + s.b) / 2;
      P.copy(c.place(0, 0, z));
      put(c.quat, s.hw + 0.4, (s.f - s.b) / 2 + 0.36, 0.8);
    }
    for (const r of this.people.values()) {
      if (r.car || r.o?.car || !r.seen) continue;
      P.copy(r.pos);
      put(ZQ, 0.46, 0.46, 0.6);
    }
    M.count = n;
    M.instanceMatrix.needsUpdate = M.instanceColor.needsUpdate = true;
  }
  nearFloor(p) {
    return p.y - this.floorAt(p.x, p.y + 0.4, p.z, G.STATIC) < 0.2;
  }
  lighting(dt) {
    const N = this.sky.night,
      cands = [];
    let gi = 0;
    const put = (p, r, g, b, s) => {
      if (gi >= 72) return;
      this.gp.set([p.x, p.y, p.z], gi * 3);
      this.gc.set([r, g, b, s], gi * 4);
      gi++;
    };
    const C = this.cam.position;
    const glow = 0.25 + 0.75 * N;
    for (const c of this.cars.values()) {
      if (!c.g.visible) continue;
      const d = c.pos.distanceTo(C);
      if (c.lights > 0.05 && c.lights * c.o.w.battery >= 0) {
        cands.push({ d: this.me?.car === c ? -1 : d, c });
        if (!(this.me?.car === c))
          for (const l of c.model.lamps) {
            const p = c.place(...l),
              f = c.place(l[0], l[1], l[2] - 1);
            const fx = f.x - p.x,
              fz = f.z - p.z,
              dx = C.x - p.x,
              dz = C.z - p.z,
              k = Math.max(0, (fx * dx + fz * dz) / (Math.hypot(dx, dz) || 1));
            if (k > 0)
              put(p, 1.0 * k * glow * c.lights, 0.9 * k * glow * c.lights, 0.66 * k * glow * c.lights, 1.1 + k);
          }
        for (const s of [-1, 1]) {
          const S = c.spec.shape,
            p = c.place(s * S.hw * 0.84, S.sill + 0.34, -S.b + 0.06),
            dx = C.x - p.x,
            dz = C.z - p.z,
            b = qRot(c.quat, 0, 0, 1),
            k = Math.max(0, (b.x * dx + b.z * dz) / (Math.hypot(dx, dz) || 1));
          if (k > 0) put(p, 0.8 * k * glow * (c.flags & 2 ? 2 : 1), 0.06 * k, 0.03 * k, 0.9);
        }
      } else if (c.flags & 2 && N > 0.1)
        for (const s of [-1, 1])
          put(
            c.place(s * c.spec.shape.hw * 0.84, c.spec.shape.sill + 0.34, -c.spec.shape.b + 0.06),
            0.8 * glow,
            0.05,
            0.03,
            0.9,
          );
    }
    if (this.torch && this.me && !this.me.car) cands.push({ d: 0, t: this.me });
    for (const r of this.people.values())
      if (r.tool === 2 && r.seen) {
        cands.push({ d: r.pos.distanceTo(C), r });
        put(
          { x: r.pos.x - Math.sin(r.yaw) * 0.4, y: r.pos.y + 1.2, z: r.pos.z - Math.cos(r.yaw) * 0.4 },
          0.9 * glow,
          0.85 * glow,
          0.7 * glow,
          0.5,
        );
      }
    cands.sort((a, b) => a.d - b.d);
    this.spots_.forEach((l, i) => {
      const q = cands[i];
      if (!q || q.d > 150) {
        l.intensity = 0;
        return;
      }
      if (q.c) {
        const S = q.c.spec.shape,
          p = q.c.place(0, S.nose, -S.f - 0.15),
          t = q.c.place(0, S.nose - 1.15, -S.f - 24);
        l.position.set(p.x, p.y, p.z);
        l.target.position.set(t.x, t.y, t.z);
        l.angle = 0.58;
        l.distance = 110;
        l.intensity = 520 * q.c.lights * (0.3 + 0.7 * N);
      } else {
        const m = q.t ?? q.r,
          y = q.t ? this.cam.position.y : m.pos.y + 1.4,
          pi = q.t ? m.pitch : m.pitch,
          ya = m.yaw;
        l.position.set(m.pos.x, y - 0.12, m.pos.z);
        l.target.position.set(
          m.pos.x - Math.sin(ya) * Math.cos(pi) * 9,
          y + Math.sin(pi) * 9,
          m.pos.z - Math.cos(ya) * Math.cos(pi) * 9,
        );
        l.angle = 0.42;
        l.distance = 34;
        l.intensity = 60 * (0.35 + 0.65 * N);
      }
      l.target.updateMatrixWorld();
    });
    const fires = [];
    if (N > 0.05)
      for (const h of this.houses)
        if (h.near)
          for (const f of h.on) {
            if (!f.D.lh || h.isInside(f.f.p)) continue;
            const p = { x: f.w.x, y: f.w.y + f.D.lh, z: f.w.z },
              fl =
                f.D.f === 'lamp' ? 1 : 0.8 + Math.sin(this.time * 11 + f.w.x) * 0.12 + Math.sin(this.time * 17) * 0.08;
            put(p, 0.9 * N * fl, 0.55 * N * fl, 0.24 * N * fl, 1.5);
            fires.push({ p, fl, d: Math.hypot(p.x - C.x, p.z - C.z) });
          }
    fires.sort((a, b) => a.d - b.d);
    this.points_.forEach((l, i) => {
      const q = fires[i];
      if (!q) {
        l.intensity = 0;
        return;
      }
      l.position.set(q.p.x, q.p.y + 0.35, q.p.z);
      l.intensity = 9 * N * q.fl;
    });
    U.uLit.value = this.spots_.some((l) => l.intensity > 0) || this.points_.some((l) => l.intensity > 0) ? 1 : 0;
    for (; gi < 72; gi++) this.gc[gi * 4 + 3] = 0;
    this.gg.attributes.position.needsUpdate = true;
    this.gg.attributes.c.needsUpdate = true;
  }

  // ---- sessions
  enter(ses) {
    this.exit();
    this.ses = ses;
    this.playing = true;
    this.torch = false;
    this.nozzle = null;
    this.decor = false;
    this.me = new Me(this);
    this.houses = PLOTS.map((_, i) => new HouseUnit(this, i));
    const S = ses.S;
    for (const c of ['cars', 'items', 'trees', 'jobs', 'players'])
      for (const id in S[c]) this.changed(c, id, S[c][id], true, S[c][id]);
    const p = ses.self,
      P = p.h >= 0 ? PLOTS[p.h] : PLOTS[0],
      last = ses.host?.S.players[ses.pid]?._pos;
    const at = p.h >= 0 ? P.porch : { x: -520, y: 26, z: -345 };
    if (last && ses.resume)
      this.me.spawn(last[0], Math.max(last[1], this.T.height(last[0], last[2])) + 0.1, last[2], last[3]);
    else this.me.spawn(at.x, at.y + 0.1, at.z, P.yaw + Math.PI);
    this.me.sync();
    this.sky.min = null;
  }
  exit() {
    if (!this.playing) return;
    this.playing = false;
    for (const m of [this.cars, this.items, this.people, this.trees, this.lawns, this.fares]) {
      for (const u of m.values()) u.dispose();
      m.clear();
    }
    for (const h of this.houses) {
      h.g.removeFromParent();
      h.sale.removeFromParent();
      for (const d of h.doors) {
        d.h.removeFromParent();
        this.ph.world.removeCollider(d.col, false);
      }
      for (const c of h.cols.values()) this.ph.world.removeCollider(c, false);
    }
    this.houses = [];
    this.me.view.removeFromParent();
    this.me.ghost.removeFromParent();
    this.me.mower?.removeFromParent();
    this.me.tools.line.removeFromParent();
    this.me.tools.bob.removeFromParent();
    this.ph.world.removeRigidBody(this.me.rb);
    this.me = null;
    this.hose.visible = false;
    this.audio.setRadios([]);
    this.audio.motor(null);
    this.audio.cars([]);
    this.audio.inCar = null;
    this.ses = null;
  }
  /** An entity changed: bring its view in line */
  changed(c, id, o, isNew, v, prev) {
    if (!this.playing) return;
    if (c === 'cars') {
      let u = this.cars.get(+id);
      if (!u) this.cars.set(+id, (u = new CarUnit(this, id, o)));
      else u.sync(v);
      if (isNew) for (const i of this.items.values()) if (i.o.l === 'c' && i.o.car === +id) i.sync({ l: 1 });
      if (v.sale !== undefined || isNew) this.priceTag(u);
      this.me.sync();
    } else if (c === 'items') {
      let u = this.items.get(+id);
      if (!u) this.items.set(+id, (u = new ItemUnit(this, id, o)));
      else u.sync(v);
      if (this.me.heldId === +id || o.by === this.ses.pid) this.me.sync();
      this.ui.pockets?.();
    } else if (c === 'players') {
      if (id === this.ses.pid) {
        this.me.sync();
        this.ui.money?.(o, prev);
      } else {
        let u = this.people.get(id);
        if (o.on && !u) this.people.set(id, new Remote(this, id, o));
        else if (!o.on && u) {
          u.dispose();
          this.people.delete(id);
        } else u?.sync(o);
      }
      this.ui.party?.();
    } else if (c === 'houses') {
      const h = this.houses[id];
      if (h && (isNew || v.li !== undefined || v.o !== undefined)) h.dirty = true;
    } else if (c === 'furn') {
      const h = this.houses[o.h];
      if (h) h.dirty = true;
      if (prev?.h !== undefined && this.houses[prev.h]) this.houses[prev.h].dirty = true;
    } else if (c === 'trees') {
      let u = this.trees.get(+id);
      if (!u) this.trees.set(+id, new ChopTree(this, +id, o));
      else {
        u.o = o;
        u.sync();
      }
    } else if (c === 'jobs') {
      if (o.t === 'mow') {
        let u = this.lawns.get(+id);
        if (!u) {
          u = new Lawn(this, o);
          u.id = +id;
          this.lawns.set(+id, u);
        } else u.sync();
      }
      if (o.t === 'taxi') this.fare(+id, o);
      this.ui.jobs?.();
    } else if (c === 'meta') this.ui.meta?.(o);
  }
  gone(c, id, o) {
    if (!this.playing) return;
    const m = { cars: this.cars, items: this.items, jobs: this.lawns }[c];
    m?.get(+id)?.dispose();
    m?.delete(+id);
    if (c === 'cars') this.me.sync();
    if (c === 'jobs') {
      this.fares.get(+id)?.dispose();
      this.fares.delete(+id);
      this.ui.jobs?.();
    }
    if (c === 'furn' && o) {
      if (this.houses[o.h]) this.houses[o.h].dirty = true;
    }
    if (c === 'items') {
      this.me.sync();
      this.ui.pockets?.();
    }
  }
  fare(id, o) {
    let u = this.fares.get(id);
    if (u && u.st !== o.st) {
      u.dispose();
      u = null;
      this.fares.delete(id);
    }
    if (u) return;
    const s = this.env.stops[o.at];
    if (o.st === 'wait') {
      const n = new Npc(this, {
        role: 'fare',
        x: s.x + 0.6,
        y: this.T.ground(s.x + 0.6, s.z, {}).y,
        z: s.z,
        yaw: o.seed,
        wave: true,
      });
      const f = this.floorAt(s.x + 0.6, n.n.y + 1.5, s.z);
      if (f > n.n.y) n.b.g.position.y = f;
      n.st = 'wait';
      this.fares.set(id, n);
    } else if (o.st === 'ride') {
      const b = new Person(this.scene, lookOf(o.seed % 12, o.seed));
      this.fares.set(id, {
        st: 'ride',
        b,
        o,
        update: (dt) => {
          const c = this.cars.get(o.car);
          if (!c) return;
          const q = c.model.seats[o.seat],
            p = c.place(q.x, q.y - 0.02, q.z + 0.12);
          b.g.position.set(p.x, p.y, p.z);
          b.g.quaternion.copy(c.quat);
          b.pose(4, dt, 0, 0, this.time);
        },
        dispose: () => b.dispose(),
      });
      if (this.cars.get(o.car)?.local) this.mood = 1;
    }
  }
  priceTag(u) {
    u.tag?.removeFromParent();
    u.tag = null;
    const s = u.o.sale;
    if (!s) return;
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 64;
    const x = c.getContext('2d');
    x.fillStyle = '#f0e6c4';
    x.fillRect(0, 0, 128, 64);
    x.fillStyle = '#8c2a1e';
    x.font = 'bold 34px "Trebuchet MS", sans-serif';
    x.textAlign = 'center';
    x.fillText(s.price, 64, 34);
    x.font = 'bold 15px "Trebuchet MS", sans-serif';
    x.fillText(u.spec.gearbox === 'auto' ? 'AUTOMATIC' : 'MANUAL', 64, 55);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const S = u.spec.shape,
      m = new THREE.Mesh(
        new THREE.PlaneGeometry(0.62, 0.31),
        new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide, color: '#cfcac0' }),
      );
    m.position.set(0, S.roof + 0.2, -(S.zWs + S.zRoofB) / 2);
    m.rotation.y = Math.PI;
    u.g.add(m);
    u.tag = m;
  }
  cargoOf(id) {
    let k = 0;
    for (const u of this.items.values()) if (u.o.l === 'c' && u.o.car === id) k += itemKg(u.o);
    return k;
  }
  spill(car, m) {
    const C = car.model.cargo,
      up = qRot(car.quat, 0, 1, 0).y;
    if (!(C.open || car.o.dm & 32) || (m < 7 && up > 0.3)) return;
    for (const u of this.items.values())
      if (u.o.l === 'c' && u.o.car === car.id && (up < 0.3 || Math.random() < 0.35)) {
        const p = car.place(u.o.p[0], u.o.p[1] + 0.35, u.o.p[2]);
        u.throwV = { x: car.vel.x, y: 2.5, z: car.vel.z };
        this.ses.act('spill', { i: u.id, p: [p.x, p.y, p.z], q: u.o.q });
      }
  }
  floorAt(x, y, z, f = G.STATIC | G.FURN) {
    const h = this.ph.cast(x, y, z, 0, -1, 0, 8, f);
    return h ? y - h.timeOfImpact : -99;
  }
  plotAt(x, z) {
    for (const h of this.houses) {
      const l = h.localOf(x, 0, z);
      if (Math.abs(l[0]) < PLOT.w / 2 && Math.abs(l[2]) < PLOT.d / 2) return h.i;
    }
    return -1;
  }
  mayHouse(h) {
    const H = this.ses.S.houses[h];
    return H.o === this.ses.pid || !!H.perm[this.ses.pid];
  }
  toolIn(kind) {
    let b = null;
    const S = this.ses.S.items,
      pid = this.ses.pid;
    for (const i in S) {
      const it = S[i];
      if (
        (it.l === 'i' || it.l === 'h') &&
        it.by === pid &&
        ITEMS[it.d].tool === kind &&
        (!b || ITEMS[it.d].tier > b.tier)
      )
        b = ITEMS[it.d];
    }
    return b;
  }

  // ---- what is under the crosshair
  findTarget() {
    const me = this.me,
      c = this.cam.position,
      d = me.aim(),
      S = this.ses.S,
      out = [];
    const P = me.pos;
    const near = (x, z, r) => Math.abs(x - P.x) < r && Math.abs(z - P.z) < r;
    for (const u of this.cars.values()) {
      if (!near(u.pos.x, u.pos.z, 7)) continue;
      u.spots(out, me);
      if (u.o.sale && me.car !== u) {
        const s = u.spec.shape,
          p = u.place(0, s.roof + 0.2, -(s.zWs + s.zRoofB) / 2);
        out.push({
          ...p,
          r: 0.45,
          label: `${u.spec.name}, ${u.o.sale.price} mk. Read the card`,
          use: () => this.ui.carCard(u),
        });
      }
    }
    if (me.car) {
      if (me.car.o.sale) {
        const m = me.car.model,
          p = me.car.place(m.steer.p[0], m.steer.p[1] - 0.02, m.steer.p[2]);
        out.push({ ...p, r: 0.1, label: 'Price, colours and test drive', use: () => this.ui.carCard(me.car) });
      }
    } else {
      for (const u of this.items.values()) {
        const o = u.o;
        if (o.l !== 'w' && o.l !== 'c') continue;
        let p = u.pos;
        if (o.l === 'c') {
          const k = this.cars.get(o.car);
          if (!k || !near(k.pos.x, k.pos.z, 7)) continue;
          if (!k.model.cargo.open && !(k.o.dm & 32)) continue;
          const b = me.box(o),
            w = k.place(b.x, b.y + b.h / 2, b.z);
          p = w;
        } else if (!near(p.x, p.z, 4)) continue;
        const m = Math.max(...u.size);
        out.push({
          x: p.x,
          y: p.y,
          z: p.z,
          r: clamp(m * 0.45, 0.16, 0.5),
          label: `Pick up: ${itemName(o)}${o.job ? ` for ${o.v}` : ''}${o.d === 'jerrycan' ? ` (${round(o.v || 0, 1)} l)` : ''}`,
          item: u,
          use: me.held ? null : () => this.ses.do('take', { i: u.id }),
        });
      }
      for (const s of this.D.spots) {
        if (!near(s.x, s.z, 4.5)) continue;
        const q = this.spotAction(s);
        if (q) out.push({ x: s.x, y: s.y, z: s.z, r: s.r, ...q });
      }
      for (const h of this.houses) {
        if (!h.near) continue;
        for (const q of h.doors) {
          if (!near(q.x, q.z, 5)) continue;
          const open = !!(S.houses[h.i].dr & (1 << q.b));
          const a = q.d.up
            ? null
            : (() => {
                const an = q.d.yaw + q.a * 1.75,
                  w = q.d.w * 0.8;
                return { x: q.d.x + Math.cos(an) * w, z: q.d.z - Math.sin(an) * w };
              })();
          out.push({
            x: a ? a.x : q.x,
            y: q.d.up ? q.y + q.a * 0.9 : q.y,
            z: a ? a.z : q.z,
            r: q.d.up ? 0.9 : 0.42,
            label: `${open ? 'Close' : 'Open'} ${q.d.up ? 'garage' : 'door'}`,
            use: () => {
              this.ses.do('door', { h: h.i, b: q.b });
              this.audio.play('click', q);
            },
          });
        }
        const sw = h.worldOf([-2.75, 1.6, 11.55]);
        if (near(sw.x, sw.z, 3))
          out.push({
            ...sw,
            r: 0.14,
            label: S.houses[h.i].li ? 'Lights off' : 'Lights on',
            use: () => {
              this.ses.do('hlight', { h: h.i });
              this.audio.play('click', sw);
            },
          });
        const dec = this.decor && this.mayHouse(h.i);
        for (const f of h.list ?? []) {
          if (!near(f.w.x, f.w.z, 4.5) || +f.id === me.moving) continue;
          const D = f.D,
            sz = D.size,
            y = f.w.y + Math.min(sz[1] / 2, 1.2);
          if (dec)
            out.push({
              x: f.w.x,
              y,
              z: f.w.z,
              r: clamp(Math.max(sz[0], sz[1], sz[2]) * 0.42, 0.18, 0.8),
              label: `${D.n}: ${this.key('use')} move, ${this.key('pack')} box up, ${this.key('sell')} sell for ${Math.round(D.price / 2)} mk`,
              furn: f,
              use: () => {
                me.moving = +f.id;
                h.dirty = true;
                this.audio.play('whoosh', me.pos, 0.4);
              },
            });
          else if (D.f && D.f !== 'seat')
            out.push({
              x: f.w.x,
              y,
              z: f.w.z,
              r: clamp(Math.max(sz[0], sz[1]) * 0.42, 0.16, 0.7),
              label: this.useLabel(f),
              use: () => {
                this.ses.do('use', { f: +f.id });
                this.audio.play('click', me.pos);
              },
            });
        }
      }
      for (const [q, u] of this.people) {
        if (!u.seen || !near(u.pos.x, u.pos.z, 3.5) || S.players[q].car) continue;
        const n = S.players[q].n;
        out.push({
          x: u.pos.x,
          y: u.pos.y + 1.1,
          z: u.pos.z,
          r: 0.42,
          label: me.held ? `Hand to ${n}` : `${n}: money and keys`,
          use: me.held ? () => this.ses.do('handover', { i: me.heldId, to: q }) : () => this.ui.people(q),
        });
      }
    }
    const lim = me.car ? 1.6 : 3.1;
    const wall = me.car ? null : this.ph.cast(c.x, c.y, c.z, d.x, d.y, d.z, lim + 0.6, G.STATIC);
    const max = wall ? wall.timeOfImpact + 0.45 : 9;
    let best = null,
      bs = 1;
    for (const s of out) {
      const vx = s.x - c.x,
        vy = s.y - c.y,
        vz = s.z - c.z,
        t = vx * d.x + vy * d.y + vz * d.z;
      if (t < 0.05 || t - s.r > lim || t > max + s.r * 0.5) continue;
      const q = Math.hypot(vx - d.x * t, vy - d.y * t, vz - d.z * t) / s.r;
      const v = q * 0.8 + t * 0.06;
      if (q < 1 && v < bs) {
        bs = v;
        best = s;
      }
    }
    return best;
  }
  useLabel(f) {
    const on = f.f.on;
    return {
      bed: this.ses.self.zz ? 'Get up' : 'Go to bed (morning comes when everyone sleeps)',
      lamp: on ? 'Lamp off' : 'Lamp on',
      tv: on ? 'TV off' : 'Watch the test card',
      radio: ['Radio on', 'Next station', 'Next station', 'Radio off'][on],
      fridge: on ? 'Close the fridge' : 'Look for something edible',
      fire: on ? 'Put out the fire' : 'Light the fire',
      bbq: on
        ? this.me.held && this.def(this.me.held).fish
          ? 'Grill the fish'
          : 'Put out the coals'
        : 'Light the barbecue',
    }[f.D.f];
  }
  spotAction(s) {
    const me = this.me,
      h = me.held,
      ses = this.ses;
    switch (s.kind) {
      case 'buy':
        return {
          label: `${(ITEMS[s.item] ?? FURN[s.item]).n}, ${(ITEMS[s.item] ?? FURN[s.item]).price} mk`,
          use: () => this.ui.tag(s.item, s.shop),
        };
      case 'counter':
        return {
          label:
            h && this.resale(h, s.shop)
              ? `Sell ${itemName(h)} back for ${this.resale(h, s.shop)} mk`
              : 'Talk to the shopkeeper',
          use: h && this.resale(h, s.shop) ? () => ses.do('resell', { shop: s.shop }) : () => this.ui.shop(s.shop),
        };
      case 'jobs':
        return { label: 'Read the job board', use: () => this.ui.board() };
      case 'dealer':
        return {
          label: s.lot === 'new' ? 'Ask about new cars' : 'Ask Len about a car',
          use: () => this.ui.dealer(s.lot),
        };
      case 'garage':
        return {
          label: 'Talk to Osk about a car',
          use: () => {
            let b = null;
            for (const c of this.cars.values())
              for (const y of s.bays) if (Math.hypot(c.pos.x - y.x, c.pos.z - y.z) < 3.4 && !c.o.sale) b = c;
            b ? this.ui.garage(b) : this.ui.toast('Osk: "Drive it into the hall and I’ll have a look."');
          },
        };
      case 'sellscrap':
        return { label: 'Pull the lever: sell what is on the scale', use: () => ses.do('sellzone', { z: 'scale' }) };
      case 'sellwood':
        return { label: 'Sell the wood in the marked box', use: () => ses.do('sellzone', { z: 'woodpile' }) };
      case 'sellfish':
        return { label: 'Sell fish', use: () => ses.do('sellfish') };
      case 'pump':
        if (h?.d === 'jerrycan')
          return { label: `Fill the can (${round(h.v || 0, 1)} / 15 l). Hold`, hold: 'can', use: null };
        if (this.nozzle) return { label: 'Hang up the nozzle', use: () => this.hangUp() };
        return {
          label: `Take the nozzle (${FUEL_PRICE} mk per litre)`,
          use: () => {
            if (h) {
              this.ui.toast('You need a free hand for that.', true);
              return;
            }
            this.nozzle = { x: s.x, y: s.y, z: s.z, sum: 0, acc: 0 };
            this.audio.play('click', me.pos);
          },
        };
      default:
        return null;
    }
  }
  resale(it, shop) {
    const k = it.d === 'box' ? it.v : it.d,
      d = ITEMS[k] ?? FURN[k];
    return d.shop === shop && d.price ? Math.round(d.price * 0.5 * (d.part ? (it.v ?? 1) : 1)) : 0;
  }
  hangUp() {
    const n = this.nozzle;
    if (!n) return;
    if (n.acc > 0.02 && n.car) this.pump(n, true);
    else if (n.sum > 0)
      this.ui.receipt([[`${round(n.sum, 1)} l petrol`, round(n.sum * FUEL_PRICE, 1)]], round(n.sum * FUEL_PRICE, 1));
    this.nozzle = null;
    this.hose.visible = false;
    this.audio.play('click', this.me.pos);
  }
  pump(n, end) {
    const l = n.acc;
    n.acc = 0;
    n.sum += l;
    this.ses.act('fuelup', { c: n.car, l, end, sum: n.sum }).then((r) => {
      if (!r.ok) {
        n.sum -= l;
        n.stop = true;
        this.ui.toast(r.msg, true);
      }
    });
  }

  interact(dt) {
    const I = this.input,
      me = this.me;
    const placing = me.placing(dt, I);
    let t = placing ? null : this.findTarget();
    const drop = !placing && !t && me.held && !ITEMS[me.held.d].tool;
    let used = !!t;
    const tk = me.held ? me.target() : null;
    const loadCar = tk?.car && me.held && !t?.hold; // holding to pour or scrub wins over loading
    if (loadCar && t && (t.item || t.door === undefined)) t = null;
    if (t && I.was('use') && t.use) {
      t.use();
      this.audio.play('ui');
    }
    if (!me.car && placing) {
      if (I.was('use')) me.confirmPlace();
      if (I.was('alt')) {
        if (me.moving) me.cancelMove();
        else me.drop(false);
      }
      if (I.was('drop') && !me.moving) me.drop(false);
    }
    this.holdIgn = false;
    const holding = I.is('use') && t?.hold ? t.hold : null;
    if (holding === 'ignition') this.holdIgn = true;
    if (holding === 'fuel') {
      if (this.nozzle) {
        const n = this.nozzle,
          c = t.car;
        n.car = c.id;
        if (!n.stop && c.o.fuel < c.spec.tank - 0.05) {
          n.acc += dt * 2.4;
          if (n.acc > 1.2) this.pump(n);
          if ((n.sn = (n.sn ?? 0) + dt) > 0.7) {
            n.sn = 0;
            this.audio.play('pour', c.pos, 0.6);
          }
        }
      } else if (me.held?.d === 'jerrycan') {
        this.pa = (this.pa ?? 0) + dt * 2.2;
        if (this.pa > 1) {
          this.ses.do('pour', { c: t.car.id, l: this.pa });
          this.pa = 0;
          this.audio.play('pour', t.car.pos, 0.6);
        }
      }
    } else if (holding === 'can') {
      this.pa = (this.pa ?? 0) + dt * 2.2;
      if (this.pa > 1) {
        if ((me.held.v || 0) < 14.95) {
          this.ses.do('fuelup', { can: me.heldId, l: this.pa });
          this.audio.play('pour', me.pos, 0.6);
        }
        this.pa = 0;
      }
    } else if (holding === 'scrub') {
      const mv = Math.hypot(I.dx, I.dy);
      this.sc = (this.sc ?? 0) + mv * 0.00006;
      if (mv > 6 && Math.random() < dt * 7) {
        this.audio.play('scrub', t.car.pos);
        const p = this.cam.position,
          a = me.aim();
        this.puff(p.x + a.x * 1.2, p.y + a.y * 1.2, p.z + a.z * 1.2, 2, [0.85, 0.9, 0.95]);
      }
      if (this.sc > 0.03) {
        this.ses.act('scrub', { c: t.car.id, v: this.sc });
        this.sc = 0;
      }
      me.swingT = 0.4 + Math.sin(this.time * 11) * 0.3 * Math.min(1, mv / 10);
    } else {
      this.pa = 0;
      if (this.nozzle) this.nozzle.stop = false;
    }
    if (this.nozzle && (me.car || Math.hypot(this.nozzle.x - me.pos.x, this.nozzle.z - me.pos.z) > 6.5)) this.hangUp();
    if (!me.car && !placing) {
      if (me.held) {
        if (I.was('drop') || ((drop || loadCar) && I.was('use') && !(t?.use || t?.hold))) me.drop(false);
        else if (I.was('alt') && ITEMS[me.held.d].tool !== 'mower') me.drop(true);
        if (I.was('rotate')) me.orient = (me.orient + 1) % 4;
        if (I.was('up') && me.held && ITEMS[me.held.d].pocket) this.ses.do('pocket');
      }
      if (t?.furn) {
        if (I.was('pack')) this.ses.do('pack', { f: +t.furn.id });
        if (I.was('sell')) this.ses.do('sellfurn', { f: +t.furn.id });
      }
      if (I.digit) {
        const l = this.ui.pocketList?.() ?? [];
        const q = l[I.digit - 1];
        if (q) this.ses.do('draw', { i: +q });
        else if (me.held && ITEMS[me.held.d].pocket) this.ses.do('pocket');
      }
    }
    if (I.was('decorate') && !me.car) {
      const h = this.plotAt(me.pos.x, me.pos.z);
      if (h < 0 || !this.mayHouse(h))
        this.ui.toast('Decorate mode works in your own house, or where you were given the key.', true);
      else {
        this.decor = !this.decor;
        if (!this.decor && me.moving) me.cancelMove();
        this.ui.toast(this.decor ? 'Decorate mode on: click furniture to move it.' : 'Decorate mode off.');
      }
    }
    if (I.was('enter')) this.getInOut(t);
    if (I.was('lights')) {
      if (me.car) {
        if (me.seat === 0) {
          this.ses.do('carlight', { c: me.car.id });
          this.audio.play('click', me.car.pos);
        }
      } else if (this.toolIn('torch')) {
        this.torch = !this.torch;
        this.audio.play('click', me.pos);
      } else this.ui.toast('You have no torch. The hardware store does.');
    }
    if (me.car && me.seat < 2 && I.was('radio')) this.ses.do('cartune', { c: me.car.id });
    if (I.was('recover')) this.recover(t);
    if (me.car?.local) {
      const v = me.car.v;
      if (I.was('up')) this.shift(v, 1);
      if (I.was('down')) this.shift(v, -1);
      me.car.horn = I.is('horn');
    }
    this.taxi(I, t);
    me.tools.update(dt, I, used || placing || !!loadCar);
    this.target = t;
    let p = null;
    if (placing)
      p =
        me.place?.bad ??
        `${this.key('use')} place, wheel or ${this.key('rotate')} turn, ${this.key('alt')} ${me.moving ? 'cancel' : 'put the box down'}`;
    else if (t) p = t.label;
    else if (loadCar)
      p =
        tk.bad ??
        `Load into the ${tk.car.spec.shape.style === 'pickup' ? 'bed' : 'boot'} (${this.key('rotate')} turns it)`;
    else if (this.fareHint) p = this.fareHint;
    else if (this.nozzle)
      p = `Nozzle: hold ${this.key('use')} on the fuel cap. ${round(this.nozzle.sum + this.nozzle.acc, 1)} l, ${round((this.nozzle.sum + this.nozzle.acc) * FUEL_PRICE, 1)} mk`;
    else if (me.held) p = me.tools.hint() ?? null;
    this.ui.prompt(p, t?.f ? `${this.key('enter')} ${t.f.toLowerCase()}` : null, !!t);
    const g = (me.ghost2 ??= (() => {
      const m = new THREE.Mesh(modelGeo('stool'), me.ghost.material.clone());
      m.visible = false;
      this.scene.add(m);
      return m;
    })());
    g.visible = !!(loadCar && !tk.bad && me.held);
    if (g.visible) {
      g.geometry = modelGeo(me.held.d, me.held.v);
      g.material.color.set('#a8e8a0');
      const w = tk.car.place(tk.p[0], tk.p[1] + tk.y0, tk.p[2]);
      g.position.set(w.x, w.y, w.z);
      g.quaternion.copy(tk.car.quat).multiply(this._q.set(...tk.q));
    }
  }
  shift(v, d) {
    const ok = v.shift(d);
    if (ok) this.audio.play('click', this.me.car.pos, 0.8);
    else if (v.s.gearbox !== 'auto' && d < 0 && v.gear === 0) this.audio.play('ratchet', this.me.car.pos, 0.5);
  }
  getInOut(t) {
    const me = this.me,
      ses = this.ses;
    if (me.car) {
      const c = me.car,
        b = me.seatDoor();
      if (c.speed > 6) {
        this.ui.toast('Slow down first.', true);
        return;
      }
      const was = b >= 0 && c.o.dm & (1 << b);
      if (b >= 0 && !was) {
        ses.act('cardoor', { c: c.id, b });
        this.audio.door(c.pos, b, true);
        setTimeout(() => {
          if (this.ses === ses && this.cars.get(c.id)?.o.dm & (1 << b)) ses.act('cardoor', { c: c.id, b });
        }, 950);
      }
      ses.do('exit');
      return;
    }
    let u = t?.car,
      bit = t?.door;
    if (!u || bit === undefined || bit > 3) {
      let bd = 2.1;
      u = null;
      for (const c of this.cars.values()) {
        if (Math.hypot(c.pos.x - me.pos.x, c.pos.z - me.pos.z) > 6) continue;
        for (const h of c.hinges) {
          if (h.bit > 3) continue;
          const p = c.place(...c.model.parts[h.n].handle),
            d = Math.hypot(p.x - me.pos.x, p.z - me.pos.z);
          if (d < bd) {
            bd = d;
            u = c;
            bit = h.bit;
          }
        }
      }
      if (!u) return;
    }
    if (me.held && !ITEMS[me.held.d].pocket) {
      this.ui.toast('Put that down first, or load it in the boot.', true);
      return;
    }
    const S = u.o.seats,
      two = u.model.doors.length === 2;
    let s = bit;
    if (two && S.length > 2 && S[s]) s += 2;
    if (!two && s >= 2 && S[s] && S.length > 4 && !S[4]) s = 4;
    if (S[s] === undefined || S[s]) {
      this.ui.toast('That seat is taken.', true);
      return;
    }
    const go = () => ses.do('enter', { c: u.id, s });
    const open = u.o.dm & (1 << bit);
    if (!open) {
      ses.act('cardoor', { c: u.id, b: bit });
      this.audio.door(u.pos, bit, true);
      setTimeout(() => {
        if (this.ses === ses && this.cars.get(u.id)?.o.dm & (1 << bit)) ses.act('cardoor', { c: u.id, b: bit });
      }, 1000);
      setTimeout(go, 260);
    } else go();
    if (me.held) ses.act('pocket');
  }
  recover(t) {
    const me = this.me;
    let u = me.car ?? t?.car;
    if (!u) {
      let b = 6;
      for (const c of this.cars.values()) {
        const d = Math.hypot(c.pos.x - me.pos.x, c.pos.z - me.pos.z);
        if (d < b) {
          b = d;
          u = c;
        }
      }
    }
    if (!u || (u.driver && !u.local)) {
      this.ui.toast('Stand next to your car.', true);
      return;
    }
    if (u.speed > 2) {
      this.ui.toast('It is still moving.', true);
      return;
    }
    const f = qRot(u.quat, 0, 0, -1),
      yaw = Math.atan2(-f.x, -f.z),
      r = this.T.nearRoad(u.pos.x, u.pos.z, 9);
    let x = u.pos.x,
      z = u.pos.z;
    const up = qRot(u.quat, 0, 1, 0).y;
    if (up > 0.7 && r) {
      const R = r.r;
      x = R.x[r.i];
      z = R.z[r.i];
    }
    const y = Math.max(this.T.ground(x, z, {}).y, this.floorAt(x, u.pos.y + 1.5, z)) + 0.35;
    this.ses
      .do('recover', {
        c: u.id,
        p: [round(x, 2), round(Math.max(y, 4.6), 2), round(z, 2)],
        q: [0, round(Math.sin(yaw / 2), 4), 0, round(Math.cos(yaw / 2), 4)],
      })
      .then((q) => q.ok && this.audio.play('thud', u.pos));
  }
  taxi(I, t) {
    this.fareHint = null;
    const me = this.me,
      c = me.car;
    if (!c?.local || !c.o.taxi) return;
    const J = this.ses.S.jobs;
    let ride = null;
    for (const id in J) if (J[id].t === 'taxi' && J[id].st === 'ride' && J[id].car === c.id) ride = +id;
    if (ride) {
      const v = c.v,
        g = Math.hypot(v.gLat, v.gLong);
      this.mood = clamp((this.mood ?? 1) - Math.max(0, g - 0.42) * FIX * 0.55, 0, 1);
      if (c.lastHit && this.time - c.lastHit < 0.05) this.mood = Math.max(0, this.mood - 0.12);
      const s = this.env.stops[J[ride].to];
      if (Math.hypot(s.x - c.pos.x, s.z - c.pos.z) < 20) {
        if (c.speed < 1) {
          this.fareHint = `${this.key('use')} let them out`;
          if (I.was('use') && !t) this.ses.do('fare', { j: ride, mood: this.mood });
        } else this.fareHint = 'Stop here';
      }
      return;
    }
    for (const id in J) {
      const j = J[id];
      if (j.t !== 'taxi' || j.st !== 'wait') continue;
      const s = this.env.stops[j.at];
      if (Math.hypot(s.x - c.pos.x, s.z - c.pos.z) < 13) {
        if (c.speed < 1) {
          this.fareHint = `${this.key('use')} pick up ${j.from}, to ${this.env.stopName(j.to)} (${j.pay} mk)`;
          if (I.was('use') && !t) this.ses.do('fare', { j: +id });
        } else this.fareHint = 'Somebody wants a taxi. Stop here';
      }
    }
  }

  // ---- simulation
  step(live) {
    const dt = FIX,
      me = this.me,
      inp = live ? this.input : NOIN;
    this.world.trunksNear(me.pos);
    me.step(dt, inp);
    for (const c of this.cars.values()) c.step(dt);
    const mc = me.car?.local ? me.car : null;
    if (mc && mc.v.speed > 1.5)
      for (const c of this.cars.values()) {
        if (c === mc || c.driver) continue;
        const d = Math.hypot(c.pos.x - mc.pos.x, c.pos.z - mc.pos.z);
        if (d > 7.5) continue;
        if (!c.mine) {
          if (this.time - (c.asked ?? -9) > 2) {
            c.asked = this.time;
            this.ses.act('carclaim', { c: c.id });
          }
        } else if (c.mode === 'sleep' && d < 6.4) c.wake();
      }
    if ((mc && mc.v.speed > 2) || me.speed > 1) {
      const p = mc ? mc.pos : me.pos;
      for (const u of this.items.values())
        if (
          u.o.l === 'w' &&
          !u.mine &&
          Math.hypot(u.pos.x - p.x, u.pos.z - p.z) < (mc ? 5 : 1.1) &&
          this.time - (u.asked ?? -9) > 2
        ) {
          u.asked = this.time;
          this.ses.act('claimItem', { i: u.id });
        }
    }
    this.ph.step();
    for (const c of this.cars.values()) c.snap();
  }
  net(dt, now) {
    const ses = this.ses,
      me = this.me;
    this.sendT += dt;
    if (this.sendT < 1 / 15) return;
    this.sendT = 0;
    if (this.rested.length) ses.act('rest', { l: this.rested.splice(0) });
    const p = me.pos,
      pose = [round(p.x, 2), round(p.y, 2), round(p.z, 2), round(me.yaw, 3)];
    ses.host?.setPos(ses.pid, pose);
    if (!ses.net?.peers.size) return;
    const cars = [];
    for (const c of this.cars.values())
      if (c.mine && c.mode === 'dyn') {
        const b = c.v.body,
          q = b.rotation(),
          t = b.translation();
        cars.push({
          id: c.id,
          p: t,
          q,
          v: b.linvel(),
          av: b.angvel(),
          steer: c.v.steer,
          rpm: c.v.rpm,
          flags: c.flags,
          load: c.v.throttle,
          wh: c.v.wheels.map((w) => w.y),
          spin: c.v.wheels.map((w) => w.w),
          slip: Math.min(4, c.slip),
          gear: c.gear,
        });
      }
    const items = [];
    for (const u of this.items.values())
      if (u.o.l === 'w' && u.mine && u.rb && u.moved)
        items.push({ id: u.id, p: u.rb.translation(), q: u.rb.rotation() });
    const f = me.tools.fishing;
    ses.sendPose(
      encodePose(
        {
          sl: ses.self.sl,
          t: now,
          x: p.x,
          y: p.y,
          z: p.z,
          yaw: me.car ? me.lookY : me.yaw,
          pitch: me.car ? me.lookP : me.pitch,
          anim: me.anim,
          tool: f ? 1 : this.torch && !me.car ? 2 : 0,
          ax: f ? f.p.x : 0,
          az: f ? f.p.z : 0,
        },
        cars.slice(0, 12),
        items,
      ),
    );
  }
  onPose(pid, d) {
    if (!this.playing) return;
    this.people.get(pid)?.track.push(d.p.t, d.p);
    for (const c of d.cars) {
      const u = this.cars.get(c.id);
      if (u && !u.mine) {
        u.from = pid;
        u.track.push(d.p.t, c);
      }
    }
    for (const i of d.items) {
      const u = this.items.get(i.id);
      if (u && !u.mine && u.rb) {
        u.from = pid;
        u.track.push(d.p.t, i);
      }
    }
  }
  /** Runs while the tab is hidden: physics, rules and network keep going, nothing is drawn. */
  hidden() {
    if (!this.playing) return;
    const now = performance.now(),
      dt = Math.min(1.2, (now - (this.last ?? now)) / 1000);
    this.last = now;
    this.time += dt;
    this.acc = Math.min(this.acc + dt, 0.5);
    while (this.acc >= FIX) {
      this.acc -= FIX;
      this.step(false);
    }
    this.alpha = 1;
    for (const c of this.cars.values()) c.update(dt, now, this.cam);
    this.net(dt, now);
    this.ses?.tick(dt);
  }

  frame(now) {
    const dt = Math.min(0.1, (now - (this.last ?? now)) / 1000);
    this.last = now;
    this.time += dt;
    U.uTime.value = this.time % 3600;
    const t0 = performance.now();
    this.stats.fps = lerp(this.stats.fps, dt > 0 ? 1 / dt : 60, 0.06);
    const m = this.ses?.S?.meta.m,
      I = this.input;
    if (this.playing) {
      const live = I.enabled;
      if (live) this.me.look(I, dt);
      this.acc += dt;
      let n = 0;
      while (this.acc >= FIX && n++ < 7) {
        this.acc -= FIX;
        this.step(live);
      }
      if (this.acc > FIX) this.acc = 0;
      this.alpha = this.acc / FIX;
      const pt = performance.now();
      for (const c of this.cars.values()) c.update(dt, pt, this.cam);
      this.me.camera(this.cam, dt);
      if (live)
        try {
          this.interact(dt);
        } catch (e) {
          console.error(e);
          I.end();
        }
      for (const p of this.people.values()) p.update(dt, pt, this.cam);
      this.carried();
      for (const u of this.items.values()) u.update(dt, pt);
      for (const h of this.houses) h.update(dt, this.cam);
      for (const t of this.trees.values()) t.update(dt);
      for (const l of this.lawns.values()) l.update(this.cam);
      for (const f of this.fares.values()) f.update(dt, this.cam, this.time);
      this.net(dt, pt);
      this.dust(dt);
      this.min =
        this.min === undefined || Math.abs(this.min - m.t) > 3
          ? m.t
          : this.min + dt * 0.6 + (m.t - this.min) * dt * 0.2;
      this.rain = damp(this.rain ?? m.rain, m.rain, 0.8, dt);
      this.wet = damp(this.wet, this.rain > 0.08 ? 1 : 0, this.rain > 0.08 ? 0.09 : 0.012, dt);
      this.dawn = this.min > 270 && this.min < 500;
      this.sounds(dt);
      this.drawHose();
      this.ui.tick?.(dt);
    } else {
      this.menuCam(now / 1000);
      this.min = 1086 + Math.sin(now / 60000) * 40;
      this.rain = 0;
      this.wet = 0;
    }
    U.uWet.value = this.wet * 0.9;
    this.sky.update(this.min, this.rain, this.cam, this.me?.car ? this.me.car.vel : ZERO, dt, this.indoor ? 0 : 1);
    mats.world.userData.u.uLampScale.value = this.sky.night;
    mats.sign.userData.u.uLampScale.value = 1;
    const E = U.uEmit.value,
      N = this.sky.night;
    E[1] = 1;
    E[2] = N * 0.95;
    E[3] = N * 1.6;
    E[9] = 1.15 + Math.sin(this.time * 9) * 0.05;
    E[10] = 0.95 + Math.sin(this.time * 31) * 0.12;
    E[11] = 0.3 + N;
    this.lighting(dt);
    this.contact();
    for (const n of this.npcs) n.update(dt, this.cam, this.time);
    this.particles(dt);
    this.pm.uniforms.uH.value = this.gm.uniforms.uH.value = this.r.domElement.height * 0.9;
    this.world.glow.material.uniforms.uPx.value = this.r.domElement.height * 0.9;
    if (this.fovT !== undefined) {
      const f = damp(
        this.cam.fov,
        settings.fov + (this.me?.car?.local ? smooth(14, 45, this.me.car.speed) * 9 : 0),
        4,
        dt,
      );
      if (Math.abs(f - this.cam.fov) > 0.01) {
        this.cam.fov = f;
        this.cam.updateProjectionMatrix();
      }
    } else this.fovT = 1;
    this.world.update(this.cam);
    if (this.playing) {
      this.mirrors();
      this.autoRes(dt);
    }
    this.render();
    this.stats.ms = lerp(this.stats.ms, performance.now() - t0, 0.08);
    if (this.ses) this.ses.tick(dt);
    I.end();
  }
  render() {
    this.r.info.reset();
    this.r.render(this.scene, this.cam);
    this.stats.calls = this.r.info.render.calls;
    this.stats.tris = this.r.info.render.triangles;
  }
  menuCam(t) {
    // slow drift over the village at dusk
    const a = t * 0.028,
      x = -520 + Math.sin(a) * 34,
      z = -330 + Math.cos(a * 0.7) * 16;
    const y = Math.max(this.T.height(x, z), 24) + 3.4 + Math.sin(a * 1.3) * 0.8;
    this.cam.position.set(x, y, z);
    this.cam.lookAt(-516 + Math.sin(a * 0.6) * 12, 26.4, -432);
    this.cam.updateMatrixWorld();
    if (Math.abs(this.cam.fov - 58) > 0.1) {
      this.cam.fov = 58;
      this.cam.updateProjectionMatrix();
    }
    this.fovT = undefined;
  }
  mirrors() {
    const c = this.me.car;
    if (!c || !settings.mirrors || settings.quality === 'low' || this.me.seat > 1) return;
    if (!c.mir) {
      const M = c.model,
        mt = (this.mirMat ??= new THREE.MeshBasicMaterial({ map: this.mirrorRT.texture, color: '#d8d8d4' }));
      const quad = (a, b, u0, u1) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute(
          'position',
          new THREE.Float32BufferAttribute(
            [a[0], a[1], a[2] + 0.003, b[0], a[1], a[2] + 0.003, b[0], b[1], b[2] + 0.003, a[0], b[1], b[2] + 0.003],
            3,
          ),
        );
        g.setAttribute('uv', new THREE.Float32BufferAttribute([u1, 0, u0, 0, u0, 1, u1, 1], 2));
        g.setIndex([0, 1, 2, 0, 2, 3]);
        g.computeVertexNormals();
        return new THREE.Mesh(g, mt);
      };
      const inn = quad(M.mirror[0], M.mirror[1], 0, 1);
      inn.position.z = 0.004;
      c.mir = [inn];
      c.detail.add(inn);
      for (const n of ['door0', 'door1']) {
        const m = M.parts[n].mirror;
        if (!m) continue;
        const q = quad(m[0], m[1], n === 'door0' ? 0.45 : 0, n === 'door0' ? 1 : 0.55);
        q.position.z = 0.002;
        c.parts[n].add(q);
        c.mir.push(q);
      }
    }
    this.mf = ((this.mf ?? 0) + 1) % (this.q === QUALITY.high ? 2 : 4);
    if (this.mf) return;
    const S = c.spec.shape,
      p = c.place(0, S.style === 'van' || S.style === 'pickup' ? S.belt + 0.5 : S.belt + 0.25, -S.b + 0.25),
      t = c.place(0, S.belt - 0.1, -S.b + 12);
    const mc = this.mirrorCam;
    mc.position.set(p.x, p.y, p.z);
    mc.up.set(0, 1, 0);
    mc.lookAt(t.x, t.y, t.z);
    mc.updateMatrixWorld();
    const sh = this.r.shadowMap.autoUpdate,
      g = this.world.grassMesh.visible,
      tv = this.me.view.visible;
    this.r.shadowMap.autoUpdate = false;
    this.world.grassMesh.visible = false;
    this.me.view.visible = false;
    c.g.visible = false;
    const rt = this.r.getRenderTarget();
    this.r.setRenderTarget(this.mirrorRT);
    this.r.render(this.scene, mc);
    this.r.setRenderTarget(rt);
    c.g.visible = true;
    this.world.grassMesh.visible = g;
    this.me.view.visible = tv;
    this.r.shadowMap.autoUpdate = sh;
  }
  /** Things in other people's hands */
  carried() {
    for (const r of this.people.values()) {
      const p = this.ses.S.players[r.pid];
      if (!p) continue;
      const u = p.hold ? this.items.get(p.hold) : null;
      if (r.hold !== u) {
        r.hold?.m.removeFromParent();
        r.hold = u;
        if (u) this.scene.add(u.m);
      }
      if (u && u.o.l === 'h') {
        const tl = ITEMS[u.o.d].tool,
          s = Math.sin(r.yaw),
          c = Math.cos(r.yaw),
          m = u.m;
        if (m.parent !== this.scene) this.scene.add(m);
        m.visible = r.body.g.visible && !p.car;
        const f = tl === 'mower' ? 1.05 : tl ? 0.3 : 0.36 + u.size[2] / 2,
          y = tl === 'mower' ? 0 : tl ? 1.0 : 0.95 - u.size[1] * 0.3,
          side = tl && tl !== 'mower' ? 0.24 : 0;
        m.position.set(r.pos.x - s * f + c * side, r.pos.y + y, r.pos.z - c * f - s * side);
        m.rotation.set(
          tl === 'axe' ? 0.9 + (r.anim === 8 ? Math.sin(this.time * 9) : 0) : tl === 'rod' ? 0.6 : 0,
          r.yaw,
          0,
          'YXZ',
        );
      }
      if (r.tool === 1 && r.act) {
        r.line ??= (() => {
          const l = new THREE.Line(
            new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3)),
            new THREE.LineBasicMaterial({ color: '#e8e4d4', transparent: true, opacity: 0.6 }),
          );
          l.frustumCulled = false;
          r.body.g.parent.add(l);
          const d = r.body.dispose.bind(r.body);
          r.body.dispose = () => {
            l.removeFromParent();
            d();
          };
          return l;
        })();
        r.line.visible = true;
        const a = r.line.geometry.attributes.position;
        a.setXYZ(0, r.pos.x - Math.sin(r.yaw) * 0.9, r.pos.y + 1.9, r.pos.z - Math.cos(r.yaw) * 0.9);
        a.setXYZ(1, r.act.ax, 4.02, r.act.az);
        a.needsUpdate = true;
      } else if (r.line) r.line.visible = false;
    }
  }
  dust(dt) {
    for (const c of this.cars.values()) {
      if (!c.g.visible || (c.speed < 2 && c.slip < 1.5)) continue;
      if (c.pos.distanceTo(this.cam.position) > 90) continue;
      const su = c.mine ? c.surf : this.T.ground(c.pos.x, c.pos.z, {}).surf;
      const loose = su === 1 || su === 2;
      const rate =
        loose && this.wet < 0.4
          ? c.speed * 0.9 + (c.slip > 1.2 ? 12 : 0)
          : su === 0 && c.slip > 1.5
            ? 16 * (1 - this.wet * 0.8)
            : this.wet > 0.4 && c.speed > 9
              ? c.speed * 0.6
              : 0;
      if (Math.random() < rate * dt) {
        const s = Math.random() > 0.5 ? 1 : -1,
          p = c.place(s * c.spec.track * 0.5, 0.12, c.spec.wb / 2 + 0.2);
        const col =
          this.wet > 0.4
            ? [0.62, 0.66, 0.7]
            : loose
              ? su === 1
                ? [0.66, 0.6, 0.48]
                : [0.52, 0.42, 0.3]
              : [0.75, 0.74, 0.72];
        this.puff(p.x, p.y, p.z, 1, col, {
          life: loose ? 1.5 : 0.9,
          size: 0.06,
          grow: 0.17,
          g: -0.3,
          up: 0.8,
          a: 0.3,
          vx: c.vel.x * 0.25,
          vz: c.vel.z * 0.25,
        });
      }
      if (c.v.temp > 106 && Math.random() < dt * 9) {
        const p = c.place(0, c.spec.shape.cowl, -c.spec.shape.f * 0.7);
        this.puff(p.x, p.y, p.z, 1, [0.9, 0.92, 0.95], {
          life: 1.6,
          size: 0.06,
          grow: 0.18,
          g: -1.2,
          up: 1.4,
          a: 0.35,
        });
      }
    }
    for (const h of this.houses)
      if (h.near)
        for (const f of h.on)
          if ((f.D.f === 'fire' || f.D.f === 'bbq') && Math.random() < dt * 5)
            this.puff(f.w.x, f.w.y + (f.f.d === 'woodstove' ? 3.9 : f.D.lh), f.w.z, 1, [0.6, 0.6, 0.6], {
              life: 2.4,
              size: 0.04,
              grow: 0.16,
              g: -0.5,
              up: 0.7,
              a: 0.2,
            });
  }
  drawHose() {
    const n = this.nozzle,
      h = this.hose;
    h.visible = !!n;
    if (!n) return;
    const d = this.me.aim(),
      c = this.cam.position,
      a = h.geometry.attributes.position,
      bx = c.x + d.x * 0.6 + d.z * -0.2,
      by = c.y - 0.35,
      bz = c.z + d.z * 0.6 + d.x * 0.2;
    for (let i = 0; i < 10; i++) {
      const k = i / 9;
      a.setXYZ(i, lerp(n.x, bx, k), lerp(n.y, by, k) - Math.sin(k * Math.PI) * 0.55, lerp(n.z, bz, k));
    }
    a.needsUpdate = true;
  }
  sounds(dt) {
    const A = this.audio,
      me = this.me;
    if (!A.ctx) return;
    A.listen(this.cam, me.car);
    this.inT = (this.inT ?? 0) - dt;
    if (this.inT < 0) {
      this.inT = 0.35;
      const c = this.cam.position;
      this.indoor = me.car ? !!me.car : !!this.ph.cast(c.x, c.y, c.z, 0, 1, 0, 7, G.STATIC);
      const L = [];
      for (const h of this.houses)
        if (h.near)
          for (const f of h.on)
            if (f.D.f === 'radio') L.push({ key: 'f' + f.id, pos: { x: f.w.x, y: f.w.y, z: f.w.z }, station: f.f.on });
      for (const q of this.cars.values())
        if (q.o.rad && q.o.w.battery > 0 && q.pos.distanceTo(this.cam.position) < 45)
          L.push({ key: 'c' + q.id, pos: me.car === q ? null : q.pos, station: q.o.rad, car: true });
      A.setRadios(L.slice(0, 4));
      this.forest = this.D.forest(c.x, c.z) > 0.1;
    }
    const near = [...this.cars.values()]
      .filter((c) => c.pos.distanceTo(this.cam.position) < 170)
      .sort((a, b) => a.pos.distanceTo(this.cam.position) - b.pos.distanceTo(this.cam.position));
    A.cars(near);
    for (const c of near) A.horn(!!(c.flags & 4), c);
    A.world(dt, {
      rain: this.rain,
      night: U.uNight.value,
      indoor: this.indoor,
      alt: this.cam.position.y,
      forest: this.forest,
    });
  }
}
const NOIN = { is: () => false, was: () => false, released: () => false, wheel: 0, dx: 0, dy: 0 },
  ZERO = new THREE.Vector3();
