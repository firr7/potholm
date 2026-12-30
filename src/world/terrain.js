// Height field, road profiles and the ground query that wheels use. No Three.js in here.
import { clamp, clamp01, fbm, hash2, lerp, noise2, rng, smooth } from '../core/math.js';
import { HALF, HILL, LAKE, PADS, RIVER, RIVER_W, ROADS, SIZE, SURF, WATER_Y } from './layout.js';

export const CELL = 4,
  N = SIZE / CELL + 1; // 513
const STEP = 2.5,
  HCELL = 16,
  JOIN = 6,
  HN = SIZE / HCELL;

const segDist = (px, pz, a, b) => {
  const dx = b[0] - a[0],
    dz = b[1] - a[1];
  const t = clamp01(((px - a[0]) * dx + (pz - a[1]) * dz) / (dx * dx + dz * dz));
  return Math.hypot(px - a[0] - dx * t, pz - a[1] - dz * t);
};
export function riverDist(x, z) {
  let d = 1e9;
  for (let i = 0; i < RIVER.length - 1; i++) d = Math.min(d, segDist(x, z, RIVER[i], RIVER[i + 1]));
  return d + (noise2(x * 0.05, z * 0.05) - 0.5) * 5;
}
export function lakeDist(x, z) {
  // <1 inside
  const a = Math.atan2(z - LAKE.z, x - LAKE.x);
  const wob = 1 + 0.13 * Math.sin(a * 3 + 1) + 0.07 * Math.sin(a * 5 + 2.4) + 0.04 * Math.sin(a * 9);
  return Math.hypot((x - LAKE.x) / (LAKE.rx * wob), (z - LAKE.z) / (LAKE.rz * wob));
}

function dryLand(x, z) {
  let h = 20 + fbm(x / 420 + 3.1, z / 420 - 7.7, 3) * 21 + fbm(x / 120, z / 120 + 20, 3) * 9;
  const dh = Math.hypot(x - HILL.x, z - HILL.z) / HILL.r;
  h += HILL.h * Math.exp(-dh * dh * 1.35) * (1 + 0.1 * fbm(x / 70, z / 70, 2));
  if (dh < 0.7) h = smin(h, 75.5, 7); // flat top, so the lookout looks out
  // the west side of the hill drops away right behind the lookout, so there is a real edge to look over
  if (x < 640 && x > 420) {
    const m = smooth(-545, -625, z) * smooth(-840, -760, z);
    if (m > 0) h = lerp(h, smin(h, 75.5 - 42 * smooth(638, 520, x), 5), m);
  }
  const e = Math.max(Math.abs(x), Math.abs(z)) + fbm(x / 140, z / 140 + 9, 2) * 40;
  h += smooth(850, 1040, e) * 62;
  // the flooded quarry bites into the southern ridge
  const q = Math.hypot((x + 610) / 62, (z - 925) / 48);
  h = lerp(h, Math.min(h, 2 + smooth(0.75, 1.05, q) * 30), 1 - smooth(1.0, 1.35, q));
  return h;
}
const smin = (a, b, k) => {
  const t = clamp01(0.5 + (b - a) / (2 * k));
  return b + (a - b) * t - k * t * (1 - t);
};
function carveWater(h, x, z) {
  const l = lakeDist(x, z);
  if (l < 2) h = smin(h, lerp(-3.5, WATER_Y + 1, smooth(0.45, 1.02, l)) + smooth(1.0, 2, l) ** 1.6 * 40, 5);
  const r = riverDist(x, z);
  if (r < 70) h = smin(h, lerp(0.6, WATER_Y + 0.9, smooth(4, RIVER_W + 1, r)) + smooth(RIVER_W, 70, r) ** 1.4 * 46, 4);
  return h;
}

function spline(road) {
  const P = road.pts,
    n = P.length,
    out = [];
  const at = (i) => (road.closed ? P[(i + n) % n] : P[clamp(i, 0, n - 1)]);
  const segs = road.closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const a = at(i - 1),
      b = at(i),
      c = at(i + 1),
      d = at(i + 2);
    const len = Math.hypot(c[0] - b[0], c[1] - b[1]),
      k = Math.max(4, Math.round(len / 1.2));
    for (let j = 0; j < k; j++) {
      // centripetal-ish Catmull-Rom
      const t = j / k,
        t2 = t * t,
        t3 = t2 * t,
        r = [];
      for (let q = 0; q < 2; q++) {
        const m1 = (c[q] - a[q]) * 0.5,
          m2 = (d[q] - b[q]) * 0.5;
        r.push((2 * t3 - 3 * t2 + 1) * b[q] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * c[q] + (t3 - t2) * m2);
      }
      out.push(r);
    }
  }
  if (!road.closed) out.push(P[n - 1].slice());
  // resample evenly
  const pts = road.closed ? [...out, out[0]] : out;
  let total = 0;
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    cum.push(total);
  }
  const m = Math.round(total / STEP),
    res = [];
  let s = 0;
  for (let i = 0; i <= m; i++) {
    const d = (i / m) * total;
    while (s < cum.length - 2 && cum[s + 1] < d) s++;
    const t = (d - cum[s]) / Math.max(1e-6, cum[s + 1] - cum[s]);
    res.push([lerp(pts[s][0], pts[s + 1][0], t), lerp(pts[s][1], pts[s + 1][1], t)]);
  }
  return { res, total };
}

const gauss = (arr, sigma, closed) => {
  // two box passes, good enough and fast
  const n = arr.length,
    r = Math.max(1, Math.round(sigma));
  let src = arr;
  for (let p = 0; p < 2; p++) {
    const o = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let k = -r; k <= r; k++) {
        let j = i + k;
        j = closed ? (j + n - 1) % (n - 1) : clamp(j, 0, n - 1);
        s += src[j];
      }
      o[i] = s / (2 * r + 1);
    }
    src = o;
  }
  return src;
};

export class Terrain {
  constructor() {
    this.h = new Float32Array(N * N);
    this.rd = new Float32Array(N * N).fill(99); // distance to the edge of the nearest road
    this.pads = PADS.map((p) => ({ ...p }));
    const dry = new Float32Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) dry[j * N + i] = dryLand(i * CELL - HALF, j * CELL - HALF);
    this.dry = dry;
    for (const p of this.pads) {
      if (p.h) continue;
      let s = 0,
        c = 0;
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++) {
          s += this.dryAt(p.x + a * p.hw * 0.7, p.z + b * p.hd * 0.7);
          c++;
        }
      p.h = s / c;
    }
    this.pads.find((p) => p.id === 'pier').h = WATER_Y + 1.5;
    this.pads.find((p) => p.id === 'mill').h = WATER_Y + 2.6;
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const x = i * CELL - HALF,
          z = j * CELL - HALF;
        let h = dry[j * N + i];
        h = this.padBlend(x, z, h);
        dry[j * N + i] = h;
        this.h[j * N + i] = h;
      }
    this.buildRoads();
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const x = i * CELL - HALF,
          z = j * CELL - HALF,
          k = j * N + i;
        this.h[k] = this.finalHeight(x, z, k);
      }
    this.clearRoads();
    this.buildPotholes();
  }
  /** The coarse height grid can still stick through the road where two of them meet. Push those corners down. */
  clearRoads() {
    const o = {};
    for (let pass = 0; pass < 4; pass++) {
      let n = 0;
      for (const r of this.roads)
        for (let i = 0; i < r.n; i++)
          for (const s of [-1, -0.5, 0, 0.5, 1]) {
            const x = r.x[i] - r.tz[i] * s * r.hw,
              z = r.z[i] + r.tx[i] * s * r.hw,
              d = this.height(x, z) - (this.ground(x, z, o).y - 0.07);
            if (d <= 0) continue;
            const k = Math.floor((z + HALF) / CELL) * N + Math.floor((x + HALF) / CELL);
            for (const q of [k, k + 1, k + N, k + N + 1]) this.h[q] -= d;
            n++;
          }
      if (!n) break;
    }
  }
  padBlend(x, z, h) {
    for (const p of this.pads) {
      const dx = Math.max(0, Math.abs(x - p.x) - p.hw),
        dz = Math.max(0, Math.abs(z - p.z) - p.hd),
        d = Math.hypot(dx, dz);
      if (d < p.blend) h = lerp(p.h, h, smooth(0, p.blend, d));
    }
    return h;
  }
  dryAt(x, z) {
    return this.sample(this.dry, x, z);
  }
  sample(a, x, z) {
    let fx = clamp((x + HALF) / CELL, 0, N - 1.001),
      fz = clamp((z + HALF) / CELL, 0, N - 1.001);
    const i = fx | 0,
      j = fz | 0;
    fx -= i;
    fz -= j;
    const k = j * N + i;
    // same diagonal as the mesh and the Rapier heightfield
    return fx + fz <= 1
      ? a[k] + (a[k + 1] - a[k]) * fx + (a[k + N] - a[k]) * fz
      : a[k + N + 1] + (a[k + N] - a[k + N + 1]) * (1 - fx) + (a[k + 1] - a[k + N + 1]) * (1 - fz);
  }
  height(x, z) {
    return this.sample(this.h, x, z);
  }

  buildRoads() {
    this.cells = Array.from({ length: HN * HN }, () => null);
    this.roads = [];
    ROADS.forEach((def, ri) => {
      const { res, total } = spline(def),
        n = res.length,
        hw = def.w / 2;
      const r = {
        def,
        id: def.id,
        ri,
        n,
        hw,
        total,
        step: total / (n - 1),
        closed: !!def.closed,
        surf: def.surf,
        x: new Float32Array(n),
        z: new Float32Array(n),
        y: new Float32Array(n),
        tx: new Float32Array(n),
        tz: new Float32Array(n),
        cam: new Float32Array(n),
        cv: new Float32Array(n),
      };
      for (let i = 0; i < n; i++) {
        r.x[i] = res[i][0];
        r.z[i] = res[i][1];
      }
      const ix = (i) => (r.closed ? (i + n - 1) % (n - 1) : clamp(i, 0, n - 1));
      for (let i = 0; i < n; i++) {
        const a = ix(i - 1),
          b = ix(i + 1);
        let dx = r.x[b] - r.x[a],
          dz = r.z[b] - r.z[a];
        const l = Math.hypot(dx, dz) || 1;
        r.tx[i] = dx / l;
        r.tz[i] = dz / l;
      }
      let cv = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const a = ix(i - 1),
          b = ix(i + 1);
        cv[i] = (r.tx[a] * r.tz[b] - r.tz[a] * r.tx[b]) / (2 * r.step);
      }
      cv = gauss(cv, 4, r.closed);
      r.cv = cv; // >0 bends to the right
      const maxCam = def.surf === 0 ? 0.065 : 0.05;
      for (let i = 0; i < n; i++)
        r.cam[i] = clamp(cv[i] * 5.5, -maxCam, maxCam) * (def.w < 6.5 && ri > 0 && ri < 6 ? 0 : 1);
      // height profile: smoothed ground, never too close to water
      let y = new Float32Array(n);
      for (let i = 0; i < n; i++)
        y[i] = Math.max(
          this.dryAt(r.x[i], r.z[i]),
          WATER_Y + (riverDist(r.x[i], r.z[i]) < 40 ? (def.id === 'loop' ? 5.5 : 3) : 1.3),
        );
      y = gauss(y, def.sm / STEP / 1.5, r.closed);
      const maxG = def.id === 'climb' ? 0.105 : 0.12; // limit the steepest grades
      const lo = y.slice(),
        hi = y.slice(),
        lim = maxG * r.step;
      for (let i = 1; i < n; i++) {
        lo[i] = Math.min(lo[i], lo[i - 1] + lim);
        hi[i] = Math.max(hi[i], hi[i - 1] - lim);
      }
      for (let i = n - 2; i >= 0; i--) {
        lo[i] = Math.min(lo[i], lo[i + 1] + lim);
        hi[i] = Math.max(hi[i], hi[i + 1] - lim);
      }
      for (let i = 0; i < n; i++) y[i] = (lo[i] + hi[i]) / 2;
      r.y = gauss(y, 2, r.closed);
      // pin to roads that already exist, tilt to match them
      const pin = new Float32Array(n),
        pinCam = new Float32Array(n),
        w = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const o = this.nearRoad(r.x[i], r.z[i], hw + 3);
        if (!o) continue;
        const nx = -r.tz[i],
          nz = r.tx[i],
          L = hw;
        pin[i] = this.roadPlane(o.r, o.i, r.x[i], r.z[i]);
        pinCam[i] =
          (this.roadPlane(o.r, o.i, r.x[i] - nx * L, r.z[i] - nz * L) -
            this.roadPlane(o.r, o.i, r.x[i] + nx * L, r.z[i] + nz * L)) /
          (2 * L);
        w[i] = 1;
      }
      const B = 34 / r.step,
        dy = new Float32Array(n),
        yy = r.y.slice(),
        cc = r.cam.slice();
      for (let i = 0; i < n; i++) {
        if (w[i]) {
          yy[i] = pin[i];
          cc[i] = pinCam[i];
          continue;
        }
        let da = 1e9,
          db = 1e9,
          ia = -1,
          ib = -1;
        for (let k = 1; k < B && i - k >= 0; k++)
          if (w[i - k]) {
            da = k;
            ia = i - k;
            break;
          }
        for (let k = 1; k < B && i + k < n; k++)
          if (w[i + k]) {
            db = k;
            ib = i + k;
            break;
          }
        const wa = ia < 0 ? 0 : 1 - smooth(0, B, da),
          wb = ib < 0 ? 0 : 1 - smooth(0, B, db),
          s = Math.max(1, wa + wb);
        if (wa) {
          yy[i] += ((pin[ia] - r.y[ia]) * wa) / s;
        }
        if (wb) {
          yy[i] += ((pin[ib] - r.y[ib]) * wb) / s;
        }
        const ca = ia < 0 ? 0 : 1 - smooth(0, B * 0.5, da),
          cb = ib < 0 ? 0 : 1 - smooth(0, B * 0.5, db);
        cc[i] = lerp(lerp(cc[i], ia < 0 ? 0 : pinCam[ia], ca), ib < 0 ? 0 : pinCam[ib], cb);
      }
      r.y = yy;
      r.cam = cc;
      this.roads.push(r);
      const reach = 26; // register samples in the lookup grid
      for (let i = 0; i < n; i++) {
        const x0 = Math.floor((r.x[i] - reach + HALF) / HCELL),
          x1 = Math.floor((r.x[i] + reach + HALF) / HCELL);
        const z0 = Math.floor((r.z[i] - reach + HALF) / HCELL),
          z1 = Math.floor((r.z[i] + reach + HALF) / HCELL);
        for (let cz = Math.max(0, z0); cz <= Math.min(HN - 1, z1); cz++)
          for (let cx = Math.max(0, x0); cx <= Math.min(HN - 1, x1); cx++) {
            const c = (this.cells[cz * HN + cx] ??= new Map());
            let l = c.get(ri);
            if (!l) c.set(ri, (l = []));
            l.push(i);
          }
      }
    });
  }
  // plane of a road at sample i, extended sideways
  roadPlane(r, i, x, z) {
    const dx = x - r.x[i],
      dz = z - r.z[i],
      along = dx * r.tx[i] + dz * r.tz[i],
      side = -dx * r.tz[i] + dz * r.tx[i];
    const j = along > 0 ? Math.min(r.n - 1, i + 1) : Math.max(0, i - 1);
    const g = j === i ? 0 : (r.y[j] - r.y[i]) / ((j - i) * r.step);
    return r.y[i] + g * along - r.cam[i] * side;
  }
  nearestOn(r, list, x, z) {
    let b = 1e9,
      bi = -1;
    for (let k = 0; k < list.length; k++) {
      const i = list[k],
        d = (r.x[i] - x) ** 2 + (r.z[i] - z) ** 2;
      if (d < b) {
        b = d;
        bi = i;
      }
    }
    return [bi, b];
  }
  cellAt(x, z) {
    const cx = Math.floor((x + HALF) / HCELL),
      cz = Math.floor((z + HALF) / HCELL);
    return cx < 0 || cz < 0 || cx >= HN || cz >= HN ? null : this.cells[cz * HN + cx];
  }
  nearRoad(x, z, margin) {
    // first (highest priority) road within margin of its edge
    const c = this.cellAt(x, z);
    if (!c) return null;
    for (const [ri, list] of c) {
      const r = this.roads[ri];
      const [i, d2] = this.nearestOn(r, list, x, z);
      if (Math.sqrt(d2) < r.hw + margin) return { r, i, d: Math.sqrt(d2) };
    }
    return null;
  }
  // exact position across/along a road near sample i
  onRoad(r, i, x, z, o) {
    const dx = x - r.x[i],
      dz = z - r.z[i],
      al = dx * r.tx[i] + dz * r.tz[i];
    let j = al >= 0 ? i + 1 : i - 1;
    if (r.closed) j = (j + r.n - 1) % (r.n - 1);
    else if (j < 0 || j >= r.n) {
      o.side = -dx * r.tz[i] + dz * r.tx[i];
      o.y = r.y[i];
      o.cam = r.cam[i];
      o.over = Math.abs(al);
      o.s = i;
      return o;
    }
    const ex = r.x[j] - r.x[i],
      ez = r.z[j] - r.z[i],
      l2 = ex * ex + ez * ez || 1,
      t = clamp01((dx * ex + dz * ez) / l2);
    let tx = lerp(r.tx[i], r.tx[j], t),
      tz = lerp(r.tz[i], r.tz[j], t);
    const l = Math.hypot(tx, tz) || 1;
    tx /= l;
    tz /= l;
    const px = x - (r.x[i] + ex * t),
      pz = z - (r.z[i] + ez * t);
    o.side = -px * tz + pz * tx;
    o.y = lerp(r.y[i], r.y[j], t);
    o.cam = lerp(r.cam[i], r.cam[j], t);
    o.over = 0;
    o.s = i + (al >= 0 ? t : -t);
    return o;
  }
  finalHeight(x, z, k) {
    let h = carveWater(this.dry[k], x, z);
    if (this.padInside(x, z)) h = this.dry[k];
    const c = this.cellAt(x, z);
    if (!c) return h;
    let sw = 0,
      sh = 0,
      mw = 0;
    const o = {};
    const rdv = riverDist(x, z),
      bridge = smooth(RIVER_W + 3, RIVER_W + 12, rdv);
    for (const [ri, list] of c) {
      const r = this.roads[ri],
        [i, d2] = this.nearestOn(r, list, x, z),
        d = Math.sqrt(d2);
      this.rd[k] = Math.min(this.rd[k], d - r.hw);
      const flat = r.hw + 3.2,
        bl = r.surf === 2 ? 9 : 14;
      let w = 1 - smooth(flat, flat + bl, d);
      if (w <= 0) continue;
      this.onRoad(r, i, x, z, o);
      const y = o.y - o.cam * clamp(o.side, -r.hw - 1, r.hw + 1) - 0.14;
      if (r.def.id === 'loop' || r.def.id === 'shore') w *= bridge;
      const pw = w ** 3 + 1e-6;
      sw += pw;
      sh += y * pw;
      mw = Math.max(mw, w);
    }
    return sw ? lerp(h, sh / sw, mw) : h;
  }
  padInside(x, z) {
    for (const p of this.pads)
      if (Math.abs(x - p.x) <= p.hw + 6 && Math.abs(z - p.z) <= p.hd + 6 && p.id !== 'mill' && p.id !== 'pier')
        return p;
    return null;
  }
  isBridge(x, z) {
    return riverDist(x, z) < RIVER_W + 12;
  }

  buildPotholes() {
    this.potholes = [];
    this.phCells = new Map();
    const R = rng(77);
    for (const r of this.roads) {
      if (!r.def.old) continue;
      for (let i = 6; i < r.n - 6; i++) {
        if (R() > r.def.old * r.step) continue;
        const side = R.range(-0.75, 0.75) * r.hw,
          nx = -r.tz[i],
          nz = r.tx[i],
          x = r.x[i] + nx * side,
          z = r.z[i] + nz * side;
        if (this.isBridge(x, z)) continue;
        const first = this.nearRoad(x, z, 0);
        if (!first || first.r !== r) continue;
        const p = {
          x,
          z,
          y: r.y[i] - r.cam[i] * side,
          rad: R.range(0.35, 0.7),
          dep: R.range(0.035, 0.075),
          a: R() * 6.28,
        };
        this.potholes.push(p);
        const key = Math.floor(x / 8) + ',' + Math.floor(z / 8);
        if (!this.phCells.has(key)) this.phCells.set(key, []);
        this.phCells.get(key).push(p);
      }
    }
  }

  /** Ground under a wheel: writes y, surf, and whether it is on a road. */
  ground(x, z, out) {
    const ht = this.height(x, z);
    out.y = ht;
    out.surf = this.natural(x, z, ht);
    out.road = null;
    out.edge = 0;
    const c = this.cellAt(x, z);
    if (!c) return out;
    let ny = 0,
      ne = JOIN, // the closest bigger road beside us, and how far its edge is
      sh = 9,
      sy = 0;
    for (const [ri, list] of c) {
      const r = this.roads[ri],
        [i, d2] = this.nearestOn(r, list, x, z);
      if (d2 > (r.hw + JOIN + 1) ** 2) continue;
      const o = this.onRoad(r, i, x, z, (this._o ??= {}));
      if (o.over > 1) continue;
      const e = Math.abs(o.side) - r.hw;
      if (e > JOIN) continue;
      const y = o.y - o.cam * clamp(o.side, -r.hw, r.hw);
      if (e <= 0) {
        out.y = ne < JOIN ? lerp(ny, y, smooth(0, JOIN, ne)) : y; // side roads run into the bigger one without a step
        out.road = r;
        out.s = o.s;
        out.side = o.side;
        out.surf = r.surf;
        out.edge = 1 + e / r.hw;
        return out;
      }
      if (e < ne) {
        ne = e;
        ny = y;
      }
      if (e < 1 && sh > 1) {
        sh = e;
        sy = y;
        out.road = r;
        out.s = o.s;
        out.side = o.side;
      }
    }
    if (sh <= 1) {
      const t = smooth(0, 1, sh);
      out.y = lerp(sy, Math.min(sy, ht), t);
      if (t < 0.4) {
        out.surf = out.road.surf;
        out.edge = 1 + sh / out.road.hw;
      }
    }
    return out;
  }
  natural(x, z, h) {
    return h < WATER_Y + 0.9 ? SURF.SAND : SURF.GRASS;
  }
  /** Small-scale bumps, only felt by wheels. */
  rough(x, z, surf, road) {
    switch (surf) {
      case SURF.ASPHALT: {
        let y = (noise2(x * 0.9, z * 0.9) - 0.5) * 0.008;
        const l = this.phCells.get(Math.floor(x / 8) + ',' + Math.floor(z / 8));
        if (l)
          for (const p of l) {
            const d = Math.hypot(x - p.x, z - p.z) / p.rad;
            if (d < 1) y -= p.dep * (1 - d * d);
          }
        return y;
      }
      case SURF.GRAVEL:
        return (noise2(x * 1.3, z * 1.3) - 0.5) * 0.03 + (noise2(x * 0.31, z * 0.31) - 0.5) * 0.05;
      case SURF.DIRT:
        return (noise2(x * 0.9, z * 0.9) - 0.5) * 0.055 + (noise2(x * 0.25, z * 0.25) - 0.5) * 0.09;
      case SURF.GRASS:
        return (noise2(x * 0.8, z * 0.8) - 0.5) * 0.06 + (noise2(x * 0.22, z * 0.22) - 0.5) * 0.12;
      default:
        return 0;
    }
  }
  normal(x, z, o = {}) {
    const e = 1,
      a = this.height(x - e, z),
      b = this.height(x + e, z),
      c = this.height(x, z - e),
      d = this.height(x, z + e);
    const nx = (a - b) / (2 * e),
      nz = (c - d) / (2 * e),
      l = Math.hypot(nx, 1, nz);
    o.x = nx / l;
    o.y = 1 / l;
    o.z = nz / l;
    return o;
  }
}
export const GRIP = [1.0, 0.7, 0.62, 0.52, 0.45, 0.95, 0.8];
export const GRIP_WET = [0.76, 0.62, 0.47, 0.4, 0.4, 0.9, 0.55];
export { hash2 };
