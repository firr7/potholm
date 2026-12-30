// Builds a car from the `shape` numbers in data/cars.js: body shell, hinged panels, interior, engine bay, wheels.
// Shape space: y up, x right, zf forward-positive. Everything is emitted in car space with forward = -z.
import { clamp, lerp, smooth } from '../core/math.js';
import { EMIT, Geo } from './geo.js';
/** How far the instruments lean back, in radians. */
export const DIAL_TILT = 0.3;

export function buildCar(spec, color, opt = {}) {
  const S = spec.shape,
    st = S.style,
    rusty = opt.rusty,
    PAINT = rusty ? 'paintrust' : 'paint',
    gl = rusty ? 0.12 : 0.42;
  const wf = spec.wb / 2,
    wr = -spec.wb / 2,
    R = spec.r,
    ra = R + 0.075;
  const boxy = st === 'van' || st === 'pickup';
  const TRIM =
    {
      sputta: '#8a765c',
      bergman: '#94785a',
      harrow: '#7a7a70',
      dobbin: '#86806f',
      merle: '#5a5654',
      aurelin: '#8f897e',
    }[opt.id] ?? '#55504a';
  const SEAT = {
    sputta: ['tartan', '#a5714a'],
    bergman: ['fabric', '#8c6a3e'],
    harrow: ['fabric', '#6e7466'],
    dobbin: ['fabric', '#6b6458'],
    merle: ['fabric', '#3a3432'],
    aurelin: ['fabric', '#8a8378'],
  }[opt.id] ?? ['fabric', '#777'];
  const zBack = st === 'sedan' || st === 'coupe' ? S.zDeck : st === 'pickup' ? S.zRoofB : S.zTail; // base of the rear glass
  const top = (z) =>
    z > S.zCowl
      ? S.cowl - (S.cowl - S.nose) * ((z - S.zCowl) / (S.f - S.zCowl)) ** (boxy ? 2.4 : 1.7)
      : (st === 'sedan' || st === 'coupe') && z < S.zDeck
        ? lerp(S.belt, S.tail, clamp((S.zDeck - z) / (S.zDeck - S.b), 0, 1))
        : z > S.zCowl - 0.1
          ? lerp(S.belt, S.cowl, clamp((z - S.zCowl + 0.1) / 0.1, 0, 1))
          : S.belt;
  const taper = (z) =>
    1 -
    (boxy ? 0.05 : 0.11) * smooth(S.f - 0.7, S.f, z) ** 1.5 -
    (boxy ? 0.02 : 0.07) * smooth(S.b + 0.6, S.b, z) ** 1.5;
  const bulge = (y) => {
    const v = (y - S.sill) / (S.belt - S.sill);
    return 1 - 0.05 * Math.max(0, (v - 0.62) / 0.38) ** 2 - 0.055 * Math.max(0, (0.5 - v) / 0.5) ** 2;
  };
  const X = (z, y) => S.hw * taper(z) * bulge(y);
  const gx = (y) =>
    lerp(S.hw * 0.945, S.hw * S.roofIn, clamp((y - S.belt) / (S.roof - S.belt), 0, 1) ** (boxy ? 1.4 : 1));
  const arch = (z) => {
    for (const c of [wf, wr]) {
      const d = Math.abs(z - c);
      if (d < ra) return Math.max(S.sill, R + Math.sqrt(ra * ra - d * d));
    }
    return S.sill;
  };
  const V = (x, y, z) => [x, y, -z];
  const surf = (g, nu, nv, fn, hint, o = {}) => {
    // orientation picked from a hint vector, so no winding puzzles
    const F = (u, v) => {
        const p = fn(u, v);
        return V(p[0], p[1], p[2]);
      },
      a = F(0.45, 0.5),
      b = F(0.55, 0.5),
      c = F(0.5, 0.45),
      d = F(0.5, 0.55),
      h = V(...hint);
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2],
      vx = d[0] - c[0],
      vy = d[1] - c[1],
      vz = d[2] - c[2];
    const n = (uy * vz - uz * vy) * h[0] + (uz * vx - ux * vz) * h[1] + (ux * vy - uy * vx) * h[2];
    g.patch(nu, nv, F, { ...o, flip: n < 0 });
    return g;
  };
  const flat = (g, a, b, c, d, hint, o = {}) =>
    surf(
      g,
      o.n ?? 1,
      o.m ?? 1,
      (u, v) => [0, 1, 2].map((k) => lerp(lerp(a[k], b[k], u), lerp(d[k], c[k], u), v)),
      hint,
      o,
    );
  const paint = (g, m = 1) => g.tex(PAINT, color, { gloss: gl * m });
  const dark = (g) => g.tex('plastic', '#2a2927', { gloss: 0.05 });
  const chrome = (g) => g.tex('chrome', rusty ? '#b9ad98' : '#e8e8e8', { gloss: rusty ? 0.25 : 0.6 });
  const trim = (g) => g.tex('plastic', TRIM, { sky: 0.85 });
  const cols = (z0, z1) => {
    const a = [z0];
    for (const c of [wf, wr])
      for (let k = -6; k <= 6; k++) {
        const z = c + Math.sin(((k / 6) * Math.PI) / 2) * ra;
        if (z < z0 - 0.01 && z > z1 + 0.01) a.push(z);
      }
    for (let k = 1; k < 5; k++) a.push(lerp(z0, z1, k / 5));
    a.push(z1);
    a.sort((p, q) => q - p);
    return a.filter((z, i) => !i || a[i - 1] - z > 0.012 || i === a.length - 1);
  };

  const parts = {};
  const P = (n) => (parts[n] ??= { o: new Geo(), g: new Geo() });
  const body = P('body').o,
    glass = P('body').g,
    inn = P('interior').o;
  const mult = opt.dark ? 0.8 : 1;

  // ---- side panels: outer skin, inner trim, closed edges. top(z) minus a small shoulder radius
  const SH = 0.045;
  const sidePanel = (g, z0, z1, s, o = {}) => {
    const c = cols(z0, z1),
      n = c.length - 1,
      ny = 5,
      lo = (z) => Math.max(arch(z), o.y0 ?? 0),
      hi = (z) => (o.top ?? top(z)) - (o.shoulder === false ? 0 : SH * 0.7);
    paint(g, mult);
    surf(
      g,
      n,
      ny,
      (u, v) => {
        const z = c[Math.round(u * n)],
          y = lerp(lo(z), hi(z), v);
        return [s * X(z, y), y, z];
      },
      [s, 0, 0],
      { shade: (u, v) => 0.8 + 0.2 * v },
    );
    if (o.inner !== false) {
      trim(g);
      surf(
        g,
        n,
        2,
        (u, v) => {
          const z = c[Math.round(u * n)],
            y = lerp(lo(z), hi(z), v);
          return [s * (X(z, y) - 0.055), y, z];
        },
        [-s, 0, 0],
        { shade: () => 0.8 },
      );
    }
    for (const [z, h] of [
      [z0, 1],
      [z1, -1],
    ]) {
      paint(g, 0.3);
      flat(
        g,
        [s * X(z, lo(z)), lo(z), z],
        [s * (X(z, lo(z)) - 0.055), lo(z), z],
        [s * (X(z, hi(z)) - 0.055), hi(z), z],
        [s * X(z, hi(z)), hi(z), z],
        [0, 0, h],
        { shade: () => 0.55 },
      );
    }
    paint(g, 0.3);
    surf(
      g,
      n,
      1,
      (u, v) => {
        const z = c[Math.round(u * n)],
          y = lo(z);
        return [s * (X(z, y) - v * 0.055), y, z];
      },
      [0, -1, 0],
      { shade: () => 0.45 },
    );
    if (o.cap) {
      trim(g);
      surf(
        g,
        n,
        1,
        (u, v) => {
          const z = c[Math.round(u * n)],
            y = hi(z);
          return [s * (X(z, y) - v * 0.06), y + 0.004, z];
        },
        [0, 1, 0],
      );
    }
  };
  const shoulder = (g, z0, z1, s, inner, n = 6) => {
    paint(g, mult);
    surf(
      g,
      n,
      2,
      (u, v) => {
        const z = lerp(z0, z1, u),
          y = top(z),
          a = v * 1.571,
          xo = X(z, y - SH),
          xi = xo * inner;
        return [s * (xi + (xo - xi) * (1 - v) + Math.sin(a * 2) * 0.004), y - SH * 0.7 + Math.sin(a) * SH * 0.7, z];
      },
      [s * 0.4, 1, 0],
    );
  };

  // ---- greenhouse: a band between belt and roof with sloping front/rear edges
  const ytop = S.roof - 0.055;
  const bandPt = (e, s, u, v, inset = 0) => {
    const y = lerp(S.belt - 0.02, ytop, v),
      zf = lerp(e[0], e[1], v),
      zb = lerp(e[2], e[3], v);
    return [s * (gx(y) - inset), y, lerp(zf, zb, u)];
  };
  const band = (g, gg, e, s, o = {}) => {
    const w = o.frame ?? 0.045,
      len = Math.max(0.1, e[0] - e[2]),
      fu = w / len,
      fv = w / (ytop - S.belt);
    const strip = (u0, u1, v0, v1, n = 1) => {
      paint(g, mult);
      surf(g, n, 1, (u, v) => bandPt(e, s, lerp(u0, u1, u), lerp(v0, v1, v)), [s, 0.15, 0]);
      trim(g);
      surf(g, n, 1, (u, v) => bandPt(e, s, lerp(u0, u1, u), lerp(v0, v1, v), 0.035), [-s, -0.15, 0]);
    };
    if (o.solid) {
      strip(0, 1, 0, 1, 4);
      return;
    }
    strip(0, fu, 0, 1);
    strip(1 - fu, 1, 0, 1);
    strip(fu, 1 - fu, 1 - fv, 1);
    strip(fu, 1 - fu, 0, fv * 0.6);
    dark(g);
    for (const [u0, u1, v0, v1] of [
      [fu, fu + 0.012 / len, fv * 0.6, 1 - fv],
      [1 - fu - 0.012 / len, 1 - fu, fv * 0.6, 1 - fv],
    ])
      surf(g, 1, 1, (u, v) => bandPt(e, s, lerp(u0, u1, u), lerp(v0, v1, v), -0.003), [s, 0, 0]);
    gg.tex('glassy', '#cfe0e0', { gloss: 1 });
    surf(gg, 1, 2, (u, v) => bandPt(e, s, lerp(fu, 1 - fu, u), lerp(fv * 0.6, 1 - fv, v), 0.015), [s, 0, 0]);
  };
  const zA = (v) => lerp(S.zCowl - 0.02, S.zWs - 0.05, v),
    zC = (v) => lerp(zBack + 0.04, S.zRoofB + 0.02, v);

  // ---- doors
  const doors = [];
  S.doors.forEach(([z0, z1], di) => {
    for (const s of [-1, 1]) {
      const name = `door${di * 2 + (s > 0 ? 1 : 0)}`,
        p = P(name),
        g = p.o;
      sidePanel(g, z0 - 0.004, z1 + 0.004, s, { cap: true, y0: S.sill + 0.03 });
      const e =
        di === 0
          ? [zA(0) - 0.05, zA(1) - 0.05, z1 + 0.005, z1 + 0.005]
          : [z0 - 0.005, z0 - 0.005, z1 + 0.005, Math.max(z1 + 0.005, zC(1) + 0.09)];
      band(g, p.g, e, s);
      if ((di === 0 && z0 - zA(0) < -0.02) || (di === 0 && z0 > zA(0))) {
        paint(g);
        surf(
          g,
          1,
          1,
          (u, v) => {
            const y = lerp(S.belt - 0.03, S.belt + 0.004, v);
            return [s * gx(S.belt) * 1.002, y, lerp(z0, zA(0) - 0.06, u)];
          },
          [s, 0, 0],
        );
      }
      const hy = S.belt - 0.12,
        xh = X(z1 + 0.1, hy);
      chrome(g);
      g.box(s * (xh + 0.018), hy, -(z1 + 0.13), 0.022, 0.026, 0.13);
      g.box(s * (xh + 0.008), hy - 0.004, -(z1 + 0.13), 0.02, 0.034, 0.15);
      trim(g);
      g.s.col = [70, 60, 50];
      const xi = X(z1 + 0.3, S.sill + 0.34) - 0.055;
      g.box(s * (xi - 0.035), S.sill + 0.3, -((z0 + z1) / 2 - 0.06), 0.07, 0.05, (z0 - z1) * 0.5);
      chrome(g);
      g.box(s * (xi - 0.02), S.belt - 0.13, -((z0 + z1) / 2 + 0.08), 0.02, 0.022, 0.1);
      g.box(s * (xi - 0.03), S.sill + 0.42, -((z0 + z1) / 2 - 0.18), 0.03, 0.02, 0.09);
      if (di === 0) {
        const mx = s * (gx(S.belt) + 0.085),
          mz = zA(0) - 0.14;
        rusty || boxy ? dark(g) : paint(g);
        g.box(mx, S.belt + 0.03, -mz, 0.15, 0.105, 0.06);
        g.box(s * (gx(S.belt) + 0.01), S.belt + 0.05, -mz, 0.06, 0.03, 0.03);
        p.mirror = [
          [mx - 0.065, S.belt + 0.042, -mz + 0.033],
          [mx + 0.065, S.belt + 0.125, -mz + 0.033],
        ];
        g.tex('glassy', '#9fb0b4', { gloss: 0.9 });
        flat(
          g,
          [mx - 0.065, S.belt + 0.04, mz - 0.032],
          [mx + 0.065, S.belt + 0.04, mz - 0.032],
          [mx + 0.065, S.belt + 0.125, mz - 0.032],
          [mx - 0.065, S.belt + 0.125, mz - 0.032],
          [0, 0, -1],
        );
      }
      p.hinge = { p: V(s * (X(z0, S.belt) - 0.03), 0, z0), axis: 'y', sign: s, max: di ? 1.05 : 1.15 };
      p.kind = 'door';
      p.idx = di * 2 + (s > 0 ? 1 : 0);
      p.handle = V(s * xh, hy, z1 + 0.13);
      doors.push(name);
    }
  });
  const zd0 = S.doors[0][0],
    zd1 = S.doors[S.doors.length - 1][1];
  // ---- fixed sides
  for (const s of [-1, 1]) {
    sidePanel(body, S.f - 0.02, zd0, s);
    shoulder(body, S.f - 0.02, S.zCowl - 0.0, s, 0.9);
    if (st === 'pickup') {
      sidePanel(body, zd1, S.zRoofB - 0.02, s); // cab corner
      const bz0 = S.zRoofB - 0.05;
      paint(body, mult);
      sidePanel(body, bz0, S.b + 0.02, s, { shoulder: false, cap: true });
      band(body, glass, [zd1 - 0.005, zd1 - 0.005, S.zRoofB, S.zRoofB], s, { solid: true });
    } else {
      sidePanel(body, zd1, S.b + 0.03, s, { cap: st !== 'sedan' && st !== 'coupe' });
      const e = [zd1 - 0.01, zd1 - 0.01, zC(0), zC(1)];
      if (st === 'van') band(body, glass, e, s, { solid: true });
      else if (st === 'sedan') {
        if (zC(0) < zd1 - 0.05)
          band(body, glass, [zd1 - 0.01, Math.min(zd1 - 0.01, zC(1) + 0.08), zC(0), zC(1)], s, { solid: true });
      } else band(body, glass, e, s);
      if (st === 'sedan' || st === 'coupe') shoulder(body, S.zDeck + 0.04, S.b + 0.02, s, 0.86, 4);
    }
    // sills and B-pillars behind the doors
    dark(body);
    body.box(s * (X(0, S.sill) - 0.05), S.sill - 0.03, -(zd0 + zd1) / 2, 0.1, 0.075, zd0 - zd1);
    trim(body);
    for (const [, z1] of S.doors) body.box(s * (gx(S.belt) - 0.07), S.sill + 0.05, -z1, 0.045, S.belt - S.sill, 0.07);
    for (const [, z1] of S.doors) {
      body.rod([s * (gx(S.belt) - 0.06), S.belt - 0.05, -z1], [s * (gx(ytop) - 0.05), ytop, -z1], 0.026, 4);
    }
    // A-pillars, wheel arches
    paint(body, mult);
    surf(
      body,
      1,
      2,
      (u, v) => {
        const y = lerp(S.belt - 0.03, ytop, v),
          z = lerp(S.zCowl + 0.0, S.zWs, v);
        return [s * (gx(y) - u * 0.0), y, lerp(z, zA(v) - 0.055, u)];
      },
      [s, 0, 0.1],
    );
    surf(
      body,
      1,
      2,
      (u, v) => {
        const y = lerp(S.cowl - 0.02, S.roof - 0.02, v),
          z = lerp(S.zCowl, S.zWs, v);
        return [s * (gx(y) - u * 0.05), y, z + 0.004];
      },
      [0, 0.3, 1],
    );
    trim(body);
    surf(
      body,
      1,
      1,
      (u, v) => {
        const y = lerp(S.belt, ytop, v),
          z = lerp(S.zCowl - 0.05, S.zWs - 0.05, v);
        return [s * (gx(y) - 0.02 - u * 0.05), y, z];
      },
      [-s * 0.3, 0, -1],
    );
    for (const c of [wf, wr]) {
      dark(body);
      surf(
        body,
        8,
        1,
        (u, v) => {
          const a = lerp(-0.12, Math.PI + 0.12, u),
            z = c + Math.cos(a) * ra,
            y = R + Math.sin(a) * ra;
          return [s * (X(z, Math.max(S.sill, y)) - 0.01 - v * 0.27), Math.max(y, S.sill - 0.02), z];
        },
        [0, -1, 0],
        { shade: () => 0.5 },
      );
      body.s.col = [24, 23, 22];
      flat(
        body,
        [s * (S.hw - 0.28), S.sill - 0.02, c + ra],
        [s * (S.hw - 0.28), S.sill - 0.02, c - ra],
        [s * (S.hw - 0.28), R + ra, c - ra],
        [s * (S.hw - 0.28), R + ra, c + ra],
        [s, 0, 0],
      );
      if (boxy || rusty) dark(body);
      else paint(body, mult);
      surf(
        body,
        8,
        1,
        (u, v) => {
          const a = lerp(0, Math.PI, u),
            rr = ra + v * 0.035,
            z = c + Math.cos(a) * rr,
            y = R + Math.sin(a) * rr;
          return [s * (X(z, clamp(y, S.sill, S.belt)) + 0.012 * (1 - v)), Math.max(y, S.sill), z];
        },
        [s, 0, 0],
      );
    }
    if (boxy || st === 'wagon') {
      dark(body);
      surf(
        body,
        1,
        1,
        (u, v) => {
          const z = lerp(wf - ra - 0.02, wr + ra + 0.02, u),
            y = S.sill + 0.22 + v * 0.045;
          return [s * (X(0, y) + 0.008), y, z];
        },
        [s, 0, 0],
      );
    }
  }
  // ---- roof
  const rz0 = S.zWs,
    rz1 = S.zRoofB;
  const rgs = st === 'van' ? 0.06 : 0.035;
  paint(body, mult);
  surf(
    body,
    6,
    5,
    (u, v) => {
      const t = u * 2 - 1,
        z = lerp(rz0, rz1, v),
        y =
          S.roof -
          0.055 * Math.abs(t) ** 3 +
          rgs * 0.4 * (1 - t * t) * Math.sin(v * Math.PI) -
          0.012 * Math.abs(v * 2 - 1) ** 4;
      return [t * (gx(S.roof) + 0.012), y, z];
    },
    [0, 1, 0],
  );
  inn.tex('fabric', '#d6cbb4', { sky: 0.95 });
  surf(inn, 1, 1, (u, v) => [lerp(-1, 1, u) * gx(S.roof), S.roof - 0.06, lerp(rz0, rz1, v)], [0, -1, 0]);
  if (st === 'wagon') {
    chrome(body);
    for (const s of [-1, 1]) {
      body.rod([s * 0.56, S.roof + 0.05, -(rz0 - 0.2)], [s * 0.56, S.roof + 0.05, -(rz1 + 0.15)], 0.014, 5);
      for (const z of [rz0 - 0.2, (rz0 + rz1) / 2, rz1 + 0.15])
        body.rod([s * 0.56, S.roof - 0.03, -z], [s * 0.56, S.roof + 0.05, -z], 0.012, 4);
    }
  }
  // ---- windscreen, cowl, wipers
  const wsx = (v) => gx(lerp(S.cowl, S.roof, v)) - 0.045;
  glass.tex('glassy', '#cfe0e0', { gloss: 1 });
  surf(
    glass,
    4,
    3,
    (u, v) => {
      const t = u * 2 - 1,
        y = lerp(S.cowl - 0.005, S.roof - 0.03, v),
        z = lerp(S.zCowl, S.zWs, v);
      return [t * wsx(v), y, z + 0.03 * (1 - t * t)];
    },
    [0, 0.4, 1],
  );
  paint(body, mult);
  surf(
    body,
    4,
    1,
    (u, v) => {
      const t = u * 2 - 1;
      return [
        t * gx(S.roof - 0.03),
        lerp(S.roof - 0.05, S.roof - 0.004 - 0.04 * Math.abs(t) ** 3, v),
        S.zWs + 0.03 * (1 - t * t) * (1 - v) + 0.012 * (1 - v),
      ];
    },
    [0, 0.5, 1],
  );
  dark(body);
  flat(
    body,
    [-X(S.zCowl, S.cowl) * 0.93, S.cowl - 0.012, S.zCowl + 0.07],
    [X(S.zCowl, S.cowl) * 0.93, S.cowl - 0.012, S.zCowl + 0.07],
    [X(S.zCowl, S.cowl) * 0.93, S.cowl + 0.002, S.zCowl - 0.03],
    [-X(S.zCowl, S.cowl) * 0.93, S.cowl + 0.002, S.zCowl - 0.03],
    [0, 1, 0.1],
  );
  for (const x of [-0.42, 0.12]) {
    const dz = (S.zCowl - S.zWs) / (S.roof - S.cowl);
    body.rod(
      [x * S.hw, S.cowl + 0.015, -(S.zCowl + 0.035)],
      [x * S.hw + 0.4, S.cowl + 0.06, -(S.zCowl + 0.035 - 0.05 * dz)],
      0.008,
      3,
    );
  }

  // ---- hood
  const hx = (z) => X(z, top(z) - SH) * 0.905,
    hood = P('hood').o,
    hz0 = S.f - 0.035,
    hz1 = S.zCowl + 0.06,
    crown = boxy ? 0.02 : 0.032;
  const hoodY = (t, z) => top(z) + crown * (1 - t * t) * smooth(S.f, S.f - 0.3, z);
  paint(hood, mult);
  surf(
    hood,
    6,
    6,
    (u, v) => {
      const t = u * 2 - 1,
        z = lerp(hz0, hz1, v);
      return [t * hx(z), hoodY(t, z), z];
    },
    [0, 1, 0],
  );
  hood.tex('metal', '#4b4844');
  surf(
    hood,
    2,
    2,
    (u, v) => {
      const t = u * 2 - 1,
        z = lerp(hz0, hz1, v);
      return [t * hx(z) * 0.98, hoodY(t, z) - 0.022, z];
    },
    [0, -1, 0],
    { shade: () => 0.6 },
  );
  paint(hood, 0.5);
  surf(
    hood,
    4,
    1,
    (u, v) => {
      const t = u * 2 - 1;
      return [t * hx(hz0), hoodY(t, hz0) - v * 0.03, hz0 + 0.002];
    },
    [0, 0, 1],
  );
  for (const s of [-1, 1])
    surf(
      hood,
      3,
      1,
      (u, v) => {
        const z = lerp(hz0, hz1, u);
        return [s * hx(z), hoodY(1, z) - v * 0.025, z];
      },
      [s, 0, 0],
      { shade: () => 0.6 },
    );
  if (st === 'coupe') {
    dark(hood);
    for (const s of [-1, 1])
      for (let i = 0; i < 3; i++)
        hood.box(s * 0.36, hoodY(0.4, 1.25 - i * 0.09) - 0.004, -(1.25 - i * 0.09), 0.26, 0.012, 0.05);
  }
  P('hood').hinge = { p: V(0, S.cowl, hz1), axis: 'x', sign: 1, max: 1.0 };
  P('hood').kind = 'hood';
  P('hood').handle = V(0, S.nose, S.f);

  // ---- front face
  const fz = (x) => S.f - (boxy ? 0.06 : 0.13) * Math.min(1, Math.abs(x) / S.hw) ** 2.6,
    fy0 = S.sill - 0.01,
    XF = (y) => X(S.f, clamp(y, S.sill, S.belt));
  const face = (g, x0, x1, y0, y1, o = {}) =>
    surf(
      g,
      o.n ?? 4,
      1,
      (u, v) => {
        const x = lerp(x0, x1, u),
          y = lerp(y0, y1, v);
        return [x, y, fz(x) + (o.d ?? 0) - (o.lean ?? 0) * v];
      },
      [0, 0, 1],
      { fit: o.fit },
    );
  const lean = boxy ? 0.01 : 0.05,
    H = S.nose - fy0;
  paint(body, mult);
  surf(
    body,
    8,
    3,
    (u, v) => {
      const t = u * 2 - 1,
        y = lerp(fy0, S.nose - 0.0, v),
        x = t * XF(y);
      return [x, y, fz(x) - lean * v * v];
    },
    [0, 0, 1],
    { shade: (u, v) => 0.78 + 0.22 * v },
  );
  const lampY = S.nose - (boxy ? 0.2 : 0.145),
    fo = 0.012;
  const round = S.lamps === 'round',
    lw = round ? (boxy ? 0.11 : 0.088) : S.lamps === 'slim' ? 0.17 : 0.13,
    lh = round ? lw : S.lamps === 'slim' ? 0.05 : S.lamps === 'popup' ? 0.045 : 0.075,
    lxc = XF(lampY) - lw - (round ? 0.07 : 0.045);
  const lampD = fo + 0.012 - lean * 0.6;
  const lamps = [];
  for (const s of [-1, 1]) {
    body.tex(round ? 'headlamp' : 'headsq', null, { emit: EMIT.HEAD, gloss: 0.5 });
    if (round) {
      const z = fz(lxc) + lampD + 0.01;
      body.push();
      body.move(s * lxc, lampY, -z + 0.02);
      body.rot(-Math.PI / 2, 0, 0);
      body.cyl(0, 0, 0, lw, lw * 0.96, 0.035, 14, 1);
      body.pop();
      chrome(body);
      body.push();
      body.move(s * lxc, lampY, -z + 0.03);
      body.rot(-Math.PI / 2, 0, 0);
      body.cyl(0, 0, 0, lw + 0.016, lw + 0.012, 0.03, 14, 1);
      body.pop();
    } else face(body, s * lxc - lw, s * lxc + lw, lampY - lh, lampY + lh, { fit: true, d: lampD, n: 3 });
    lamps.push(V(s * lxc, lampY, fz(lxc) + 0.05));
    body.tex('white', '#d8812c', { gloss: 0.4 });
    const iy = lampY - lh - 0.055;
    face(body, s * lxc - 0.06, s * lxc + 0.06, iy - 0.02, iy + 0.02, { d: fo + 0.004, n: 1 });
  }
  const gw = lxc - lw - 0.04;
  body.tex('grille', null, { gloss: 0.1 });
  if (S.lamps !== 'popup')
    face(body, -gw, gw, lampY - (boxy ? 0.13 : 0.07), lampY + (boxy ? 0.12 : 0.07), { fit: true, d: fo - lean * 0.4 });
  else {
    dark(body);
    face(body, -0.5, 0.5, fy0 + 0.13, fy0 + 0.2, { d: fo });
  }
  const bump = (rear) => {
    const y0 = S.sill + (boxy ? 0.0 : 0.04),
      h = boxy ? 0.15 : 0.12,
      z = rear ? S.b : S.f,
      sg = rear ? -1 : 1,
      zz = (x) => (rear ? S.b + 0.07 * Math.min(1, Math.abs(x) / S.hw) ** 2.6 : fz(x));
    st === 'coupe' ? paint(body, mult) : st === 'sedan' ? dark(body) : chrome(body);
    const XX = X(z, y0) + 0.01;
    surf(
      body,
      8,
      1,
      (u, v) => {
        const x = (u * 2 - 1) * XX;
        return [x, y0 + v * h, zz(x) + sg * 0.055];
      },
      [0, 0, sg],
    );
    surf(
      body,
      8,
      1,
      (u, v) => {
        const x = (u * 2 - 1) * XX;
        return [x, y0 + h, zz(x) + sg * 0.055 * (1 - v)];
      },
      [0, 1, 0],
    );
    surf(
      body,
      8,
      1,
      (u, v) => {
        const x = (u * 2 - 1) * XX;
        return [x, y0, zz(x) + sg * 0.055 * (1 - v)];
      },
      [0, -1, 0],
    );
    for (const s of [-1, 1])
      flat(
        body,
        [s * XX, y0, zz(XX) + sg * 0.055],
        [s * XX, y0, zz(XX) - sg * 0.3],
        [s * XX, y0 + h, zz(XX) - sg * 0.3],
        [s * XX, y0 + h, zz(XX) + sg * 0.055],
        [s, 0, 0],
      );
  };
  bump(false);
  bump(true);
  const plate = (z, sg, y) => {
    body.tex('white', '#e8e2cc', { gloss: 0.15 });
    flat(body, [-0.24, y, z], [0.24, y, z], [0.24, y + 0.105, z], [-0.24, y + 0.105, z], [0, 0, sg]);
    body.tex('white', '#2c2a28');
    for (let i = 0; i < 6; i++) {
      const x = -0.19 + i * 0.075 + (i > 2 ? 0.02 : 0);
      flat(
        body,
        [x - 0.02, y + 0.025, z + sg * 0.004],
        [x + 0.02, y + 0.025, z + sg * 0.004],
        [x + 0.02, y + 0.08, z + sg * 0.004],
        [x - 0.02, y + 0.08, z + sg * 0.004],
        [0, 0, sg],
      );
    }
  };
  plate(S.f + 0.062, 1, S.sill + 0.05);

  // ---- rear face and tailgate / boot lid
  const by0 = S.sill + 0.0,
    bt = st === 'sedan' || st === 'coupe' ? S.tail : S.belt,
    rz = (x, y) =>
      S.b + 0.07 * Math.min(1, Math.abs(x) / S.hw) ** 2.6 + (st === 'hatch' ? 0.02 : 0) * ((y - by0) / (bt - by0));
  const XR = (y) => X(S.b, clamp(y, S.sill, S.belt)),
    gateY = S.sill + (st === 'pickup' ? 0.16 : 0.2),
    gw2 = st === 'pickup' ? 0.88 : 0.74,
    trunk = P('trunk'),
    tg = trunk.o;
  const rearSurf = (g, u0, u1, y0, y1, o = {}) =>
    surf(
      g,
      o.n ?? 4,
      2,
      (u, v) => {
        const y = lerp(y0, y1, v),
          x = lerp(u0, u1, u) * XR(y);
        return [x, y, rz(x, y) - (o.d ?? 0)];
      },
      [0, 0, o.in ? 1 : -1],
      { fit: o.fit, shade: (u, v) => 0.8 + 0.2 * v },
    );
  paint(body, mult);
  rearSurf(body, -1, 1, by0, gateY, { n: 8 });
  for (const s of [-1, 1]) {
    rearSurf(body, s * gw2, s, gateY, bt - 0.01, { n: 2 });
    trim(body);
    rearSurf(body, s * gw2, s * 0.97, gateY, bt - 0.02, { n: 1, d: -0.05, in: true });
  }
  body.tex('taillamp', null, { emit: EMIT.TAIL, gloss: 0.45 });
  const tw = 1 - gw2 - 0.05,
    ty0 = gateY + (st === 'pickup' ? 0.1 : 0.07),
    ty1 = st === 'wagon' || st === 'van' ? ty0 + 0.34 : ty0 + 0.17;
  for (const s of [-1, 1]) {
    rearSurf(body, s * (gw2 + 0.03), s * (gw2 + 0.03 + tw), ty0, ty1, { n: 1, d: 0.012, fit: true });
    body.s.emit = EMIT.BRAKE;
    body.tex('white', '#8e1512', { emit: EMIT.BRAKE, gloss: 0.4 });
    rearSurf(body, s * (gw2 + 0.05), s * (gw2 + 0.01 + tw), ty0 + (ty1 - ty0) * 0.3, ty0 + (ty1 - ty0) * 0.55, {
      n: 1,
      d: 0.016,
    });
    body.tex('white', '#d8d4c4', { emit: EMIT.REVERSE, gloss: 0.4 });
    rearSurf(body, s * (gw2 + 0.05), s * (gw2 + 0.01 + tw), ty0 + 0.015, ty0 + (ty1 - ty0) * 0.2, { n: 1, d: 0.016 });
    body.tex('taillamp', null, { emit: EMIT.TAIL, gloss: 0.45 });
  }
  paint(tg, mult);
  const g1 = gw2 - 0.012;
  if (st === 'pickup') {
    rearSurf(tg, -g1, g1, gateY, bt - 0.01, { n: 5 });
    paint(tg, 0.3);
    rearSurf(tg, -g1, g1, gateY, bt - 0.01, { n: 1, d: -0.045, in: true });
    flat(
      tg,
      [-g1 * XR(bt), bt - 0.01, S.b + 0.01],
      [g1 * XR(bt), bt - 0.01, S.b + 0.01],
      [g1 * XR(bt), bt - 0.01, S.b + 0.05],
      [-g1 * XR(bt), bt - 0.01, S.b + 0.05],
      [0, 1, 0],
    );
    dark(tg);
    rearSurf(tg, -0.2, 0.2, bt - 0.12, bt - 0.07, { n: 1, d: 0.012 });
    trunk.hinge = { p: V(0, gateY, S.b + 0.02), axis: 'x', sign: 1, max: 1.5 };
    trunk.handle = V(0, bt - 0.1, S.b);
  } else if (st === 'sedan' || st === 'coupe') {
    rearSurf(tg, -g1, g1, gateY, bt - 0.03, { n: 5 });
    const dx = (z) => X(z, top(z) - SH) * 0.865,
      z0 = S.zDeck - 0.02,
      z1 = S.b + 0.03;
    surf(
      tg,
      5,
      4,
      (u, v) => {
        const t = u * 2 - 1,
          z = lerp(z0, z1, v);
        return [
          t * lerp(dx(z), g1 * XR(bt), smooth(0.6, 1, v)),
          top(z) + 0.018 * (1 - t * t) - 0.02 * smooth(0.85, 1, v),
          z,
        ];
      },
      [0, 1, 0],
    );
    tg.tex('fabric', '#3c3a38');
    surf(
      tg,
      1,
      1,
      (u, v) => [(u * 2 - 1) * dx(lerp(z0, z1, v)) * 0.95, top(lerp(z0, z1, v)) - 0.02, lerp(z0, z1, v)],
      [0, -1, 0],
    );
    rearSurf(tg, -g1, g1, gateY, bt - 0.03, { n: 1, d: -0.03, in: true });
    if (st === 'coupe') {
      paint(tg);
      tg.box(0, S.tail + 0.05, -(S.b + 0.12), 1.3, 0.02, 0.16);
      for (const s of [-1, 1]) tg.box(s * 0.5, S.tail - 0.01, -(S.b + 0.12), 0.03, 0.07, 0.1);
    }
    chrome(tg);
    rearSurf(tg, -0.18, 0.18, bt - 0.1, bt - 0.075, { n: 1, d: 0.014 });
    trunk.hinge = { p: V(0, S.belt, S.zDeck), axis: 'x', sign: -1, max: 1.05 };
    trunk.handle = V(0, bt - 0.12, S.b);
  } else {
    rearSurf(tg, -g1, g1, gateY, bt, { n: 5 });
    trim(tg);
    rearSurf(tg, -g1, g1, gateY, bt, { n: 1, d: -0.05, in: true });
    const RW = (u, v, d = 0) => {
      const y = lerp(bt, S.roof - 0.045, v),
        x = u * (gx(y) - 0.0);
      return [x, y, lerp(S.b + 0.03 + 0.02, S.zRoofB, v) - d + 0.05 * Math.abs(u) ** 3];
    };
    const rs = (g, u0, u1, v0, v1, d = 0, hint = [0, 0.1, -1], n = 2) =>
      surf(g, n, 1, (a, b) => RW(lerp(u0, u1, a), lerp(v0, v1, b), d), hint);
    const wu = g1 * 1.06;
    paint(tg, mult);
    if (st === 'van') {
      rs(tg, -wu, -wu + 0.28, 0, 1);
      rs(tg, wu - 0.28, wu, 0, 1);
      rs(tg, -wu + 0.28, wu - 0.28, 0.72, 1);
      rs(tg, -wu + 0.28, wu - 0.28, 0, 0.16);
      tg.s.tm = 1;
      trunk.g.tex('glassy', '#cfe0e0', { gloss: 1 });
      rs(trunk.g, -wu + 0.28, wu - 0.28, 0.16, 0.72);
    } else {
      rs(tg, -wu, -wu + 0.1, 0, 1);
      rs(tg, wu - 0.1, wu, 0, 1);
      rs(tg, -wu + 0.1, wu - 0.1, 0.86, 1);
      rs(tg, -wu + 0.1, wu - 0.1, 0, 0.12);
      trunk.g.tex('glassy', '#cfe0e0', { gloss: 1 });
      rs(trunk.g, -wu + 0.1, wu - 0.1, 0.12, 0.86);
    }
    trim(tg);
    for (const [a, b] of [
      [-wu, -wu + 0.1],
      [wu - 0.1, wu],
    ])
      rs(tg, a, b, 0, 1, -0.03, [0, 0, 1], 1);
    paint(body, mult);
    rs(body, -1, -wu - 0.01, 0, 1.02);
    rs(body, wu + 0.01, 1, 0, 1.02);
    chrome(tg);
    rearSurf(tg, -0.16, 0.16, bt - 0.14, bt - 0.11, { n: 1, d: 0.014 });
    trunk.hinge = { p: V(0, S.roof - 0.03, S.zRoofB), axis: 'x', sign: -1, max: st === 'van' ? 1.35 : 1.25 };
    trunk.handle = V(0, bt - 0.12, S.b);
  }
  plate(S.b - 0.064, -1, S.sill + 0.05);
  trunk.kind = 'trunk';
  dark(body);
  body.push();
  body.move(S.hw * 0.55, S.sill - 0.04, -(S.b - 0.03));
  body.rot(-Math.PI / 2, 0, 0);
  body.cyl(0, 0, 0, 0.026, 0.026, 0.22, 7, 3);
  body.pop();
  // rear glass for cars with a boot, back wall of a pickup cab
  if (st === 'sedan' || st === 'coupe') {
    glass.tex('glassy', '#cfe0e0', { gloss: 1 });
    surf(
      glass,
      4,
      2,
      (u, v) => {
        const t = u * 2 - 1,
          y = lerp(S.belt, S.roof - 0.035, v);
        return [t * (gx(y) - 0.05), y, lerp(S.zDeck, S.zRoofB, v) - 0.03 * (1 - t * t)];
      },
      [0, 0.4, -1],
    );
    paint(body, mult);
    for (const s of [-1, 1])
      surf(
        body,
        1,
        2,
        (u, v) => {
          const y = lerp(S.belt - 0.02, S.roof - 0.02, v);
          return [s * (gx(y) - u * 0.055), y, lerp(S.zDeck, S.zRoofB, v) - 0.002];
        },
        [0, 0.4, -1],
      );
    trim(body);
    flat(
      body,
      [-gx(S.belt), S.belt - 0.01, S.zDeck + 0.3],
      [gx(S.belt), S.belt - 0.01, S.zDeck + 0.3],
      [gx(S.belt), S.belt - 0.01, S.zDeck - 0.02],
      [-gx(S.belt), S.belt - 0.01, S.zDeck - 0.02],
      [0, 1, 0],
    );
  }
  if (st === 'pickup') {
    const z = S.zRoofB;
    paint(body, mult);
    const q = (x0, x1, y0, y1) => {
      flat(body, [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], [0, 0, -1]);
    };
    const hw = gx(S.belt);
    q(-hw, hw, S.sill + 0.12, S.belt + 0.05);
    q(-hw, -hw + 0.16, S.belt + 0.05, S.roof - 0.05);
    q(hw - 0.16, hw, S.belt + 0.05, S.roof - 0.05);
    q(-hw + 0.16, hw - 0.16, S.roof - 0.12, S.roof - 0.03);
    trim(body);
    flat(
      body,
      [-hw, S.sill + 0.1, z + 0.04],
      [hw, S.sill + 0.1, z + 0.04],
      [hw, S.belt + 0.05, z + 0.04],
      [-hw, S.belt + 0.05, z + 0.04],
      [0, 0, 1],
    );
    glass.tex('glassy', '#cfe0e0', { gloss: 1 });
    flat(
      glass,
      [-hw + 0.16, S.belt + 0.05, z],
      [hw - 0.16, S.belt + 0.05, z],
      [hw - 0.16, S.roof - 0.12, z],
      [-hw + 0.16, S.roof - 0.12, z],
      [0, 0, -1],
    );
  }

  // ---- underside
  dark(body);
  body.s.col = [30, 29, 28];
  const ix = S.hw - 0.28;
  const under = (z0, z1, w) =>
    flat(
      body,
      [-w, S.sill - 0.005, z0],
      [w, S.sill - 0.005, z0],
      [w, S.sill - 0.005, z1],
      [-w, S.sill - 0.005, z1],
      [0, -1, 0],
    );
  under(S.f - 0.06, wf + ra, S.hw * 0.92);
  under(wf + ra, wf - ra, ix);
  under(wf - ra, wr + ra, S.hw * 0.95);
  under(wr + ra, wr - ra, ix);
  under(wr - ra, S.b + 0.05, S.hw * 0.95);

  // ---- cabin
  const FL = S.sill + 0.05,
    bedY = st === 'pickup' ? S.sill + 0.17 : S.sill + (st === 'van' ? 0.13 : 0.15),
    eyeX = -S.hw * 0.47,
    seatZ = st === 'van' ? 0.62 : S.doors[0][1] + (st === 'pickup' ? 0.26 : st === 'coupe' ? 0.24 : 0.3),
    seatY = FL + (boxy ? 0.32 : st === 'coupe' ? 0.13 : 0.2);
  const cabBack =
    st === 'pickup'
      ? S.zRoofB + 0.04
      : st === 'van'
        ? 0.12
        : spec.seats > 2
          ? zd1 - (st === 'hatch' ? 0.42 : S.doors.length > 1 ? 0.1 : 0.2)
          : zd1 - 0.12;
  inn.tex('fabric', '#4a4238', { sky: 0.75 });
  const wIn = S.hw - 0.075;
  flat(inn, [-wIn, FL, S.zCowl - 0.02], [wIn, FL, S.zCowl - 0.02], [wIn, FL, cabBack], [-wIn, FL, cabBack], [0, 1, 0]);
  trim(inn);
  flat(
    inn,
    [-wIn, FL, S.zCowl - 0.04],
    [wIn, FL, S.zCowl - 0.04],
    [wIn, S.cowl - 0.02, S.zCowl - 0.02],
    [-wIn, S.cowl - 0.02, S.zCowl - 0.02],
    [0, 0, -1],
  );
  inn.box(0, FL, -(S.zCowl + cabBack) / 2 + 0.1, 0.2, 0.1, (S.zCowl - cabBack) * 0.75); // tunnel
  const seat = (x, z, w, y = seatY) => {
    inn.tex(SEAT[0], SEAT[1], { sky: 0.9 });
    inn.box(x, y - 0.1, -z, w, 0.15, 0.5);
    inn.push();
    inn.move(x, y, -(z - 0.24));
    inn.rot(0.2, 0, 0);
    inn.box(0, 0, 0, w, 0.56, 0.12);
    if (w < 0.7) inn.box(0, 0.6, 0.01, 0.24, 0.14, 0.08);
    inn.pop();
    inn.tex('plastic', '#2f2c29', { sky: 0.95 });
    inn.box(x, FL, -z, w * 0.8, y - 0.1 - FL, 0.42);
  };
  const seatW = Math.min(0.52, S.hw * 0.62);
  seat(eyeX, seatZ, seatW);
  seat(-eyeX, seatZ, seatW);
  const seats = [
    { x: eyeX, y: seatY, z: seatZ },
    { x: -eyeX, y: seatY, z: seatZ },
  ];
  if (spec.seats > 2) {
    const rsZ = cabBack + 0.42;
    seat(0, rsZ, S.hw * 2 - 0.3, seatY + 0.02);
    seats.push({ x: eyeX * 0.95, y: seatY + 0.02, z: rsZ }, { x: -eyeX * 0.95, y: seatY + 0.02, z: rsZ });
    if (spec.seats > 4) seats.push({ x: 0, y: seatY + 0.02, z: rsZ });
  }
  if (wf - ra < S.zCowl - 0.05) {
    inn.tex('fabric', '#4a4238', { sky: 0.7 });
    const z1 = Math.min(S.zCowl - 0.02, wf + ra);
    for (const s of [-1, 1])
      inn.box(s * (S.hw - 0.19), FL - 0.02, -(wf - ra + z1) / 2, 0.24, R + ra - FL + 0.05, z1 - wf + ra);
  } // wheel houses in the footwell
  // dashboard
  const dashY = S.cowl - 0.025,
    dz0 = S.zCowl - 0.0,
    dz1 = S.zCowl - 0.3,
    dashTex = opt.id === 'bergman' || opt.id === 'aurelin' ? 'wood' : 'plastic';
  inn.tex('plastic', '#565049', { sky: 0.8 });
  surf(
    inn,
    4,
    3,
    (u, v) => {
      const x = (u * 2 - 1) * wIn;
      return [x, dashY + 0.015 * Math.sin(v * 3.14) - (v > 0.9 ? 0.012 : 0), lerp(dz0 + 0.03, dz1, v)];
    },
    [0, 1, 0],
  );
  inn.tex(dashTex, dashTex === 'wood' ? '#8a5a34' : TRIM, { sky: 0.95 });
  surf(inn, 4, 2, (u, v) => [(u * 2 - 1) * wIn, dashY - 0.01 - v * 0.27, dz1 + 0.0 + v * v * 0.12], [0, 0, -1]);
  trim(inn);
  flat(
    inn,
    [-wIn, dashY - 0.28, dz1 + 0.12],
    [wIn, dashY - 0.28, dz1 + 0.12],
    [wIn, dashY - 0.28, dz0],
    [-wIn, dashY - 0.28, dz0],
    [0, -1, 0],
  );
  // instruments: leaning back towards the driver, clear of the hood above them, fuel between the big two
  const gr = 0.077,
    gy = dashY - 0.078,
    gz = dz1 - 0.05,
    ct = Math.cos(DIAL_TILT),
    sn = Math.sin(DIAL_TILT);
  inn.tex('plastic', '#1d1b1a', { sky: 0.95 });
  inn.push();
  inn.move(eyeX, gy, -gz);
  inn.rot(-DIAL_TILT, 0, 0);
  inn.box(0, -0.092, -0.032, 0.42, 0.184, 0.04);
  inn.box(0, 0.09, -0.02, 0.44, 0.012, 0.075);
  inn.pop();
  const vmax = opt.id === 'merle' || opt.id === 'aurelin' ? 240 : 180;
  // a point on the tilted face: up along it, out towards the driver
  const onDial = (x, up, out = 0) => [x, gy + up * ct + out * sn, gz + up * sn - out * ct];
  const gauge = (t, x, up, r) => {
    inn.tex(t, null, { emit: EMIT.DASH, sky: 0.95 });
    const o = 0.009;
    flat(
      inn,
      onDial(x - r, up - r, o),
      onDial(x + r, up - r, o),
      onDial(x + r, up + r, o),
      onDial(x - r, up + r, o),
      [0, sn, -ct],
      { uv: (u, v) => [u, 1 - v] },
    );
  };
  gauge(vmax === 240 ? 'speedo2' : 'speedo', eyeX - 0.108, 0.006, gr);
  gauge('tacho' + spec.red, eyeX + 0.108, 0.006, gr);
  gauge('fuelg', eyeX, 0.046, 0.037);
  inn.s.emit = 0;
  const needles = [
    [eyeX - 0.108, 0.006, 0.058],
    [eyeX + 0.108, 0.006, 0.058],
    [eyeX, 0.046, 0.026],
  ].map(([x, up, l]) => ({ p: V(...onDial(x, up, 0.013)), l }));
  inn.tex('radio', null, { sky: 0.95 });
  flat(
    inn,
    [-0.1, dashY - 0.17, dz1 - 0.006 + 0.02],
    [0.1, dashY - 0.17, dz1 - 0.006 + 0.02],
    [0.1, dashY - 0.08, dz1 - 0.008],
    [-0.1, dashY - 0.08, dz1 - 0.008],
    [0, 0, -1],
    { uv: (u, v) => [u, 1 - v] },
  ); // same picture as the house radio, on purpose
  inn.tex('plastic', '#24211f', { sky: 0.95 });
  for (let i = 0; i < 3; i++) {
    inn.push();
    inn.move(-0.06 + i * 0.06, dashY - 0.21, -(dz1 + 0.05));
    inn.rot(Math.PI / 2, 0, 0);
    inn.cyl(0, 0, 0, 0.016, 0.013, 0.03, 8, 1);
    inn.pop();
  }
  for (const x of [-0.24, 0.24, wIn - 0.12, -wIn + 0.1]) inn.box(x, dashY - 0.09, -dz1 + 0.004, 0.11, 0.05, 0.02);
  inn.tex('rubber', '#c0bab0', { sky: 0.95 });
  [-0.12, 0, 0.12].forEach((x) =>
    inn
      .push()
      .move(eyeX + x, FL + 0.08, -(S.zCowl - 0.14))
      .rot(0.5, 0, 0)
      .box(0, 0, 0, 0.06, 0.09, 0.015)
      .pop(),
  );
  if ((st !== 'van' && st !== 'pickup' && spec.seats > 2) || st === 'coupe') {
    trim(inn);
    inn.box(0, FL + 0.1, -(seatZ - 0.05), 0.12, 0.1, 0.4);
  }
  const mirror = [
    [-0.12, S.roof - 0.155, S.zWs - 0.045],
    [0.12, S.roof - 0.095, S.zWs - 0.045],
  ];
  inn.tex('plastic', '#1d1b1a');
  inn.box(0, S.roof - 0.165, -(S.zWs - 0.03), 0.26, 0.078, 0.022);
  inn.box(0, S.roof - 0.1, -(S.zWs - 0.01), 0.02, 0.06, 0.02);

  // ---- load space
  const wh = R + ra - 0.02;
  let cargo;
  if (st === 'pickup') {
    body.tex('metal', '#4e5650', { gloss: 0.05 });
    const w = S.hw - 0.09;
    flat(
      body,
      [-w, bedY, S.zRoofB - 0.05],
      [w, bedY, S.zRoofB - 0.05],
      [w, bedY, S.b + 0.03],
      [-w, bedY, S.b + 0.03],
      [0, 1, 0],
    );
    for (let i = -3; i <= 3; i++) body.box(i * 0.2, bedY, -(S.zRoofB + S.b) / 2, 0.05, 0.014, S.zRoofB - S.b - 0.12);
    paint(body, 0.4);
    flat(
      body,
      [-w, bedY, S.zRoofB - 0.052],
      [w, bedY, S.zRoofB - 0.052],
      [w, S.belt, S.zRoofB - 0.052],
      [-w, S.belt, S.zRoofB - 0.052],
      [0, 0, -1],
    );
    for (const s of [-1, 1]) body.box(s * (w - 0.1), bedY, -wr, 0.22, wh - bedY > 0 ? wh - bedY : 0.05, ra * 2);
    cargo = {
      cx: 0,
      y: bedY + 0.014,
      cz: -(S.zRoofB - 0.05 + S.b) / 2,
      hx: w - 0.02,
      hz: (S.zRoofB - 0.05 - S.b) / 2 - 0.05,
      h: 1.1,
      open: true,
    };
  } else {
    const cz0 = st === 'sedan' || st === 'coupe' ? S.zDeck + 0.12 : cabBack + (spec.seats > 2 ? 0.08 : 0),
      w = S.hw - 0.1;
    inn.tex(st === 'van' ? 'wood' : 'fabric', st === 'van' ? '#9a8058' : '#3f3a34', { sky: 0.8 });
    flat(inn, [-w, bedY, cz0], [w, bedY, cz0], [w, bedY, S.b + 0.05], [-w, bedY, S.b + 0.05], [0, 1, 0]);
    trim(inn);
    flat(inn, [-w, FL, cz0], [w, FL, cz0], [w, bedY, cz0], [-w, bedY, cz0], [0, 0, 1]);
    if (st === 'van' || st === 'sedan' || st === 'coupe') {
      const hh = st === 'van' ? S.roof - 0.1 : S.belt - 0.03;
      inn.tex(st === 'van' ? 'metal' : 'fabric', st === 'van' ? '#6d6a62' : '#45403a', { sky: 0.8 });
      const ww2 = st === 'van' ? gx(S.belt) - 0.05 : w;
      for (const h of [-1, 1])
        flat(
          inn,
          [-ww2, FL, cz0 + h * 0.012],
          [ww2, FL, cz0 + h * 0.012],
          [ww2 * (st === 'van' ? 0.96 : 1), hh, cz0 + h * 0.012],
          [-ww2 * (st === 'van' ? 0.96 : 1), hh, cz0 + h * 0.012],
          [0, 0, h],
        );
    }
    for (const s of [-1, 1]) {
      inn.tex('fabric', '#38332e', { sky: 0.8 });
      if (wr < cz0 + ra)
        inn.box(s * (w - 0.08), bedY, -Math.min(wr, cz0 - 0.1), 0.18, Math.max(0.05, wh - bedY), ra * 1.8);
    }
    const len = cz0 - S.b - 0.1;
    cargo = {
      cx: 0,
      y: bedY,
      cz: -(cz0 - 0.03 + S.b + 0.07) / 2,
      hx: w - 0.06,
      hz: len / 2,
      h: (st === 'van' ? S.roof - 0.12 : st === 'sedan' || st === 'coupe' ? S.belt - 0.04 : S.roof - 0.22) - bedY,
      open: false,
    };
  }

  // ---- engine bay
  const E0 = S.f - 0.2,
    E1 = S.zCowl + 0.02,
    bay = P('bay').o,
    bw = (S.hw - 0.12) * 0.9,
    by = S.sill + 0.05;
  bay.tex('metal', '#5a5650', { sky: 0.85 });
  for (const s of [-1, 1])
    flat(
      bay,
      [s * bw, by, E0],
      [s * bw, by, E1],
      [s * bw, top(E1) - 0.06, E1],
      [s * bw, top(E0) - 0.05, E0],
      [-s, 0, 0],
    );
  flat(bay, [-bw, by, E1], [bw, by, E1], [bw, S.cowl - 0.04, E1], [-bw, S.cowl - 0.04, E1], [0, 0, 1]);
  bay.tex('grille', '#777', { sky: 0.8 });
  flat(bay, [-bw, by, E0], [bw, by, E0], [bw, top(E0) - 0.05, E0], [-bw, top(E0) - 0.05, E0], [0, 0, -1], {
    fit: true,
  });
  dark(bay);
  flat(bay, [-bw, by, E0], [bw, by, E0], [bw, by, E1], [-bw, by, E1], [0, 1, 0]);
  const ez = (E0 + E1) / 2 - 0.03,
    eh = Math.min(0.3, S.nose - by - 0.14),
    el = Math.min(0.62, (E0 - E1) * 0.7);
  bay.tex('engine', null, { sky: 0.9 });
  bay.box(0, by, -ez, 0.32, eh, el);
  bay.tex(
    'metal',
    { merle: '#a83a2c', bergman: '#3f5f7d', harrow: '#c06a2c', dobbin: '#5f6b4a', aurelin: '#3a3a3d' }[opt.id] ??
      '#6f6a5c',
    { gloss: 0.15 },
  );
  bay.box(0, by + eh, -ez, 0.17, 0.06, el * 0.92);
  bay.tex('metal', '#8a8478', { gloss: 0.2 });
  bay.cyl(0.17, by + eh + 0.01, -ez + 0.02, 0.12, 0.12, 0.05, 12, 1);
  for (let i = 0; i < 4; i++)
    bay.rod(
      [-0.15, by + eh * 0.7, -(ez - el * 0.35 + (i * el * 0.7) / 3)],
      [-0.28, by + 0.03, -(ez - el * 0.2)],
      0.022,
      5,
    );
  bay.tex('rubber', '#777');
  bay.rod([0.1, by + eh, -(ez + el / 2)], [0.12, by + eh * 0.9, -E0 + 0.03], 0.024, 6);
  const slots = {
    battery: { p: [bw - 0.13, by + 0.06, -(E1 + 0.15)], r: 0.13 },
    oil: { p: [0, by + eh + 0.06, -(ez - el * 0.3)], r: 0.06 },
    coolant: { p: [-bw + 0.1, by + 0.1, -(E0 - 0.14)], r: 0.1 },
    plugs: { p: [-0.12, by + eh + 0.0, -ez], r: 0.13, len: el },
    belt: { p: [0.0, by + eh * 0.55, -(ez + el / 2 + 0.035)], r: 0.13 },
  };
  {
    const g = P('battery').o,
      p = slots.battery.p;
    g.tex('plastic', '#2b2a2c', { sky: 0.95 });
    g.box(p[0], p[1], p[2], 0.17, 0.16, 0.24);
    g.tex('plastic', '#7d8a90');
    g.box(p[0], p[1] + 0.16, p[2], 0.16, 0.015, 0.23);
    g.tex('metal', '#b8b0a0');
    g.cyl(p[0], p[1] + 0.17, p[2] - 0.08, 0.012, 0.012, 0.03, 6, 1);
    g.cyl(p[0], p[1] + 0.17, p[2] + 0.08, 0.012, 0.012, 0.03, 6, 1);
    g.tex('rubber', '#d04030');
    g.s.col = [190, 50, 40];
    g.rod([p[0], p[1] + 0.195, p[2] - 0.08], [p[0] - 0.2, p[1] + 0.12, p[2] - 0.14], 0.01, 4);
  }
  {
    const g = P('oil').o,
      p = slots.oil.p;
    g.tex('plastic', '#d3a32c', { sky: 0.95 });
    g.cyl(p[0], p[1], p[2], 0.036, 0.032, 0.03, 8, 1);
    g.box(p[0], p[1] + 0.03, p[2], 0.056, 0.012, 0.012);
  }
  {
    const g = P('coolant').o,
      p = slots.coolant.p;
    g.tex('plastic', '#c3d2b0', { sky: 0.95, gloss: 0.15 });
    g.box(p[0], p[1], p[2], 0.12, 0.17, 0.18);
    g.tex('plastic', '#3a5f8a');
    g.cyl(p[0], p[1] + 0.17, p[2], 0.03, 0.03, 0.025, 8, 1);
  }
  {
    const g = P('plugs').o,
      p = slots.plugs.p;
    for (let i = 0; i < 4; i++) {
      const z = p[2] - el * 0.33 + (i * el * 0.66) / 3;
      g.tex('plastic', '#e8e2d6', { sky: 0.95 });
      g.rod([p[0], p[1] - 0.04, z], [p[0] - 0.05, p[1] + 0.05, z], 0.012, 5);
      g.tex('rubber', '#8a8a96');
      g.rod([p[0] - 0.05, p[1] + 0.05, z], [p[0] + 0.05, p[1] + 0.085, p[2]], 0.007, 4);
    }
  }
  {
    const g = P('belt').o,
      p = slots.belt.p;
    g.tex('rubber', null, { sky: 0.95 });
    const q = [
      [-0.1, 0.05],
      [0.1, 0.08],
      [0.02, -0.1],
    ];
    for (const [x, y] of q) {
      g.push();
      g.move(p[0] + x, p[1] + y, p[2]);
      g.rot(Math.PI / 2, 0, 0);
      g.tex('metal', '#9a9488');
      g.cyl(0, -0.012, 0, 0.042, 0.042, 0.026, 10, 3);
      g.pop();
    }
    g.tex('rubber', '#6a6664');
    for (let i = 0; i < 3; i++) {
      const a = q[i],
        b = q[(i + 1) % 3],
        dx = b[0] - a[0],
        dy = b[1] - a[1],
        l = Math.hypot(dx, dy),
        nx = (-dy / l) * 0.044,
        ny = (dx / l) * 0.044,
        s = i === 2 ? 1 : 1;
      g.rod(
        [p[0] + a[0] + nx * s, p[1] + a[1] + ny * s, p[2]],
        [p[0] + b[0] + nx * s, p[1] + b[1] + ny * s, p[2]],
        0.01,
        4,
      );
    }
  }

  // ---- moving bits of the cabin
  const wheelC = [eyeX, dashY - 0.075 + (boxy ? 0.0 : 0), S.zCowl - 0.5];
  const sw = P('steer').o,
    tilt = boxy ? 0.75 : 0.42,
    sr = boxy ? 0.2 : 0.178;
  sw.tex('plastic', '#201e1c', { gloss: 0.1, sky: 0.8 });
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * 6.2832,
      b = ((i + 1) / 16) * 6.2832;
    sw.rod([Math.cos(a) * sr, Math.sin(a) * sr, 0], [Math.cos(b) * sr, Math.sin(b) * sr, 0], 0.0125, 5);
  }
  for (const a of [0.25, Math.PI - 0.25, -Math.PI / 2])
    sw.rod([0, 0, -0.02], [Math.cos(a) * sr, Math.sin(a) * sr, 0], 0.01, 4);
  sw.tex('plastic', TRIM);
  sw.push();
  sw.rot(Math.PI / 2, 0, 0);
  sw.cyl(0, -0.03, 0, 0.05, 0.045, 0.04, 10, 3);
  sw.pop();
  inn.tex('plastic', '#262321', { sky: 0.9 });
  inn.rod(V(eyeX, wheelC[1] - 0.16, S.zCowl - 0.18), V(wheelC[0], wheelC[1] - 0.012, wheelC[2] + 0.03), 0.03, 7);
  const gear = P('gear').o,
    auto = spec.gearbox === 'auto',
    gb = V(0.0, FL + 0.12, seatZ + (boxy ? 0.42 : 0.34));
  gear.tex('metal', '#c4beb0', { gloss: 0.3, sky: 0.8 });
  gear.rod([0, 0, 0], [0, auto ? 0.15 : 0.24, 0.02], 0.009, 5);
  gear.tex('plastic', '#262321', { gloss: 0.2 });
  if (auto) gear.box(0, 0.15, 0.02, 0.05, 0.05, 0.07);
  else gear.ball(0, 0.255, 0.022, 0.026, 0.028, 0.026, 8, 5);
  inn.tex('rubber', '#8a8480', { sky: 0.9 });
  inn.cyl(gb[0], gb[1] - 0.05, gb[2], 0.07, 0.02, 0.09, 8, 1);
  const nd = P('needle').o;
  nd.tex('white', '#e8562c', { emit: EMIT.DASH });
  nd.box(0.4, -0.035, 0, 1.2, 0.07, 0.03);
  nd.tex('plastic', '#1a1918');
  nd.box(0, -0.11, 0.02, 0.22, 0.22, 0.03);
  // taxi roof sign
  const taxi = P('taxi').o;
  taxi.tex('plastic', '#e8c13a', { emit: EMIT.GLOW });
  taxi.box(0, S.roof + 0.02, -(S.zWs - 0.35), 0.5, 0.13, 0.16);
  taxi.tex('plastic', '#26221e');
  taxi.box(0, S.roof + 0.0, -(S.zWs - 0.35), 0.54, 0.025, 0.2);
  for (let i = 0; i < 4; i++) taxi.box(-0.15 + i * 0.1, S.roof + 0.055, -(S.zWs - 0.35), 0.05, 0.06, 0.164);

  // ---- wheel, axis along x, outer face towards +x
  const wh2 = P('wheel').o,
    wd = spec.ww;
  wh2.tex('rubber', null, { uv: 1 });
  wh2.push();
  wh2.rot(0, 0, -Math.PI / 2);
  wh2.cyl(0, -wd / 2, 0, R, R, wd, 18, 0, { ao: 1 });
  const rr = R * (st === 'coupe' || st === 'sedan' ? 0.72 : 0.64);
  for (const [y0, y1, r0, r1] of [
    [wd / 2, wd / 2 - 0.015, R, rr],
    [-wd / 2, -wd / 2 + 0.01, R, rr],
  ]) {
    const k = wh2.count,
      n = 18,
      up = y0 > 0 ? 1 : -1;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * 6.2832;
      wh2.vert(Math.cos(a) * r0, y0, Math.sin(a) * r0, 0, up, 0, i / 3, 0, 0.9);
      wh2.vert(Math.cos(a) * r1, y1, Math.sin(a) * r1, 0, up, 0, i / 3, 0.3, 1.1);
    }
    for (let i = 0; i < n; i++) {
      const q = k + i * 2;
      up > 0 ? wh2.i.push(q, q + 1, q + 2, q + 1, q + 3, q + 2) : wh2.i.push(q, q + 2, q + 1, q + 1, q + 2, q + 3);
    }
  }
  wh2.tex(st === 'coupe' || st === 'sedan' ? 'alloy' : 'rim', rusty ? '#b7a894' : '#ffffff', { gloss: 0.25 });
  const face2 = (y, up) => {
    const c = wh2.vert(0, y, 0, 0, up, 0, 0.5, 0.5),
      k = wh2.count,
      n = 18;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * 6.2832;
      wh2.vert(Math.cos(a) * rr, y, Math.sin(a) * rr, 0, up, 0, 0.5 + Math.cos(a) * 0.48, 0.5 + Math.sin(a) * 0.48);
    }
    for (let i = 0; i < n; i++) up > 0 ? wh2.i.push(c, k + i + 1, k + i) : wh2.i.push(c, k + i, k + i + 1);
  };
  face2(wd / 2 - 0.025, 1);
  wh2.s.col = [90, 86, 80];
  face2(-wd / 2 + 0.03, -1);
  wh2.pop();

  // ---- single-mesh version for the distance
  const far = new Geo();
  for (const n of ['body', 'hood', 'trunk', ...doors]) far.add(parts[n].o);
  const fg = new Geo();
  for (const n of ['body', 'trunk', ...doors]) fg.add(parts[n].g);
  for (let i = 0; i < fg.m.length; i += 4) {
    fg.m[i + 2] = 170;
    fg.c[i] = 52;
    fg.c[i + 1] = 60;
    fg.c[i + 2] = 64;
  }
  far.add(fg);
  for (const [x, z] of [
    [-1, wf],
    [1, wf],
    [-1, wr],
    [1, wr],
  ]) {
    far.push();
    far.move((x * spec.track) / 2, R, -z);
    if (x < 0) far.rot(0, Math.PI, 0);
    far.add(wh2);
    far.pop();
  }

  const out = {
    parts: {},
    far: far.build(),
    doors,
    seats: seats.map((q) => ({ x: q.x, y: q.y, z: -q.z })),
    eye: { x: eyeX, y: Math.min(S.roof - 0.19, seatY + 0.66), z: -(seatZ + 0.03) },
    needles,
    vmax,
    mirror: mirror.map((m) => V(...m)),
    steer: { p: V(...wheelC), tilt },
    gearPos: gb,
    auto,
    cargo,
    slots,
    lamps,
    hw: S.hw,
    taxiY: S.roof,
    fuelCap: V(S.hw * 0.98, S.belt - 0.12, st === 'pickup' ? S.zRoofB - 0.3 : wr + 0.02),
    wheelBox: { R, ww: wd },
    ignition: V(eyeX + 0.13, dashY - 0.2, dz1 + 0.0),
    radio: V(0, dashY - 0.125, dz1),
    box: [S.hw, S.roof, Math.max(S.f, -S.b)],
  };
  for (const n in parts) {
    const p = parts[n];
    out.parts[n] = {
      geo: p.o.count ? p.o.build() : null,
      glass: p.g.count ? p.g.build() : null,
      hinge: p.hinge,
      kind: p.kind,
      idx: p.idx,
      handle: p.handle,
      mirror: p.mirror,
      verts: p.o.count,
    };
  }
  return out;
}
