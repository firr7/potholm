// Mesh builder. Everything in the world is assembled with this and drawn with the shared material.
// Vertex layout: position f32x3, normal i8x4, uv f32x2, aCol u8x4 (tint rgb + sky access), aMat u8x4 (layer, emission channel, gloss, lamp light)
import * as THREE from 'three';
import { hash2, noise2 } from '../core/math.js';
import { L, TM } from './textures.js';

export const EMIT = {
  NONE: 0,
  ON: 1,
  WINDOW: 2,
  STREET: 3,
  HEAD: 4,
  TAIL: 5,
  BRAKE: 6,
  REVERSE: 7,
  DASH: 8,
  LAMP: 9,
  TV: 10,
  GLOW: 11,
};
const hexCache = new Map();
export const hex = (h) => {
  if (Array.isArray(h)) return h;
  let v = hexCache.get(h);
  if (!v) {
    const n = parseInt(h.slice(1), 16);
    hexCache.set(h, (v = [(n >> 16) & 255, (n >> 8) & 255, n & 255]));
  }
  return v;
};
const _m = new THREE.Matrix4(),
  _v = new THREE.Vector3(),
  _e = new THREE.Euler(),
  _q = new THREE.Quaternion();

export class Geo {
  constructor() {
    this.p = [];
    this.n = [];
    this.u = [];
    this.c = [];
    this.m = [];
    this.i = [];
    this.stack = [];
    this.M = new THREE.Matrix4();
    this.id = true;
    this.s = { tex: 0, col: [255, 255, 255], emit: 0, gloss: 0, sky: 255, lamp: 0, uv: 1, jit: 0 };
  }
  get count() {
    return this.p.length / 3;
  }
  // --- state
  tex(name, col, o) {
    const l = L[name];
    if (l === undefined) throw new Error('no texture ' + name);
    const s = this.s;
    s.tex = l;
    s.tm = TM[l];
    s.col = col ? hex(col) : [255, 255, 255];
    s.emit = o?.emit ?? 0;
    s.gloss = o?.gloss ?? 0;
    s.uv = o?.uv ?? 1;
    s.jit = o?.jit ?? 0;
    s.sky = Math.round((o?.sky !== undefined ? o.sky : 1) * (this.sky0 ?? 1) * 255);
    return this;
  }
  sky(v) {
    this.sky0 = v;
    this.s.sky = Math.round(v * 255);
    return this;
  }
  push() {
    this.stack.push(this.M.clone());
    return this;
  }
  pop() {
    this.M = this.stack.pop();
    return this;
  }
  move(x, y, z) {
    this.M.multiply(_m.makeTranslation(x, y, z));
    return this;
  }
  rot(x, y, z) {
    this.M.multiply(_m.makeRotationFromQuaternion(_q.setFromEuler(_e.set(x, y, z, 'YXZ'))));
    return this;
  }
  scale(x, y = x, z = x) {
    this.M.multiply(_m.makeScale(x, y, z));
    return this;
  }
  at(x, y, z, ry, fn) {
    this.push();
    this.move(x, y, z);
    if (ry) this.rot(0, ry, 0);
    fn(this);
    return this.pop();
  }
  // --- vertices
  vert(x, y, z, nx, ny, nz, u, v, shade = 1) {
    const e = this.M.elements,
      s = this.s,
      k = this.p.length / 3;
    this.p.push(
      e[0] * x + e[4] * y + e[8] * z + e[12],
      e[1] * x + e[5] * y + e[9] * z + e[13],
      e[2] * x + e[6] * y + e[10] * z + e[14],
    );
    let a = e[0] * nx + e[4] * ny + e[8] * nz,
      b = e[1] * nx + e[5] * ny + e[9] * nz,
      c = e[2] * nx + e[6] * ny + e[10] * nz;
    const l = Math.hypot(a, b, c) || 1;
    this.n.push(a / l, b / l, c / l);
    this.u.push(u, v);
    const cc = s.col;
    this.c.push(Math.min(255, cc[0] * shade), Math.min(255, cc[1] * shade), Math.min(255, cc[2] * shade), s.sky);
    this.m.push(s.tex, s.emit, Math.round(s.gloss * 255), s.lamp);
    return k;
  }
  tri(a, b, c) {
    this.i.push(a, b, c);
  }
  /** Quad from 4 corners, counter-clockwise seen from the front. uv: [u0,v0,u1,v1] or null for metres. */
  quad(a, b, c, d, uv = null, shade = null, two = false) {
    const e = d[0] === a[0] && d[1] === a[1] && d[2] === a[2] ? c : d; // a quad may collapse to a triangle
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2],
      vx = e[0] - a[0],
      vy = e[1] - a[1],
      vz = e[2] - a[2];
    let nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    let t;
    if (uv) t = [uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]];
    else {
      const w = (Math.hypot(ux, uy, uz) / this.s.tm) * this.s.uv,
        h = (Math.hypot(vx, vy, vz) / this.s.tm) * this.s.uv,
        o = this.s.off ?? 0;
      t = [o, h, o + w, h, o + w, 0, o, 0];
    }
    const s = shade ?? [1, 1, 1, 1];
    const j = this.s.jit ? 1 + (hash2(this.p.length, 7) - 0.5) * this.s.jit : 1;
    const f = (nn, r) => {
      const i0 = this.vert(...a, nx * nn, ny * nn, nz * nn, t[0], t[1], s[0] * j),
        i1 = this.vert(...b, nx * nn, ny * nn, nz * nn, t[2], t[3], s[1] * j),
        i2 = this.vert(...c, nx * nn, ny * nn, nz * nn, t[4], t[5], s[2] * j),
        i3 = this.vert(...d, nx * nn, ny * nn, nz * nn, t[6], t[7], s[3] * j);
      if (r) this.i.push(i0, i2, i1, i0, i3, i2);
      else this.i.push(i0, i1, i2, i0, i2, i3);
    };
    f(1, false);
    if (two) f(-1, true);
    return this;
  }
  /** Box sitting on y (bottom) and centred on x,z. faces: string of skipped faces from "xXyYzZ". fit: textures 0..1 on each face */
  box(x, y, z, w, h, d, o = {}) {
    const x0 = x - w / 2,
      x1 = x + w / 2,
      y0 = y,
      y1 = y + h,
      z0 = z - d / 2,
      z1 = z + d / 2,
      sk = o.skip ?? '',
      b = o.ao ?? 0.82,
      sh = [b, b, 1, 1],
      f = o.fit ? [0, 1, 1, 0] : null;
    if (!sk.includes('Z')) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], o.front ?? f, sh);
    if (!sk.includes('z')) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], f, sh);
    if (!sk.includes('X')) this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], f, sh);
    if (!sk.includes('x')) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], f, sh);
    if (!sk.includes('Y')) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], f);
    if (!sk.includes('y'))
      this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], f, [b * 0.8, b * 0.8, b * 0.8, b * 0.8]);
    return this;
  }
  /** Tapered cylinder along y. caps: 0 none, 1 top, 2 bottom, 3 both */
  cyl(x, y, z, r0, r1, h, seg = 8, caps = 3, o = {}) {
    const k0 = this.count,
      tm = this.s.tm / this.s.uv,
      per = Math.max(1, Math.round((Math.PI * 2 * Math.max(r0, r1)) / tm)),
      sl = (r0 - r1) / h,
      b = o.ao ?? 0.85,
      ph = o.ph ?? 0;
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2 + ph,
        c = Math.cos(a),
        s = Math.sin(a);
      this.vert(x + c * r0, y, z + s * r0, c, sl, s, (i / seg) * per, h / tm, b);
      this.vert(x + c * r1, y + h, z + s * r1, c, sl, s, (i / seg) * per, 0);
    }
    for (let i = 0; i < seg; i++) {
      const q = k0 + i * 2;
      this.i.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
    }
    const cap = (yy, r, up) => {
      const c0 = this.vert(x, yy, z, 0, up, 0, 0.5, 0.5),
        st = this.count;
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2 + ph;
        this.vert(
          x + Math.cos(a) * r,
          yy,
          z + Math.sin(a) * r,
          0,
          up,
          0,
          0.5 + Math.cos(a) * 0.5,
          0.5 + Math.sin(a) * 0.5,
        );
      }
      for (let i = 0; i < seg; i++) up > 0 ? this.i.push(c0, st + i + 1, st + i) : this.i.push(c0, st + i, st + i + 1);
    };
    if (caps & 1 && r1 > 0) {
      const t = this.s.tex,
        tm2 = this.s.tm;
      if (o.cap) {
        this.s.tex = L[o.cap];
      }
      cap(y + h, r1, 1);
      this.s.tex = t;
      this.s.tm = tm2;
    }
    if (caps & 2 && r0 > 0) {
      const t = this.s.tex;
      if (o.cap) this.s.tex = L[o.cap];
      cap(y, r0, -1);
      this.s.tex = t;
    }
    return this;
  }
  /** Low-poly ball */
  ball(x, y, z, rx, ry = rx, rz = rx, seg = 8, rings = 5, wob = 0, seed = 1) {
    const k0 = this.count,
      tm = this.s.tm / this.s.uv;
    for (let j = 0; j <= rings; j++)
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2,
          b = (j / rings) * Math.PI,
          sb = Math.sin(b),
          w = 1 + (wob ? (noise2(Math.cos(a) * 2 + seed * 9, b * 2 + Math.sin(a) * 2) - 0.5) * wob : 0),
          nx = Math.cos(a) * sb,
          ny = Math.cos(b),
          nz = Math.sin(a) * sb;
        this.vert(
          x + nx * rx * w,
          y + ny * ry * w,
          z + nz * rz * w,
          nx,
          ny,
          nz,
          (i / seg) * Math.max(1, Math.round((6.28 * rx) / tm)),
          (b * ry) / tm,
          0.75 + 0.25 * (ny * 0.5 + 0.5),
        );
      }
    for (let j = 0; j < rings; j++)
      for (let i = 0; i < seg; i++) {
        const a = k0 + j * (seg + 1) + i,
          b = a + seg + 1;
        this.i.push(a, a + 1, b, a + 1, b + 1, b);
      }
    return this;
  }
  /** Tube between two points */
  rod(a, b, r, seg = 5, r2 = r) {
    const d = _v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]),
      l = d.length();
    this.push();
    this.move(a[0], a[1], a[2]);
    this.M.multiply(_m.makeRotationFromQuaternion(_q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())));
    this.cyl(0, 0, 0, r, r2, l, seg, 3);
    return this.pop();
  }
  /** Extrude a convex/simple polygon given in (x,y), from z0 to z1 */
  prism(poly, z0, z1, o = {}) {
    const n = poly.length,
      tri = THREE.ShapeUtils.triangulateShape(
        poly.map((q) => new THREE.Vector2(q[0], q[1])),
        [],
      ),
      tm = this.s.tm / this.s.uv;
    const area = THREE.ShapeUtils.area(poly.map((q) => new THREE.Vector2(q[0], q[1]))),
      P = area < 0 ? [...poly].reverse() : poly,
      T2 =
        area < 0
          ? THREE.ShapeUtils.triangulateShape(
              P.map((q) => new THREE.Vector2(q[0], q[1])),
              [],
            )
          : tri;
    for (const [z, s] of [
      [z1, 1],
      [z0, -1],
    ]) {
      if (o.skipEnds) break;
      const k = this.count;
      for (const q of P) this.vert(q[0], q[1], z, 0, 0, s, q[0] / tm, -q[1] / tm);
      for (const t of T2) s > 0 ? this.i.push(k + t[0], k + t[1], k + t[2]) : this.i.push(k + t[0], k + t[2], k + t[1]);
    }
    for (let i = 0; i < n; i++) {
      const a = P[i],
        b = P[(i + 1) % n];
      this.quad([a[0], a[1], z1], [a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1]);
    }
    return this;
  }
  /** Grid patch from fn(u,v) -> [x,y,z], smooth normals. flip reverses facing. */
  patch(nu, nv, fn, o = {}) {
    const k0 = this.count,
      P = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) P.push(fn(i / nu, j / nv));
    const at = (i, j) => P[Math.min(nv, Math.max(0, j)) * (nu + 1) + Math.min(nu, Math.max(0, i))],
      f = o.flip ? -1 : 1,
      tm = this.s.tm / this.s.uv;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const a = at(i - 1, j),
          b = at(i + 1, j),
          c = at(i, j - 1),
          d = at(i, j + 1),
          ux = b[0] - a[0],
          uy = b[1] - a[1],
          uz = b[2] - a[2],
          vx = d[0] - c[0],
          vy = d[1] - c[1],
          vz = d[2] - c[2];
        let nx = (uy * vz - uz * vy) * f,
          ny = (uz * vx - ux * vz) * f,
          nz = (ux * vy - uy * vx) * f;
        const l = Math.hypot(nx, ny, nz) || 1,
          q = P[j * (nu + 1) + i];
        const uv = o.uv
          ? o.uv(i / nu, j / nv, q)
          : o.fit
            ? [i / nu, 1 - j / nv]
            : Math.abs(nx) > Math.abs(ny) * l * 0 + Math.abs(nz) && Math.abs(nx) > Math.abs(ny)
              ? [q[2] / tm, -q[1] / tm]
              : Math.abs(ny) > Math.abs(nz)
                ? [q[0] / tm, q[2] / tm]
                : [q[0] / tm, -q[1] / tm];
        this.vert(q[0], q[1], q[2], nx / l, ny / l, nz / l, uv[0], uv[1], o.shade ? o.shade(i / nu, j / nv, q) : 1);
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = k0 + j * (nu + 1) + i,
          b = a + nu + 1;
        f > 0 ? this.i.push(a, a + 1, b, a + 1, b + 1, b) : this.i.push(a, b, a + 1, a + 1, b, b + 1);
      }
    return this;
  }
  /** Append another builder under the current matrix */
  add(o) {
    const k = this.count,
      e = this.M.elements;
    for (let i = 0; i < o.p.length; i += 3) {
      const x = o.p[i],
        y = o.p[i + 1],
        z = o.p[i + 2],
        a = o.n[i],
        b = o.n[i + 1],
        c = o.n[i + 2];
      this.p.push(
        e[0] * x + e[4] * y + e[8] * z + e[12],
        e[1] * x + e[5] * y + e[9] * z + e[13],
        e[2] * x + e[6] * y + e[10] * z + e[14],
      );
      this.n.push(e[0] * a + e[4] * b + e[8] * c, e[1] * a + e[5] * b + e[9] * c, e[2] * a + e[6] * b + e[10] * c);
    }
    for (const v of o.u) this.u.push(v);
    for (const v of o.c) this.c.push(v);
    for (const v of o.m) this.m.push(v);
    for (const v of o.i) this.i.push(v + k);
    return this;
  }
  build() {
    const g = new THREE.BufferGeometry(),
      n = new Int8Array((this.n.length / 3) * 4);
    for (let i = 0, j = 0; i < this.n.length; i += 3, j += 4) {
      n[j] = this.n[i] * 127;
      n[j + 1] = this.n[i + 1] * 127;
      n[j + 2] = this.n[i + 2] * 127;
    }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(n, 4, true));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.u), 2));
    g.setAttribute('aCol', new THREE.BufferAttribute(Uint8Array.from(this.c), 4, true));
    g.setAttribute('aMat', new THREE.BufferAttribute(Uint8Array.from(this.m), 4, false));
    g.setIndex(
      this.count > 65535
        ? new THREE.BufferAttribute(new Uint32Array(this.i), 1)
        : new THREE.BufferAttribute(new Uint16Array(this.i), 1),
    );
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}
/** Small helper: build with a callback and get the geometry */
export const make = (fn) => {
  const g = new Geo();
  fn(g);
  return g.build();
};
