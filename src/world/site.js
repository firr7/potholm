// Tools for putting up buildings: a Site is a local frame on the ground that collects outside, inside, glass and sign
// geometry plus colliders, interaction spots and lamps.
import * as THREE from 'three';
import { EMIT, Geo } from '../gfx/geo.js';
import { rng } from '../core/math.js';

export class WorldDraft {
  constructor(terrain, signs) {
    this.T = terrain;
    this.signs = signs;
    this.chunks = new Map();
    this.rooms = [];
    this.solids = [];
    this.cyls = [];
    this.spots = [];
    this.npcs = [];
    this.doors = [];
    this.lamps = [];
    this.bays = {};
    this.slots = { new: [], used: [] };
    this.blockers = [];
    this.areas = {};
    this.lots = [];
    this.lawns = [];
    this.posts = [];
    this.trees = [];
    this.glows = [];
    this.stops = [];
    this.R = rng(4242);
  }
  chunk(x, z) {
    const k = Math.floor((x + 1024) / 128) * 100 + Math.floor((z + 1024) / 128);
    let c = this.chunks.get(k);
    if (!c)
      this.chunks.set(
        k,
        (c = {
          k,
          cx: Math.floor((x + 1024) / 128) * 128 - 960,
          cz: Math.floor((z + 1024) / 128) * 128 - 960,
          g: new Geo(),
          gl: new Geo(),
          sg: new Geo(),
        }),
      );
    return c;
  }
  site(x, z, yaw = 0, y = null, room = null) {
    return new Site(this, x, y ?? this.T.height(x, z), z, yaw, room);
  }
}
export class Site {
  constructor(W, x, y, z, yaw, room) {
    Object.assign(this, { W, x, y, z, yaw, c: Math.cos(yaw), s: Math.sin(yaw) });
    const ch = W.chunk(x, z);
    this.g = ch.g;
    this.gl = ch.gl;
    this.sg = ch.sg;
    if (room) {
      this.room = { name: room, x, y, z, g: new Geo(), gl: new Geo(), sg: new Geo(), lamps: [], r: 14 };
      W.rooms.push(this.room);
      this.i = this.room.g;
      this.isg = this.room.sg;
    } else {
      this.i = this.g;
      this.isg = this.sg;
    }
    for (const q of new Set([this.g, this.gl, this.sg, this.i, this.isg])) {
      q.push();
      q.move(x, y, z);
      q.rot(0, yaw, 0);
    }
  }
  done() {
    if (this.room && !this.room.lampsW)
      this.room.lampsW = this.room.lamps.map(([x, y, z, r, i]) => {
        const p = this.world(x, y, z);
        return [p.x, p.y, p.z, r, i];
      });
    for (const q of new Set([this.g, this.gl, this.sg, this.i, this.isg])) q.pop();
    return this;
  }
  world(x, y, z) {
    return { x: this.x + x * this.c + z * this.s, y: this.y + y, z: this.z - x * this.s + z * this.c };
  }
  solid(x, y, z, w, h, d, ry = 0, data = null) {
    const p = this.world(x, y + h / 2, z);
    this.W.solids.push([p.x, p.y, p.z, w / 2, h / 2, d / 2, this.yaw + ry, data]);
    return this;
  }
  /** visible box + collider */
  box(g, x, y, z, w, h, d, o) {
    g.box(x, y, z, w, h, d, o);
    return this.solid(x, y, z, w, h, d);
  }
  spot(kind, x, y, z, r, data = {}) {
    const p = this.world(x, y, z),
      s = { kind, x: p.x, y: p.y, z: p.z, r, ...data };
    this.W.spots.push(s);
    return s;
  }
  npc(role, x, z, yaw, y = 0) {
    const p = this.world(x, y, z);
    this.W.npcs.push({ role, x: p.x, y: p.y, z: p.z, yaw: this.yaw + yaw });
  }
  lamp(x, y, z, r = 6, i = 1) {
    this.room.lamps.push([x, y, z, r, i]);
  }
  street(x, y, z, r = 15, i = 1) {
    const p = this.world(x, y, z);
    this.W.lamps.push([p.x, p.y, p.z, r, i]);
  }
  sign(text, x, y, z, w, h, st = {}, ry = 0, g = this.sg) {
    const uv = this.W.signs.add(text, st);
    g.push();
    g.move(x, y, z);
    if (ry) g.rot(0, ry, 0);
    g.s.col = [255, 255, 255];
    g.s.emit = st.lit ? EMIT.STREET : 0;
    g.s.gloss = 0;
    g.quad(
      [-w / 2, -h / 2, 0],
      [w / 2, -h / 2, 0],
      [w / 2, h / 2, 0],
      [-w / 2, h / 2, 0],
      [uv[0], uv[3], uv[2], uv[1]],
    );
    g.pop();
    return this;
  }
  /** Wall from A to B with the outside on the right-hand side. ops: [{a,b,y0,y1,k}] distances along the wall. */
  wall(ax, az, bx, bz, y0, h, ops, o) {
    const L = Math.hypot(bx - ax, bz - az),
      dx = (bx - ax) / L,
      dz = (bz - az) / L,
      nx = -dz,
      nz = dx,
      t = o.t ?? 0.16,
      ry = Math.atan2(-dz, dx),
      G = this.g,
      I = this.i;
    const P = (d, y, off) => [ax + dx * d + nx * off, y, az + dz * d + nz * off];
    const piece = (a, b, ya, yb) => {
      if (b - a < 0.01 || yb - ya < 0.01) return;
      G.tex(o.out[0], o.out[1], { jit: 0.04, sky: o.osky });
      const lo = ya < y0 + 0.2 ? 0.78 : 1;
      G.s.off = a / G.s.tm;
      const a0 = a < 0.001 ? a - t / 2 : a,
        b0 = b > L - 0.001 ? b + t / 2 : b;
      G.quad(P(a0, ya, t / 2), P(b0, ya, t / 2), P(b0, yb, t / 2), P(a0, yb, t / 2), null, [lo, lo, 0.96, 0.96]);
      if (o.inn) {
        I.tex(o.inn[0], o.inn[1], { sky: o.isky ?? 0.4 });
        I.s.off = 0;
        const n = Math.max(1, Math.round((b - a) / 1.2)),
          m = Math.max(1, Math.round((yb - ya) / 1.1));
        for (let i = 0; i < n; i++)
          for (let j = 0; j < m; j++) {
            const u0 = a + ((b - a) * i) / n,
              u1 = a + ((b - a) * (i + 1)) / n,
              v0 = ya + ((yb - ya) * j) / m,
              v1 = ya + ((yb - ya) * (j + 1)) / m;
            const tm = I.s.tm;
            I.quad(
              P(u1, v0, -t / 2),
              P(u0, v0, -t / 2),
              P(u0, v1, -t / 2),
              P(u1, v1, -t / 2),
              [-u1 / tm, -v0 / tm, -u0 / tm, -v1 / tm],
              [
                v0 < y0 + 0.1 ? 0.72 : 1,
                v0 < y0 + 0.1 ? 0.72 : 1,
                v1 > y0 + h - 0.1 ? 0.86 : 1,
                v1 > y0 + h - 0.1 ? 0.86 : 1,
              ],
            );
          }
      }
      G.s.off = 0;
      if (o.solid !== false) {
        const c = P((a + b) / 2, ya, 0);
        this.solid(c[0], ya, c[2], b - a, yb - ya, t, ry);
      }
    };
    let cur = 0;
    const tr = o.trim ?? '#d8cfb8';
    for (const q of [...ops].sort((p, r) => p.a - r.a)) {
      piece(cur, q.a, y0, y0 + h);
      piece(q.a, q.b, y0, q.y0);
      piece(q.a, q.b, q.y1, y0 + h);
      cur = q.b;
      const f = (d0, d1, ya, yb, off0, off1) => {
        const c = P((d0 + d1) / 2, ya, (off0 + off1) / 2);
        G.push();
        G.move(c[0], ya, c[2]);
        G.rot(0, ry, 0);
        G.box(0, 0, 0, d1 - d0, yb - ya, Math.abs(off1 - off0));
        G.pop();
      };
      G.tex('planks', tr);
      const e = 0.07,
        o0 = -t / 2 - 0.015,
        o1 = t / 2 + 0.03;
      f(q.a - e, q.a, q.y0 - (q.k === 'door' ? 0 : e), q.y1 + e, o0, o1);
      f(q.b, q.b + e, q.y0 - (q.k === 'door' ? 0 : e), q.y1 + e, o0, o1);
      f(q.a, q.b, q.y1, q.y1 + e, o0, o1);
      if (q.k !== 'door') f(q.a - 0.03, q.b + 0.03, q.y0 - e, q.y0, o0, o1 + 0.04);
      if (q.k === 'win' || q.k === 'shop') {
        const gg = this.gl;
        gg.tex('glassy', '#cfe0e0', { gloss: 1 });
        gg.quad(P(q.a, q.y0, 0), P(q.b, q.y0, 0), P(q.b, q.y1, 0), P(q.a, q.y1, 0), [0, 1, 1, 0]);
        const c = P((q.a + q.b) / 2, 0, 0);
        this.solid(c[0], q.y0, c[2], q.b - q.a, q.y1 - q.y0, 0.05, ry);
        const nb = q.k === 'shop' ? Math.max(1, Math.round((q.b - q.a) / 1.6)) : 2;
        for (let i = 1; i < nb; i++) {
          const d = q.a + ((q.b - q.a) * i) / nb;
          f(d - 0.025, d + 0.025, q.y0, q.y1, -0.03, 0.03);
        }
        if (q.k === 'win') f(q.a, q.b, (q.y0 + q.y1) / 2 + 0.2, (q.y0 + q.y1) / 2 + 0.24, -0.03, 0.03);
      }
    }
    piece(cur, L, y0, y0 + h);
    return this;
  }
  /** Gable roof, ridge along x */
  gable(w, d, y, h, over, tex, col, wallTex, o = {}) {
    const g = this.g,
      x0 = -w / 2 - over,
      x1 = w / 2 + over,
      z1 = d / 2 + over,
      sl = h / (d / 2),
      y0 = y - over * sl,
      th = 0.1;
    g.tex(tex, col, { jit: 0.05 });
    g.quad([x0, y0 + th, z1], [x1, y0 + th, z1], [x1, y + h + th, 0], [x0, y + h + th, 0]);
    g.quad([x1, y0 + th, -z1], [x0, y0 + th, -z1], [x0, y + h + th, 0], [x1, y + h + th, 0]);
    g.tex('planks', o.trim ?? '#d8cfb8', { sky: 0.6 });
    g.quad([x1, y0, z1], [x0, y0, z1], [x0, y + h, 0], [x1, y + h, 0]);
    g.quad([x0, y0, -z1], [x1, y0, -z1], [x1, y + h, 0], [x0, y + h, 0]);
    g.s.sky = 255;
    g.quad([x0, y0, z1], [x1, y0, z1], [x1, y0 + th, z1], [x0, y0 + th, z1]);
    g.quad([x1, y0, -z1], [x0, y0, -z1], [x0, y0 + th, -z1], [x1, y0 + th, -z1]);
    for (const [x, s] of [
      [x1, 1],
      [x0, -1],
    ])
      for (const zs of [1, -1]) {
        const a = [x, y0, z1 * zs],
          b = [x, y + h, 0],
          c = [x, y + h + th, 0],
          e = [x, y0 + th, z1 * zs];
        s * zs > 0 ? g.quad(a, b, c, e) : g.quad(b, a, e, c);
      }
    g.tex(wallTex[0], wallTex[1]);
    for (const s of [1, -1]) {
      const x = (s * w) / 2,
        k = g.count,
        tm = g.s.tm;
      for (const [z, yy] of [
        [d / 2, y],
        [-d / 2, y],
        [0, y + h],
      ])
        g.vert(x, yy, z, s, 0, 0, z / tm, -yy / tm);
      s > 0 ? g.tri(k, k + 1, k + 2) : g.tri(k + 1, k, k + 2);
    }
    return this;
  }
  flatRoof(w, d, y, tex = 'tar', col = '#6f6a62', par = 0.35, wall = ['plaster', '#cbbfa4']) {
    const g = this.g;
    g.tex(tex, col);
    g.quad([-w / 2, y + 0.1, d / 2], [w / 2, y + 0.1, d / 2], [w / 2, y + 0.1, -d / 2], [-w / 2, y + 0.1, -d / 2]);
    g.tex(wall[0], wall[1]);
    for (const [x, z, a, b] of [
      [0, d / 2, w + 0.24, 0.2],
      [0, -d / 2, w + 0.24, 0.2],
      [w / 2, 0, 0.2, d],
      [-w / 2, 0, 0.2, d],
    ])
      g.box(x, y - 0.12, z, a, par + 0.12, b);
    this.solid(0, y, 0, w, 0.12, d);
    return this;
  }
  floor(w, d, tex, col, y = 0.12, x = 0, z = 0, sky = 0.42) {
    const I = this.i;
    I.tex(tex, col, { sky });
    const n = Math.max(1, Math.round(w / 1.3)),
      m = Math.max(1, Math.round(d / 1.3)),
      tm = I.s.tm;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < m; j++) {
        const a = x - w / 2 + (w * i) / n,
          b = x - w / 2 + (w * (i + 1)) / n,
          c = z - d / 2 + (d * j) / m,
          e = z - d / 2 + (d * (j + 1)) / m;
        const sh = (px, pz) =>
          Math.abs(Math.abs(px - x) - w / 2) < 0.01 || Math.abs(Math.abs(pz - z) - d / 2) < 0.01 ? 0.7 : 1;
        I.quad(
          [a, y, e],
          [b, y, e],
          [b, y, c],
          [a, y, c],
          [a / tm, e / tm, b / tm, c / tm],
          [sh(a, e), sh(b, e), sh(b, c), sh(a, c)],
        );
      }
    return this;
  }
  ceil(w, d, tex, col, y, x = 0, z = 0, sky = 0.42) {
    const I = this.i;
    I.tex(tex, col, { sky });
    const n = Math.max(1, Math.round(w / 1.6)),
      m = Math.max(1, Math.round(d / 1.6)),
      tm = I.s.tm;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < m; j++) {
        const a = x - w / 2 + (w * i) / n,
          b = x - w / 2 + (w * (i + 1)) / n,
          c = z - d / 2 + (d * j) / m,
          e = z - d / 2 + (d * (j + 1)) / m;
        I.quad([a, y, c], [b, y, c], [b, y, e], [a, y, e], [a / tm, c / tm, b / tm, e / tm]);
      }
    return this;
  }
}
/** Bake lamp light into vertices: list of [x,y,z,range,intensity] in the same space as the geometry. */
export function bakeLamps(g, lamps, max = 255) {
  if (!lamps.length || !g.count) return;
  const grid = new Map(),
    key = (a, b) => a * 4096 + b;
  for (const l of lamps) {
    const r = l[3];
    for (let i = Math.floor((l[0] - r) / 16); i <= Math.floor((l[0] + r) / 16); i++)
      for (let j = Math.floor((l[2] - r) / 16); j <= Math.floor((l[2] + r) / 16); j++) {
        const k = key(i, j);
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(l);
      }
  }
  for (let i = 0; i < g.count; i++) {
    const x = g.p[i * 3],
      y = g.p[i * 3 + 1],
      z = g.p[i * 3 + 2],
      ls = grid.get(key(Math.floor(x / 16), Math.floor(z / 16)));
    if (!ls) continue;
    let v = 0;
    for (const [lx, ly, lz, r, it] of ls) {
      const dx = lx - x,
        dy = ly - y,
        dz = lz - z,
        d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d > r) continue;
      const nl = (g.n[i * 3] * dx + g.n[i * 3 + 1] * dy + g.n[i * 3 + 2] * dz) / (d || 1);
      v += it * (1 - d / r) ** 1.6 * (0.3 + 0.7 * Math.max(0, nl));
    }
    g.m[i * 4 + 3] = Math.min(max, v * 255);
  }
}
export const M4 = THREE.Matrix4;
