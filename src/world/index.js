// Turns the layout into meshes and colliders, and decides every frame what is worth drawing.
import * as THREE from 'three';
import { Geo } from '../gfx/geo.js';
import { L, LF } from '../gfx/textures.js';
import { GRADE, U, mats, patch } from '../gfx/material.js';
import { SURF, HALF, PLOTS, WATER_Y } from './layout.js';
import { CELL, N, riverDist } from './terrain.js';
import { WorldDraft, bakeLamps } from './site.js';
import { buildTown, buildVillage } from './buildings.js';
import { buildCountry, plantTrees } from './country.js';
import { clamp, hash2, lerp, noise2, rng, smooth } from '../core/math.js';

const CH = 128,
  NC = 16;
export const QUALITY = {
  low: { far: 420, tree: 34, grass: 0, shadow: 0, scale: 0.75, lod: 0.6, lights: 1, points: 0, people: 40, aa: false },
  medium: {
    far: 640,
    tree: 60,
    grass: 6000,
    shadow: 1024,
    scale: 1,
    lod: 1,
    lights: 2,
    points: 1,
    people: 70,
    aa: false, // costs more than anything else on integrated graphics
  },
  high: {
    far: 900,
    tree: 90,
    grass: 15000,
    shadow: 2048,
    scale: 1,
    lod: 1.5,
    lights: 3,
    points: 2,
    people: 120,
    aa: true,
  },
};

export class World {
  constructor(scene, terrain, signs) {
    this.scene = scene;
    this.T = terrain;
    this.signs = signs;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.q = QUALITY.medium;
  }
  *build() {
    // generator: yields progress so the loading bar can move
    const D = (this.D = new WorldDraft(this.T, this.signs));
    buildTown(D);
    yield 0.15;
    buildVillage(D);
    yield 0.25;
    buildCountry(D);
    this.trees = plantTrees(D);
    yield 0.35;
    this.roadMeshes(D);
    yield 0.45;
    for (const c of D.chunks.values()) {
      bakeLamps(c.g, D.lamps);
    }
    this.chunks = [];
    for (const c of D.chunks.values()) {
      const e = { x: c.cx, z: c.cz, m: [] };
      for (const [g, m, s] of [
        [c.g, mats.world, 1],
        [c.gl, mats.glass, 0],
        [c.sg, mats.sign, 0],
      ])
        if (g.count) {
          const me = new THREE.Mesh(g.build(), m);
          me.castShadow = !!s;
          me.receiveShadow = true;
          me.matrixAutoUpdate = false;
          if (m === mats.glass) me.renderOrder = 5;
          this.group.add(me);
          e.m.push(me);
        }
      this.chunks.push(e);
    }
    yield 0.6;
    this.rooms = D.rooms.map((r) => this.room(r));
    yield 0.65;
    this.terrainMeshes(D);
    yield 0.8;
    this.waterMesh();
    this.treeMeshes();
    yield 0.9;
    this.makeMask(D);
    this.grass();
    this.glowSprites(D);
    yield 1;
  }
  room(r) {
    const g = new THREE.Group(),
      geo = r.g,
      house = r.name.startsWith('house');
    const e = {
      name: r.name,
      x: r.x,
      y: r.y,
      z: r.z,
      r: r.r,
      g,
      lamps: r.lampsW,
      geo,
      house: house ? +r.name.slice(5) : -1,
    };
    if (!house) {
      bakeLamps(geo, r.lampsW);
      bakeLamps(r.sg, r.lampsW);
    }
    e.mesh = new THREE.Mesh(geo.build(), mats.house);
    e.mesh.receiveShadow = true;
    g.add(e.mesh);
    if (r.sg.count) {
      const s = new THREE.Mesh(r.sg.build(), mats.sign);
      g.add(s);
    }
    this.group.add(g);
    return e;
  }

  roadMeshes(D) {
    const T = this.T,
      o = {};
    for (const r of T.roads) {
      const tex = { road: 'road', lane: 'lane', gravel: 'gravelroad', dirt: 'dirtroad' }[r.def.tex],
        hw = r.hw,
        rep = r.surf === 0 ? 7.5 : 6,
        prio = 0.004 + Math.max(0, 7 - r.ri) * 0.0016;
      const X = [-1, -0.5, 0, 0.5, 1],
        covered = (i, s) => {
          const x = r.x[i] - r.tz[i] * s * hw,
            z = r.z[i] + r.tx[i] * s * hw,
            c = T.cellAt(x, z);
          if (!c) return false;
          for (const [ri, list] of c) {
            if (ri >= r.ri) break;
            const q = T.roads[ri],
              [, d2] = T.nearestOn(q, list, x, z);
            if (Math.sqrt(d2) < q.hw - 0.05) return true;
          }
          return false;
        };
      let cv = null;
      const col = r.surf === 0 ? (r.ri === 0 ? [255, 252, 246] : [246, 240, 228]) : [255, 255, 255];
      for (let i = 0; i < r.n; i++) {
        const now = X.map((s) => covered(i, s));
        if (i) {
          const g = D.chunk(r.x[i], r.z[i]).g,
            wet = noise2(i * 0.05, r.ri) * 0.14 + 0.9,
            v0 = ((i - 1) * r.step) / rep,
            v1 = (i * r.step) / rep;
          const P = (k, s) => {
            const w = s * hw,
              x = r.x[k] - r.tz[k] * w,
              z = r.z[k] + r.tx[k] * w;
            T.ground(lerp(r.x[k], x, 0.998), lerp(r.z[k], z, 0.998), o); // exactly what the wheels feel
            return [x, o.y + prio, z];
          };
          g.tex(tex, null);
          g.s.col = col;
          const vb = Math.floor(v0);
          for (let k = 0; k < 4; k++) {
            if (now[k] && now[k + 1] && cv[k] && cv[k + 1]) continue;
            g.quad(P(i - 1, X[k]), P(i - 1, X[k + 1]), P(i, X[k + 1]), P(i, X[k]), null, [wet, wet, wet, wet]);
            const q = g.u.length - 8,
              u0 = (X[k] + 1) / 2,
              u1 = (X[k + 1] + 1) / 2;
            g.u.splice(q, 8, u0, v0 - vb, u1, v0 - vb, u1, v1 - vb, u0, v1 - vb);
          }
          // shoulders that dive into the ground
          if (!T.isBridge(r.x[i], r.z[i]))
            for (const s of [-1, 1]) {
              if (now[s < 0 ? 0 : 4]) continue;
              const e = s * (hw + (Math.abs(r.x[i] - 432) < 125 && Math.abs(r.z[i] - 380) < 122 ? 0.35 : 1.1)),
                A = P(i - 1, s),
                B = P(i, s),
                q = (k) => {
                  const x = r.x[k] - r.tz[k] * e,
                    z = r.z[k] + r.tx[k] * e;
                  return [x, Math.min(T.height(x, z) - 0.06, r.y[k] - r.cam[k] * e - 0.05), z];
                },
                a2 = q(i - 1),
                b2 = q(i);
              g.tex(r.surf === 0 ? 'gravel' : 'dirt', r.surf === 0 ? '#e0d8c0' : null);
              s < 0 ? g.quad(a2, A, B, b2) : g.quad(A, a2, b2, B);
            }
        }
        cv = now;
      }
    }
    for (const p of T.potholes) {
      const g = D.chunk(p.x, p.z).g,
        n = 9;
      g.tex('pothole');
      const y = (x, z) => T.ground(x, z, o).y + 0.02,
        c = g.vert(p.x, y(p.x, p.z), p.z, 0, 1, 0, 0.5, 0.5),
        k = g.count;
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * 6.283 + p.a,
          rr = p.rad * (1.25 + (hash2(i % n, p.x * 10) - 0.5) * 0.4),
          x = p.x + Math.cos(a) * rr,
          z = p.z + Math.sin(a) * rr;
        g.vert(x, y(x, z), z, 0, 1, 0, 0.5 + Math.cos(a) * 0.48, 0.5 + Math.sin(a) * 0.48);
      }
      for (let i = 0; i < n; i++) g.i.push(c, k + i + 1, k + i);
    }
  }
  terrainMeshes(D) {
    const T = this.T,
      h = T.h,
      at = (i, j) => h[clamp(j, 0, N - 1) * N + clamp(i, 0, N - 1)],
      nb = CH / CELL,
      forest = new Float32Array(N * N),
      dirt = new Float32Array(N * N),
      field = new Float32Array(N * N),
      O = {};
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const x = i * CELL - HALF,
          z = j * CELL - HALF,
          k = j * N + i,
          f = D.forest(x, z);
        forest[k] = clamp(f * 2.2 + 0.1, 0, 1);
        field[k] = f <= -1 ? 1 : 0;
        const rd = T.rd[k];
        let q = 0;
        if (rd < 2.6) {
          q = 0.62 * smooth(2.6, 0.2, rd);
        }
        q = Math.max(q, smooth(0.72, 0.9, noise2(x * 0.045, z * 0.045 + 50)) * 0.45);
        if (Math.hypot(x + 610, z - 925) < 80) q = 1;
        if (Math.abs(x + 860) < 42 && Math.abs(z - 764) < 38) q = 0.9;
        dirt[k] = q;
        if (rd < 6) field[k] = 0;
      }
    this.tiles = [];
    const idxCache = {};
    const index = (n) =>
      (idxCache[n] ??= (() => {
        const ix = [];
        const w = n + 3;
        for (let j = 0; j < n + 2; j++)
          for (let i = 0; i < n + 2; i++) {
            const a = j * w + i,
              b = a + 1,
              c = a + w,
              d = c + 1;
            ix.push(a, c, b, b, c, d);
          }
        return new THREE.BufferAttribute(new Uint16Array(ix), 1);
      })());
    const geo = (cx, cz, step) => {
      const n = nb / step,
        w = n + 3,
        pos = new Float32Array(w * w * 3),
        nor = new Int8Array(w * w * 4),
        bl = new Uint8Array(w * w * 4);
      const i0 = cx * nb,
        j0 = cz * nb;
      let mn = 1e9,
        mx = -1e9;
      for (let b = 0; b < w; b++)
        for (let a = 0; a < w; a++) {
          const ca = clamp(a - 1, 0, n),
            cb = clamp(b - 1, 0, n),
            i = i0 + ca * step,
            j = j0 + cb * step,
            k = j * N + i,
            skirt = a === 0 || b === 0 || a === w - 1 || b === w - 1;
          let y = at(i, j);
          if (step > 1 && T.rd[k] < step * CELL + 6) {
            const hs = step >> 1;
            for (let q = -hs; q <= hs; q++) for (let p = -hs; p <= hs; p++) y = Math.min(y, at(i + p, j + q));
            y -= 0.25 * step;
          }
          mn = Math.min(mn, y);
          mx = Math.max(mx, y);
          const v = (b * w + a) * 3;
          pos[v] = i * CELL - HALF;
          pos[v + 1] = y - (skirt ? 1.5 * step + 0.5 : 0);
          pos[v + 2] = j * CELL - HALF;
          const nx = (at(i - 1, j) - at(i + 1, j)) / (2 * CELL),
            nz = (at(i, j - 1) - at(i, j + 1)) / (2 * CELL),
            l = Math.hypot(nx, 1, nz),
            u = (b * w + a) * 4;
          nor[u] = (nx / l) * 127;
          nor[u + 1] = 127 / l;
          nor[u + 2] = (nz / l) * 127;
          bl[u] = forest[k] * 255;
          bl[u + 1] = dirt[k] * 255;
          bl[u + 2] = field[k] * 255;
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true));
      g.setAttribute('aBlend', new THREE.BufferAttribute(bl, 4, true));
      g.setIndex(index(n));
      const X = (cx + 0.5) * CH - HALF,
        Z = (cz + 0.5) * CH - HALF;
      g.boundingSphere = new THREE.Sphere(
        new THREE.Vector3(X, (mn + mx) / 2, Z),
        Math.hypot(CH * 0.71, (mx - mn) / 2 + 2),
      );
      g.boundingBox = new THREE.Box3(new THREE.Vector3(X - 64, mn - 6, Z - 64), new THREE.Vector3(X + 64, mx, Z + 64));
      return g;
    };
    const cst = (g) => {
      const n = g.attributes.position.count,
        c = new Uint8Array(n * 4).fill(255),
        m = new Uint8Array(n * 4);
      return [c, m];
    };
    const tm = mats.terrain;
    tm.polygonOffset = true;
    tm.polygonOffsetFactor = 1.5;
    tm.polygonOffsetUnits = 6;
    const shared = {};
    for (let cz = 0; cz < NC; cz++)
      for (let cx = 0; cx < NC; cx++) {
        const t = { x: (cx + 0.5) * CH - HALF, z: (cz + 0.5) * CH - HALF, l: [], cur: -1 };
        for (const s of [1, 2, 4]) {
          const g = geo(cx, cz, s),
            k = g.attributes.position.count;
          const [c, m] = (shared[k] ??= cst(g).map((q, i) => new THREE.BufferAttribute(q, 4, i === 0)));
          g.setAttribute('aCol', c);
          g.setAttribute('aMat', m);
          g.setAttribute('uv', (shared['u' + k] ??= new THREE.BufferAttribute(new Uint8Array(k * 2), 2)));
          const me = new THREE.Mesh(g, tm);
          me.receiveShadow = true;
          me.castShadow = s === 1;
          me.matrixAutoUpdate = false;
          me.visible = false;
          me.renderOrder = 2; // after houses, roads and cars, which hide much of it
          this.group.add(me);
          t.l.push(me);
        }
        this.tiles.push(t);
      }
  }
  waterMesh() {
    const g = new THREE.PlaneGeometry(2400, 2400, 1, 1);
    g.rotateX(-Math.PI / 2);
    this.hTex = new THREE.DataTexture(this.T.h, N, N, THREE.RedFormat, THREE.FloatType);
    this.hTex.needsUpdate = true;
    const m = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: { ...U, uHeight: { value: this.hTex } },
      vertexShader:
        'varying vec3 vW; void main(){ vW = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 vW; uniform highp sampler2D uHeight; uniform vec3 uZenith, uHorizon, uFog, uFogSun, uSunDir, uSunCol; uniform float uTime, uFogD, uCrunch, uExposure, uWet; float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); } float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); } float bayer(vec2 p){ ivec2 i = ivec2(p) & 3; int k = i.x + i.y * 4; const float m[16] = float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.); return (m[k] + 0.5) / 16.0 - 0.5; }
        float hAt(vec2 w){ vec2 g = (w + 1024.0) / 4.0; ivec2 c = ivec2(floor(g)); vec2 t = fract(g); return mix(mix(texelFetch(uHeight, c, 0).r, texelFetch(uHeight, c + ivec2(1,0), 0).r, t.x), mix(texelFetch(uHeight, c + ivec2(0,1), 0).r, texelFetch(uHeight, c + ivec2(1,1), 0).r, t.x), t.y); }
        void main(){ if (abs(vW.x) > 1023.0 || abs(vW.z) > 1023.0) discard; float dep = vW.y - hAt(vW.xz); if (dep < 0.0) discard; vec2 q = vW.xz; float t = uTime; float a = vn(q * 0.55 + vec2(t * 0.35, t * 0.2)), b = vn(q * 1.7 - vec2(t * 0.5, -t * 0.3)), a2 = vn((q + 0.6) * 0.55 + vec2(t * 0.35, t * 0.2)), b2 = vn((q + 0.25) * 1.7 - vec2(t * 0.5, -t * 0.3)); vec3 n = normalize(vec3((a - a2) * 0.5 + (b - b2) * 0.3, 1.0, (a - b) * 0.12 + (b2 - b) * 0.24)); vec3 V = normalize(cameraPosition - vW), R = reflect(-V, n); R.y = abs(R.y); float s = max(dot(R, uSunDir), 0.0); vec3 sky = mix(uHorizon, uZenith, 1.0 - pow(1.0 - R.y, 2.2)); float fr = 0.12 + 0.88 * pow(1.0 - max(dot(n, V), 0.0), 4.0); vec3 deep = mix(vec3(0.10, 0.11, 0.06), vec3(0.025, 0.05, 0.055), smoothstep(0.0, 2.5, dep)) * (0.3 + uHorizon.g * 1.4); vec3 c = mix(deep, sky, fr); c += uSunCol * (pow(s, 260.0) * 2.5 + pow(s, 30.0) * 0.12); float foam = smoothstep(0.22, 0.05, dep + (b - 0.5) * 0.15); c = mix(c, uHorizon * 0.9, foam * 0.35); float dist = distance(cameraPosition, vW), fg = 1.0 - exp(-pow(dist * uFogD, 1.35)); c = mix(c, uFog + uFogSun * pow(max(dot(-V, uSunDir), 0.0), 5.0) * 0.8, fg); gl_FragColor = vec4(c, clamp(0.55 + dep * 0.5, 0.0, 0.96));
        #include <colorspace_fragment>
        ${GRADE} }`,
    });
    const w = new THREE.Mesh(g, m);
    w.position.y = 0;
    g.translate(0, WATER_Y, 0);
    w.renderOrder = 2;
    this.water = w;
    this.group.add(w);
  }
  treeMeshes() {
    const card = (g, x, y, z, w, h, ry, lay, tilt = 0, sw = 140) => {
      g.push();
      g.move(x, y, z);
      g.rot(tilt, ry, 0);
      const k = g.count;
      g.s.tex = lay;
      g.s.emit = sw;
      for (const [a, b, u, v] of [
        [-1, -1, 0, 1],
        [1, -1, 1, 1],
        [1, 1, 1, 0],
        [-1, 1, 0, 0],
      ])
        g.vert((a * w) / 2, (b * h) / 2, 0, a * 0.4, 0.8, 0.45, u, v, b < 0 ? 0.72 : 1);
      g.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
      g.pop();
    };
    const trunk = (g, lay, r0, r1, h, seg = 6) => {
      g.s.tex = LF[lay];
      g.s.tm = 1;
      g.s.uv = 1;
      g.s.emit = 0;
      g.s.col = [235, 235, 235];
      g.cyl(0, -0.3, 0, r0, r1, h + 0.3, seg, 0);
    };
    const sp = new Geo();
    trunk(sp, 'tbark', 0.17, 0.05, 6.8);
    for (let i = 0; i < 6; i++) {
      const y1 = 8.9 - i * 1.32,
        r0 = 0.62 + i * 0.36,
        y0 = y1 - 1.9 - i * 0.05,
        n = 6;
      sp.s.tex = LF.needles;
      sp.s.emit = 60;
      sp.s.col = [255, 255, 255];
      const ph = i * 0.7,
        sh = 0.74 + 0.26 * (1 - i / 6);
      for (let j = 0; j < n; j++) {
        const a = (j / n) * 6.283 + ph,
          b = ((j + 1) / n) * 6.283 + ph,
          q = sp.count;
        const V = (ang, r, y, u, v, s) =>
          sp.vert(Math.cos(ang) * r, y, Math.sin(ang) * r, Math.cos(ang), 0.75, Math.sin(ang), u, v, s);
        V(a, 0.05, y1, 0.3, 0, sh * 0.8);
        V(b, 0.05, y1, 0.7, 0, sh * 0.8);
        V(b, r0, y0, 1, 1, sh);
        V(a, r0, y0, 0, 1, sh);
        sp.i.push(q, q + 1, q + 2, q, q + 2, q + 3);
      }
    }
    const bi = new Geo();
    trunk(bi, 'tbirch', 0.13, 0.04, 7.4);
    const R = rng(12);
    bi.s.col = [255, 255, 255];
    for (let i = 0; i < 13; i++) {
      const a = i * 2.4,
        r = 0.5 + R() * 1.0,
        y = 3.4 + (i / 13) * 4.6;
      card(bi, Math.cos(a) * r, y, Math.sin(a) * r, 2.7, 2.5, a, LF.leaves, (R() - 0.5) * 0.7, 170);
    }
    const pi = new Geo();
    trunk(pi, 'tpine', 0.18, 0.08, 8.2);
    pi.s.col = [255, 255, 255];
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4,
        r = 0.3 + R() * 1.3,
        y = 6.6 + R() * 2.4;
      card(pi, Math.cos(a) * r, y, Math.sin(a) * r, 2.9, 1.9, a, LF.pineclump, (R() - 0.5) * 1.2, 110);
    }
    const bu = new Geo();
    bu.s.col = [255, 255, 255];
    for (let i = 0; i < 4; i++)
      card(bu, Math.cos(i * 1.7) * 0.25, 0.75, Math.sin(i * 1.7) * 0.25, 2.2, 1.7, i * 0.8, LF.bush, 0, 90);
    this.near = [sp, bi, pi, bu].map((g) => {
      const m = new THREE.InstancedMesh(g.build(), mats.leaf, 420);
      m.castShadow = true;
      m.receiveShadow = true;
      m.customDepthMaterial = mats.leafDepth;
      m.frustumCulled = false;
      m.count = 0;
      this.group.add(m);
      return m;
    });
    this.nearAt = null;
    // far cards: two crossed quads each, instanced per 256 m tile
    const fg = new Geo();
    for (const a of [0, Math.PI / 2]) {
      fg.push();
      fg.rot(0, a + 0.4, 0);
      const k = fg.count;
      for (const [x, y, u, v] of [
        [-0.5, 0, 0, 1],
        [0.5, 0, 1, 1],
        [0.5, 1, 1, 0],
        [-0.5, 1, 0, 0],
      ])
        fg.vert(x, y, 0, x, 0.8, 0.5, u, v, y ? 1 : 0.7);
      fg.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
      fg.pop();
    }
    const base = fg.build();
    this.farMat = patch(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), 'leaf', { defines: { FARTREE: 1 } });
    const obc = this.farMat.onBeforeCompile;
    this.uTreeR = { value: 60 };
    this.farMat.onBeforeCompile = (s) => {
      obc(s);
      s.uniforms.uTreeR = this.uTreeR;
      s.uniforms.uEye = this.uEye;
      s.vertexShader =
        'attribute float iL; uniform float uTreeR; uniform vec3 uEye;\n' +
        s.vertexShader.replace(
          '#include <project_vertex>',
          'vMat.x = iL; { vec3 b = instanceMatrix[3].xyz; if (distance(b.xz, uEye.xz) < uTreeR) transformed *= 0.0; }\n#include <project_vertex>',
        );
    };
    this.uEye = { value: new THREE.Vector3() };
    const tiles = new Map(),
      dims = [
        [4.2, 9.2],
        [4.8, 8.4],
        [5.0, 9.4],
        [2.3, 1.7],
      ],
      lay = [LF.farspruce, LF.farbirch, LF.farpine, LF.bush];
    for (const t of this.trees) {
      t[5] = this.T.height(t[0], t[1]) - 0.1;
      const k = Math.floor((t[0] + HALF) / 256) * 8 + Math.floor((t[1] + HALF) / 256);
      if (!tiles.has(k)) tiles.set(k, []);
      tiles.get(k).push(t);
    }
    const M = new THREE.Matrix4(),
      Q = new THREE.Quaternion(),
      Pp = new THREE.Vector3(),
      Sc = new THREE.Vector3(),
      Y = new THREE.Vector3(0, 1, 0);
    this.farTiles = [...tiles.values()].map((ts) => {
      const g = base.clone();
      g.setAttribute('iL', new THREE.InstancedBufferAttribute(Float32Array.from(ts.map((t) => lay[t[2]])), 1));
      const m = new THREE.InstancedMesh(g, this.farMat, ts.length);
      let cx = 0,
        cz = 0;
      ts.forEach((t, i) => {
        const d = dims[t[2]];
        M.compose(Pp.set(t[0], t[5], t[1]), Q.setFromAxisAngle(Y, t[4]), Sc.set(d[0] * t[3], d[1] * t[3], d[0] * t[3]));
        m.setMatrixAt(i, M);
        cx += t[0];
        cz += t[1];
      });
      m.computeBoundingSphere();
      this.group.add(m);
      return { m, x: cx / ts.length, z: cz / ts.length };
    });
    this.treeGrid = new Map();
    this.trees.forEach((t, i) => {
      const k = Math.floor(t[0] / 32) + ',' + Math.floor(t[1] / 32);
      if (!this.treeGrid.has(k)) this.treeGrid.set(k, []);
      this.treeGrid.get(k).push(i);
    });
  }
  updateNearTrees(p) {
    const R = this.q.tree + 4,
      cnt = [0, 0, 0, 0],
      M = (this._M ??= new THREE.Matrix4()),
      Q = (this._Q ??= new THREE.Quaternion()),
      P = (this._P ??= new THREE.Vector3()),
      S = (this._S ??= new THREE.Vector3()),
      Y = THREE.Object3D.DEFAULT_UP;
    const a = Math.floor((p.x - R) / 32),
      b = Math.floor((p.x + R) / 32),
      c = Math.floor((p.z - R) / 32),
      d = Math.floor((p.z + R) / 32);
    for (let i = a; i <= b; i++)
      for (let j = c; j <= d; j++)
        for (const k of this.treeGrid.get(i + ',' + j) ?? []) {
          const t = this.trees[k];
          if ((t[0] - p.x) ** 2 + (t[1] - p.z) ** 2 > R * R) continue;
          const m = this.near[t[2]];
          if (cnt[t[2]] >= 420) continue;
          M.compose(P.set(t[0], t[5], t[1]), Q.setFromAxisAngle(Y, t[4]), S.setScalar(t[3]));
          m.setMatrixAt(cnt[t[2]]++, M);
        }
    this.near.forEach((m, i) => {
      m.count = cnt[i];
      m.visible = cnt[i] > 0;
      m.instanceMatrix.needsUpdate = true;
    });
  }

  makeMask(D) {
    // where grass may grow, and the base of the paper map
    const S = 2048,
      cv = document.createElement('canvas');
    cv.width = cv.height = S;
    const c = cv.getContext('2d', { willReadFrequently: true }),
      k = S / 2048;
    c.fillStyle = '#fff';
    c.fillRect(0, 0, S, S);
    c.save();
    c.scale(k, k);
    c.translate(HALF, HALF);
    c.strokeStyle = '#000';
    c.fillStyle = '#000';
    c.lineJoin = 'round';
    for (const r of this.T.roads) {
      c.lineWidth = r.def.w + (r.surf === 2 ? 0.8 : 3);
      c.beginPath();
      for (let i = 0; i < r.n; i++) c.lineTo(r.x[i], r.z[i]);
      c.stroke();
    }
    for (const s of D.solids) {
      if (s[5] * s[3] < 0.3) continue;
      c.save();
      c.translate(s[0], s[2]);
      c.rotate(-s[6]);
      c.fillRect(-s[3] - 0.4, -s[5] - 0.4, s[3] * 2 + 0.8, s[5] * 2 + 0.8);
      c.restore();
    }
    for (const [x, z, w, d] of [...D.fields, [-872 + 8, 764, 40, 36], [-610, 925, 70, 60]])
      c.fillRect(x - w, z - d, w * 2, d * 2);
    c.globalAlpha = 0.6;
    c.fillRect(432 - 140, 380 - 126, 280, 252);
    c.globalAlpha = 1;
    for (const l of D.lawns) c.fillRect(l.x - l.w / 2, l.z - l.d / 2, l.w, l.d);
    c.restore();
    const im = c.getImageData(0, 0, S, S).data,
      a = new Uint8Array(S * S);
    for (let i = 0; i < a.length; i++) a[i] = im[i * 4];
    this.mask = a;
    this.maskTex = new THREE.DataTexture(a, S, S, THREE.RedFormat);
    this.maskTex.magFilter = this.maskTex.minFilter = THREE.LinearFilter;
    this.maskTex.needsUpdate = true;
  }
  grass() {
    const n = 15000,
      F = 64,
      g = new Geo();
    for (const a of [0, 1.05, 2.1]) {
      g.push();
      g.rot(0, a, 0);
      g.s.tex = LF.tuft;
      const k = g.count;
      for (const [x, y, u, v] of [
        [-0.27, 0, 0, 1],
        [0.27, 0, 1, 1],
        [0.27, 1, 1, 0],
        [-0.27, 1, 0, 0],
      ])
        g.vert(x, y, 0, 0, 1, 0, u, v, y ? 1.05 : 0.7);
      g.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
      g.pop();
    }
    this.uField = { value: new THREE.Vector2(F, F) };
    const mat = patch(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), 'leaf', {
      grass: true,
      defines: { GRASSY: 1 },
      uniforms: { uHeight: { value: this.hTex }, uMask: { value: this.maskTex }, uCam: this.uEye, uField: this.uField },
    });
    const m = new THREE.InstancedMesh(g.build(), mat, n),
      M = new THREE.Matrix4(),
      R = rng(3);
    for (let i = 0; i < n; i++) {
      const a = R() * 6.28,
        s = 0.13 + R() ** 2 * 0.36;
      M.makeRotationY(a);
      M.elements[5] = s;
      M.setPosition((R() - 0.5) * F, 0, (R() - 0.5) * F);
      m.setMatrixAt(i, M);
    }
    m.frustumCulled = false;
    m.receiveShadow = true;
    this.grassMesh = m;
    this.group.add(m);
  }
  glowSprites(D) {
    // halos on street lamps, drawn as points
    const n = D.glows.length,
      g = new THREE.BufferGeometry(),
      p = new Float32Array(n * 3),
      s = new Float32Array(n);
    D.glows.forEach((q, i) => {
      p.set([q[0], q[1], q[2]], i * 3);
      s[i] = q[3];
    });
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('s', new THREE.BufferAttribute(s, 1));
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { ...U, uPx: { value: 700 } },
      vertexShader:
        'attribute float s; uniform float uPx, uTime; varying float vR; varying float vF; void main(){ vec4 q = modelViewMatrix * vec4(position, 1.0); vR = s < 0.0 ? 0.6 + 0.4 * sin(uTime * 3.0) : 0.0; vF = exp(q.z * 0.0045); gl_Position = projectionMatrix * q; gl_PointSize = min(220.0, uPx * abs(s) * 1.6 / max(1.0, -q.z)); }',
      fragmentShader:
        'uniform float uNight; varying float vR, vF; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float a = pow(max(0.0, 1.0 - d), 2.4) * uNight * vF; gl_FragColor = vec4((vR > 0.0 ? vec3(1.0, 0.2, 0.12) * vR : vec3(1.0, 0.68, 0.34)) * a * 0.8, 1.0); }',
    });
    this.glow = new THREE.Points(g, m);
    this.glow.frustumCulled = false;
    this.glow.renderOrder = 8;
    this.group.add(this.glow);
  }

  colliders(ph) {
    // everything that never moves
    for (const s of this.D.solids)
      ph.box(
        s[0],
        s[1],
        s[2],
        Math.max(0.02, s[3]),
        Math.max(0.02, s[4]),
        Math.max(0.02, s[5]),
        s[6],
        s[7] ?? undefined,
      );
    this.ph = ph;
    this.trunks = new Map();
  }
  /** Tree trunks only exist for the physics near whoever moves here: thousands of idle colliders cost real time every step. */
  trunksNear(p) {
    const cx = Math.floor(p.x / 32),
      cz = Math.floor(p.z / 32),
      k = cx + ',' + cz;
    if (k === this.trunkAt) return;
    this.trunkAt = k;
    const keep = new Set();
    for (let i = cx - 2; i <= cx + 2; i++)
      for (let j = cz - 2; j <= cz + 2; j++) {
        const c = i + ',' + j;
        keep.add(c);
        if (this.trunks.has(c)) continue;
        this.trunks.set(
          c,
          (this.treeGrid.get(c) ?? [])
            .map((n) => this.trees[n])
            .filter((t) => t[2] !== 3)
            .map((t) => this.ph.cylinder(t[0], t[5] + 1.8, t[1], 2, 0.2 * t[3])),
        );
      }
    for (const [c, list] of this.trunks)
      if (!keep.has(c)) {
        for (const q of list) this.ph.world.removeCollider(q, false);
        this.trunks.delete(c);
      }
  }
  /** Nothing in here moves, so Three need not walk through it every frame. */
  freeze() {
    this.group.updateMatrixWorld(true);
    this.group.traverse((m) => (m.matrixAutoUpdate = false));
    this.group.matrixWorldAutoUpdate = false;
  }
  setQuality(q) {
    this.q = q;
    if (this.grassMesh) {
      this.grassMesh.count = q.grass;
      this.grassMesh.visible = q.grass > 0;
    }
    this.uTreeR && (this.uTreeR.value = q.tree);
    this.nearAt = null;
    U.uFogD.value = 1.55 / q.far;
  }
  update(cam) {
    const p = cam.position,
      q = this.q,
      far = q.far * (1 + 1.3 * smooth(62, 78, p.y)); // from up on the hill you see the whole valley
    this.uEye.value.copy(p);
    U.uFogD.value = 1.55 / (far * (1 - U.uWet.value * 0.25));
    for (const t of this.tiles) {
      const d = Math.max(0, Math.hypot(t.x - p.x, t.z - p.z) - 72),
        l = d > far ? -1 : d < 70 * q.lod ? 0 : d < 230 * q.lod ? 1 : 2;
      if (l !== t.cur) {
        t.l.forEach((m, i) => (m.visible = i === l));
        t.cur = l;
      }
    }
    for (const c of this.chunks) {
      const v = Math.hypot(c.x - p.x, c.z - p.z) - 95 < far * 0.8;
      for (const m of c.m) m.visible = v;
    }
    for (const t of this.farTiles) t.m.visible = Math.hypot(t.x - p.x, t.z - p.z) - 185 < far;
    for (const r of this.rooms) r.g.visible = Math.hypot(r.x - p.x, r.z - p.z) < r.r + 32;
    if (!this.nearAt || Math.hypot(p.x - this.nearAt.x, p.z - this.nearAt.z) > 4) {
      this.nearAt = { x: p.x, z: p.z };
      this.updateNearTrees(p);
    }
    this.glow.visible = U.uNight.value > 0.05;
  }
}
export { SURF, PLOTS, riverDist, L };
