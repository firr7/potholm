// Everything outside the streets: bridge, scrapyard, timber yard, pier, landmarks, taxi stops, and where trees grow.
import { EMIT } from '../gfx/geo.js';
import { addModel } from '../gfx/models.js';
import { clamp, fbm, lerp, noise2, rng } from '../core/math.js';
import { ADDRESSES, HALF, LANDMARKS, PLACES, RIVER_W, SURF, WATER_Y } from './layout.js';
import { lakeDist, riverDist } from './terrain.js';
import { counter, lamppost, roadsign, shell, slab } from './buildings.js';

export const FIELDS = [
  [230, -130, 62, 52],
  [236, 420, 58, 62],
  [150, 590, 70, 44],
  [762, 196, 46, 62],
  [-590, 170, 46, 56],
  [-250, -190, 78, 56],
  [372, -150, 52, 46],
  [752, -110, 52, 44],
];
export function buildCountry(W) {
  const T = W.T,
    R = rng(77);
  // --- bridges: deck follows the road profile, railings catch mistakes
  for (const r of T.roads) {
    if (r.id !== 'loop' && r.id !== 'shore') continue;
    let a = -1;
    const segs = [];
    for (let i = 0; i < r.n; i++) {
      const on = riverDist(r.x[i], r.z[i]) < RIVER_W + 11;
      if (on && a < 0) a = i;
      if (!on && a >= 0) {
        segs.push([a, i]);
        a = -1;
      }
    }
    for (const [i0, i1] of segs) {
      const wood = r.id === 'shore',
        mid = (i0 + i1) >> 1,
        S = W.site(r.x[mid], r.z[mid], 0, 0),
        g = S.g;
      g.pop();
      g.push();
      const hw = r.hw + 0.5,
        y = (i, s) => r.y[i] - r.cam[i] * s * r.hw;
      for (let i = i0; i < i1; i++) {
        const j = i + 1,
          P = (k, s, dy) => [r.x[k] - r.tz[k] * s * hw, y(k, s) + dy, r.z[k] + r.tx[k] * s * hw];
        g.tex(wood ? 'planks' : 'concrete', wood ? '#8a6e4a' : '#b8b0a0');
        for (const s of [-1, 1]) {
          s > 0
            ? g.quad(P(j, s, -0.6), P(i, s, -0.6), P(i, s, 0.12), P(j, s, 0.12))
            : g.quad(P(i, s, -0.6), P(j, s, -0.6), P(j, s, 0.12), P(i, s, 0.12));
          g.quad(P(i, s, 0.12), P(j, s, 0.12), P(j, s * 0.9, 0.12), P(i, s * 0.9, 0.12), null, null, true);
          g.quad(P(j, s * 0.9, 0.0), P(i, s * 0.9, 0.0), P(i, s * 0.9, 0.12), P(j, s * 0.9, 0.12), null, null, true);
        }
        g.quad(P(i, -1, -0.6), P(i, 1, -0.6), P(j, 1, -0.6), P(j, -1, -0.6), null, null, true);
        if (wood) {
          g.quad(P(i, -1, 0.02), P(j, -1, 0.02), P(j, 1, 0.02), P(i, 1, 0.02), null, null, true);
        }
        g.tex(wood ? 'planks' : 'metal', wood ? '#7a6242' : '#8fa39a');
        for (const s of [-1, 1]) {
          const p = P(i, s * 0.96, 0.1),
            q = P(j, s * 0.96, 0.1);
          g.rod(p, [p[0], p[1] + 1.0, p[2]], wood ? 0.06 : 0.045, 5);
          for (const h of wood ? [0.55, 1.0] : [0.4, 0.7, 1.0])
            g.rod([p[0], p[1] + h, p[2]], [q[0], q[1] + h, q[2]], wood ? 0.045 : 0.035, 4);
          const L = Math.hypot(q[0] - p[0], q[2] - p[2]);
          W.solids.push([
            (p[0] + q[0]) / 2,
            (p[1] + q[1]) / 2 + 0.5,
            (p[2] + q[2]) / 2,
            0.07,
            0.55,
            L / 2 + 0.1,
            Math.atan2(q[0] - p[0], q[2] - p[2]),
            null,
          ]);
        }
        if ((i - i0) % 5 === 2) {
          const c = P(i, 0, -0.6);
          if (T.height(r.x[i], r.z[i]) < c[1] - 1) {
            g.tex(wood ? 'bark' : 'stone', wood ? '#c8b8a0' : '#a8a092');
            for (const s of [-0.7, 0.7]) {
              const p = P(i, s, -0.6),
                b = T.height(p[0], p[2]) - 1;
              g.cyl(p[0], b, p[2], wood ? 0.2 : 0.6, wood ? 0.18 : 0.5, p[1] - b, 8, 0);
            }
          }
        }
      }
    }
  }
  // --- scrapyard with a scale you drop things on
  {
    const p = PLACES.scrap,
      S = W.site(p.x, p.z, 0, T.pads.find((q) => q.id === 'scrap').h, 'scrap'),
      g = S.g;
    shell(
      S,
      6,
      5,
      2.8,
      {
        f: [
          { a: 0.6, b: 2.4, y0: 0.9, y1: 2.1, k: 'win' },
          { a: 3.4, b: 4.6, y0: 0.12, y1: 2.3, k: 'door' },
        ],
      },
      { out: ['corrugated', '#7a8a86'], floor: ['floorboards', null] },
    );
    S.flatRoof(6, 5, 2.8, 'corrugated', '#7c5a48', 0.1, ['corrugated', '#7a8a86']);
    counter(S, 0, -0.8, 2.6);
    S.npc('scrap', 0, -1.7, 0, 0.12);
    S.lamp(0, 2.4, 0, 7, 1);
    S.sign(p.name, 0, 3.15, 2.62, 5.4, 0.6, { w: 384, h: 44, bg: '#c9a640', fg: '#33261c', lit: true });
    slab(S, 14, 6, 26, 22, 0.03, 'dirt', null, SURF.DIRT);
    g.tex('hazard');
    g.box(8, 0.03, 8, 4.6, 0.14, 4.6);
    g.tex('metal', '#8a867a');
    g.box(8, 0.17, 8, 4.2, 0.03, 4.2);
    S.solid(8, 0, 8, 4.6, 0.2, 4.6, 0, { surf: SURF.FLOOR });
    g.tex('metal', '#c9a640');
    g.box(5.2, 0.03, 9.6, 0.3, 1.5, 0.3);
    S.solid(5.2, 0, 9.6, 0.3, 1.5, 0.3);
    S.sign('SCALE\npull to sell', 5.2, 1.35, 9.77, 0.8, 0.5, { w: 128, h: 72, bg: '#efe6c8', fg: '#7c2a1e' });
    S.spot('sellscrap', 5.2, 1.0, 9.6, 0.5);
    W.areas.scale = { ...S.world(8, 0.2, 8), r: 2.5 };
    for (let i = 0; i < 26; i++) {
      const a = R() * 6.28,
        rr = R.range(0, 1),
        x = 22 + Math.cos(a) * rr * 7,
        z = 4 + Math.sin(a) * rr * 7,
        y = (1 - rr) * 2.6;
      g.push();
      g.move(x, y, z);
      g.rot(R.range(-0.5, 0.5), R() * 6, R.range(-0.5, 0.5));
      addModel(g, R.pick(['scrap_tyre', 'scrap_washer', 'scrap_barrel', 'scrap_engine', 'scrap_radiator']));
      g.pop();
    }
    g.tex('rust');
    g.cyl(22, 0, 4, 7.4, 1.5, 2.6, 9, 1);
    S.solid(22, 0, 4, 10, 1.6, 10);
    g.tex('rust');
    for (const [x, z, q, l] of [
      [-9, -12, 0, 40],
      [30, 0, Math.PI / 2, 42],
    ]) {
      g.push();
      g.move(x + (q ? 0 : 20), 0, z);
      g.rot(0, q, 0);
      g.tex('corrugated', '#8f7a68');
      g.box(0, 0, 0, l, 2.2, 0.06);
      g.pop();
      S.solid(x + (q ? 0 : 20), 0, z, q ? 0.1 : l, 2.2, q ? l : 0.1);
    }
    S.street(8, 4, 6, 14, 0.9);
    lamppost(W, p.x + 3.5, p.z + 11, 0.8);
    S.done();
    W.blockers.push([p.x + 10, p.z + 4, 30]);
  }
  // --- timber yard: where contracts for firewood start, trees grow around it
  {
    const p = PLACES.timberyard,
      y = T.pads.find((q) => q.id === 'timberyard').h,
      S = W.site(p.x, p.z, -Math.PI / 2, y, 'timber'),
      g = S.g;
    shell(
      S,
      5,
      4,
      2.6,
      {
        f: [
          { a: 0.6, b: 1.9, y0: 0.9, y1: 2.0, k: 'win' },
          { a: 2.8, b: 3.9, y0: 0.12, y1: 2.2, k: 'door' },
        ],
      },
      { out: ['vplanks', '#8a5a3a'], floor: ['floorboards', null], inn: ['vplanks', '#b89a70'] },
    );
    g.push();
    g.move(0, 2.6, 0);
    S.gable(5, 4, 0, 1.2, 0.4, 'corrugated', '#5f6a5a', ['vplanks', '#8a5a3a']);
    g.pop();
    S.npc('timber', 0, -0.9, 0, 0.12);
    S.lamp(0, 2.3, 0, 6, 1);
    S.sign('TIMBER YARD', 0, 2.75, 2.12, 3.4, 0.45, { w: 256, h: 40, bg: '#4a5a3a', fg: '#ecdcae', lit: true });
    slab(S, 0, 9, 24, 13, 0.03, 'dirt', null, SURF.DIRT);
    for (const [x, z] of [
      [-9, 0],
      [9, 0.5],
    ]) {
      for (let j = 0; j < 4; j++)
        for (let i = 0; i < 6 - j; i++) {
          g.push();
          g.move(x - 1.5 + i * 0.52 + j * 0.26, 0.26 + j * 0.44, z - 2);
          g.rot(Math.PI / 2, i, 0);
          g.tex(i % 3 ? 'bark' : 'birch');
          g.cyl(0, 0, 0, 0.26, 0.24, 4.2, 7, 3, { cap: 'endgrain' });
          g.pop();
        }
      S.solid(x, 0, z, 3.4, 1.6, 4.2);
    }
    g.tex('hazard');
    for (const [x, z, w, d] of [
      [5, 7, 3.6, 0.1],
      [5, 10.6, 3.6, 0.1],
      [3.2, 8.8, 0.1, 3.7],
      [6.8, 8.8, 0.1, 3.7],
    ])
      g.box(x, 0.03, z, w, 0.02, d);
    S.sign('WOOD IN HERE', 5, 1.3, 6.8, 1.5, 0.36, { w: 192, h: 44, bg: '#d9b03c', fg: '#2c241c' });
    g.tex('metal', '#77756c');
    g.cyl(5, 0, 6.75, 0.035, 0.035, 1.4, 6, 1);
    W.areas.woodpile = { ...S.world(5, 0.05, 8.8), r: 2.2 };
    g.tex('bark');
    g.cyl(-3, 0, 8, 0.42, 0.38, 0.5, 10, 1, { cap: 'endgrain' });
    S.solid(-3, 0, 8, 0.7, 0.5, 0.7);
    W.areas.block = S.world(-3, 0.5, 8);
    S.spot('sellwood', 0, 1.5, 1.3, 0.7);
    lamppost(W, p.x - 12, p.z + 7, 0);
    S.done();
    W.blockers.push([p.x, p.z, 17]);
  }
  // --- pier and kiosk
  {
    const p = PLACES.pier;
    const ang = Math.atan2(-340 - p.x, 250 - p.z),
      D = W.site(p.x, p.z, ang, 0),
      d = D.g;
    const dy = WATER_Y + 1.0;
    for (let i = 0; i < 17; i++) {
      d.tex('planks', '#9a8a6a', { jit: 0.1 });
      d.box(0, dy - 0.08, 2 + i * 2, 2.4, 0.08, 1.96);
      d.tex('bark', '#b8a890');
      for (const x of [-1.05, 1.05]) if (i % 2 === 0) d.cyl(x, dy - 5, 2 + i * 2, 0.12, 0.12, 5.7, 6, 1);
    }
    D.solid(0, dy - 0.3, 18, 2.4, 0.3, 34, 0, { surf: SURF.WOOD });
    d.tex('planks', '#9a8a6a');
    d.box(0, dy - 0.08, 37, 6, 0.08, 4);
    D.solid(0, dy - 0.3, 37, 6, 0.3, 4, 0, { surf: SURF.WOOD });
    d.push();
    d.move(2.2, dy, 36);
    d.rot(0, -0.8, 0);
    addModel(d, 'gchair');
    d.pop();
    d.tex('white', '#ffe2a8', { emit: EMIT.STREET });
    d.box(-2.8, dy + 2, 38.6, 0.16, 0.2, 0.16);
    d.tex('bark');
    d.cyl(-2.8, dy, 38.6, 0.07, 0.06, 2, 6, 1);
    D.street(-2.8, dy + 2.1, 38.2, 12, 1);
    W.glows.push([...Object.values(D.world(-2.8, dy + 2.1, 38.6)), 1]);
    D.done();
    W.areas.pier = D.world(0, dy, 37);
    const K = W.site(p.x - 12, p.z - 10, 0.4, null, null),
      k = K.g;
    k.tex('vplanks', '#5f8aa0');
    k.box(0, 0, 0, 3, 2.3, 2.2);
    K.solid(0, 0, 0, 3, 2.3, 2.2);
    k.push();
    k.move(0, 2.3, 0);
    K.gable(3, 2.2, 0, 0.7, 0.25, 'corrugated', '#c8b48a', ['vplanks', '#5f8aa0']);
    k.pop();
    k.tex('planks', '#d8cfb8');
    k.box(0, 1.0, 1.12, 2, 0.9, 0.05);
    K.sign('CLOSED since 1989\nfish are open', 0, 1.45, 1.16, 1.8, 0.7, {
      w: 224,
      h: 84,
      bg: '#e8dfc0',
      fg: '#3f5f7d',
    });
    K.done();
    W.blockers.push([p.x - 12, p.z - 10, 5]);
  }
  // --- landmarks
  // a timber tower with real stairs: high enough to see over the edge of the hill, down to the village and the town
  const lookoutTower = (S, g, x, z) => {
    const H = 5.6,
      R = 2.1,
      n = 23,
      run = 0.31,
      wood = () => g.tex('planks', '#8a6f52');
    wood();
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        S.box(g, x + a * (R - 0.15), -1.5, z + b * (R - 0.15), 0.24, H + 1.5, 0.24);
        g.box(x + a * (R - 0.15), H, z + b * (R - 0.15), 0.18, 3, 0.18);
      }
    for (const a of [-1, 1]) {
      const e = a * (R - 0.15);
      g.rod([x - R + 0.15, 0.3, z + e], [x + R - 0.15, H - 0.4, z + e], 0.06, 4);
      g.rod([x + R - 0.15, 0.3, z + e], [x - R + 0.15, H - 0.4, z + e], 0.06, 4);
      g.rod([x + e, 0.3, z - R + 0.15], [x + e, H - 0.4, z + R - 0.15], 0.06, 4);
    }
    g.tex('floorboards', '#a08a6a');
    S.box(g, x, H - 0.16, z, R * 2, 0.16, R * 2);
    // rails, with a gap where the stairs arrive on the east side
    wood();
    const rail = (cx, cz, w, d) => {
      g.box(cx, H + 1.0, cz, w, 0.08, d);
      g.box(cx, H + 0.5, cz, w * (w > d ? 1 : 0.7), 0.06, d * (d > w ? 1 : 0.7));
      S.solid(cx, H, cz, w, 1.08, d);
    };
    rail(x, z - R + 0.06, R * 2, 0.1);
    rail(x, z + R - 0.06, R * 2, 0.1);
    rail(x - R + 0.06, z, 0.1, R * 2);
    rail(x + R - 0.06, z - 0.62, 0.1, R * 2 - 1.24);
    g.tex('tiles', '#6e4a3c');
    g.push();
    g.move(x, H + 2.95, z);
    g.rot(0, Math.PI / 4, 0);
    g.cyl(0, 0, 0, 3.4, 0.1, 1.3, 4, 3);
    g.pop();
    // the stairs run away to the east
    const sz = z + R - 0.62;
    g.tex('floorboards', '#8f7a5c');
    for (let i = 0; i < n; i++)
      S.box(g, x + R + 0.12 + i * run, H - 0.16 - (i + 1) * (H / (n + 1)), sz, run + 0.06, 0.1, 1.04);
    const ex = x + R + n * run;
    wood();
    for (const a of [-1, 1]) {
      g.rod([x + R, H - 0.25, sz + a * 0.55], [ex, -0.1, sz + a * 0.55], 0.07, 4);
      g.rod([x + R, H + 0.95, sz + a * 0.55], [ex, 1.15, sz + a * 0.55], 0.04, 4);
      for (let i = 0; i <= 4; i++) {
        const px = lerp(x + R + 0.1, ex - 0.1, i / 4),
          py = lerp(H, 0, i / 4);
        g.box(px, py - 0.25 - (i % 2 ? py : 0), sz + a * 0.55, 0.09, 1.3 + (i % 2 ? py : 0), 0.09);
      }
      for (let i = 0; i < 6; i++) {
        const t = (i + 0.5) / 6;
        S.solid(lerp(x + R, ex, t), lerp(H, 0, t) - 0.2, sz + a * 0.58, (n * run) / 6, 1.7, 0.08);
      }
    }
  };
  const at = (id, y, fn, yaw = 0) => {
    const l = LANDMARKS.find((q) => q.id === id),
      S = W.site(l.x, l.z, yaw, y);
    fn(S, S.g);
    S.done();
    W.blockers.push([l.x, l.z, l.clear ?? 9]);
  };
  at('mast', null, (S, g) => {
    g.tex('concrete', '#b0a898');
    g.box(0, 0, 0, 5, 0.3, 5);
    S.solid(0, 0, 0, 5, 0.3, 5);
    g.tex('metal', '#b8463a');
    const c = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    for (let k = 0; k < 9; k++) {
      g.s.col = k % 2 ? [214, 206, 188] : [184, 64, 50];
      const f0 = 1.5 - k * 0.15,
        f1 = 1.35 - k * 0.15,
        y0 = 0.3 + k * 4,
        y1 = y0 + 4;
      for (let i = 0; i < 4; i++) {
        const a = c[i],
          b = c[(i + 1) % 4];
        g.rod([a[0] * f0, y0, a[1] * f0], [a[0] * f1, y1, a[1] * f1], 0.08, 4);
        g.rod([a[0] * f0, y0, a[1] * f0], [b[0] * f1, y1, b[1] * f1], 0.04, 3);
      }
    }
    g.tex('white', '#ff5040', { emit: EMIT.STREET });
    g.ball(0, 36.6, 0, 0.35);
    W.glows.push([S.x, S.y + 36.6, S.z, -3]);
    S.solid(0, 0, 0, 3, 8, 3);
    for (const [x, z, r] of [
      [-8, 9, 0],
      [0, 11, 0],
    ]) {
      g.push();
      g.move(x, 0, z);
      g.rot(0, r, 0);
      addModel(g, 'bench');
      g.pop();
      S.solid(x, 0, z, 1.5, 0.8, 0.6);
    }
    S.sign(
      'LOOKOUT 88 m\non a clear day you can\nsee somebody else’s problems',
      5,
      1.5,
      11.5,
      2.4,
      1.0,
      { w: 256, h: 108, bg: '#e8dfc0', fg: '#3b4a3a', shadow: null },
      0,
    );
    g.tex('metal', '#8a8a80');
    g.cyl(5, 0, 11.42, 0.05, 0.05, 1.2, 6, 1);
    lookoutTower(S, g, -17, 6);
    W.blockers.push([S.x - 17, S.z + 6, 16], [S.x - 40, S.z + 24, 22], [S.x - 28, S.z + 44, 14]); // keep the view open
  });
  at(
    'windmill',
    null,
    (S, g) => {
      g.tex('vplanks', '#8f7a62');
      g.cyl(0, 0, 0, 3.0, 2.0, 9, 8, 0);
      g.tex('stone', '#a8a092');
      g.cyl(0, 0, 0, 3.3, 3.1, 1.6, 8, 0);
      g.tex('tiles', '#6e4a3c');
      g.cyl(0, 9, 0, 2.3, 0.2, 2.2, 8, 2);
      g.tex('door', '#6a4a34');
      g.quad([-0.6, 0.1, 3.12], [0.6, 0.1, 3.12], [0.6, 2.3, 2.95], [-0.6, 2.3, 2.95], [0, 1, 1, 0]);
      S.solid(0, 0, 0, 5, 9, 5);
      g.push();
      g.move(0, 8.8, 2.5);
      g.rot(0, 0, 0.35);
      g.tex('planks', '#b8a888');
      g.rod([0, 0, -1], [0, 0, 0.4], 0.14, 6);
      for (let i = 0; i < 4; i++) {
        g.push();
        g.rot(0, 0, i * 1.571);
        g.box(0, 0, 0.3, 0.14, 6, 0.1);
        if (i !== 1) for (let k = 0; k < 9; k++) g.box(0.45, 1.2 + k * 0.54, 0.3, 0.9, 0.06, 0.05);
        if (i !== 1 && i !== 2)
          g.quad([0.05, 1.2, 0.36], [0.88, 1.2, 0.36], [0.88, 5.6, 0.36], [0.05, 5.6, 0.36], null, null, true);
        g.pop();
      }
      g.pop();
      for (let i = 0; i < 6; i++) {
        g.tex('hay');
        g.push();
        g.move(-14 + (i % 3) * 2.2, 0.7, 6 + Math.floor(i / 3) * 2.4);
        g.rot(0, 0, Math.PI / 2);
        g.cyl(0, -0.7, 0, 0.75, 0.75, 1.4, 12, 3);
        g.pop();
        S.solid(-14 + (i % 3) * 2.2, 0, 6 + Math.floor(i / 3) * 2.4, 1.4, 1.5, 1.5);
      }
    },
    -Math.PI / 2,
  );
  {
    const y = T.pads.find((q) => q.id === 'farm').h;
    W.house(884, 176, -Math.PI / 2, 12, 8, 2, 3, { y, wall: ['planks', '#b56f4c'] });
    const S = W.site(902, 158, -Math.PI / 2, y),
      g = S.g;
    S.wall(-7, 4.5, 7, 4.5, 0, 4.4, [], { out: ['vplanks', '#8c4232'] });
    S.wall(7, 4.5, 7, -4.5, 0, 4.4, [], { out: ['vplanks', '#8c4232'] });
    S.wall(7, -4.5, -7, -4.5, 0, 4.4, [], { out: ['vplanks', '#8c4232'] });
    S.wall(-7, -4.5, -7, 4.5, 0, 4.4, [], { out: ['vplanks', '#8c4232'] });
    g.push();
    g.move(0, 4.4, 0);
    S.gable(14, 9, 0, 2.8, 0.5, 'corrugated', '#6d6a64', ['vplanks', '#8c4232']);
    g.pop();
    g.tex('planks', '#d8cfb8');
    g.box(0, 0.1, 4.62, 4, 3.4, 0.08);
    g.tex('vplanks', '#7c3a2c');
    g.box(0, 0.2, 4.66, 3.7, 3.1, 0.08);
    S.done();
    W.blockers.push([902, 158, 12]);
    W.lawns.push({ id: 'farm', name: 'Farm yard', x: 868, z: 196, w: 16, d: 10, y });
    W.stops.push([858, 186]);
  }
  at('plane', null, (S, g) => {
    g.push();
    g.move(0, 1.0, 0);
    g.rot(0.28, 0, 0.24);
    g.tex('corrugated', '#c9a43a');
    g.push();
    g.rot(Math.PI / 2, 0, 0);
    g.cyl(0, -3.6, 0, 0.35, 0.75, 3, 9, 3);
    g.cyl(0, -0.6, 0, 0.75, 0.62, 3, 9, 3);
    g.pop();
    g.tex('metal', '#c8c0aa');
    g.box(0, 0.7, 0.4, 9.5, 0.12, 1.5);
    g.push();
    g.rot(0, 0, -0.1);
    g.box(-1.2, -0.6, 0.4, 6.5, 0.12, 1.4);
    g.pop();
    for (const x of [-2.6, 2.6]) for (const z of [0, 0.9]) g.rod([x, -0.4, z], [x, 0.75, z], 0.04, 4);
    g.tex('metal', '#b8463a');
    g.box(0, 0.2, -3.4, 3, 0.08, 0.9);
    g.box(0, 0.2, -3.5, 0.08, 1.3, 0.9);
    g.tex('wood', '#6a4a34');
    g.box(0, -0.9, 2.5, 0.14, 1.9, 0.08);
    g.pop();
    S.solid(0, 0, -0.5, 2, 1.8, 6);
  });
  at(
    'elk',
    null,
    (S, g) => {
      g.tex('concrete', '#b0a898');
      g.box(0, 0, 0, 3, 0.8, 4.6);
      S.solid(0, 0, 0, 3, 0.8, 4.6);
      g.tex('concrete', '#8f867a');
      for (const x of [-0.45, 0.45])
        for (const z of [-1.2, 1.2]) g.rod([x, 0.8, z], [x * 0.9, 3.0, z * 0.9], 0.18, 6, 0.24);
      g.ball(0, 3.4, 0, 0.75, 0.8, 1.7, 9, 6);
      g.rod([0, 3.6, 1.3], [0, 4.7, 2.2], 0.42, 7, 0.32);
      g.ball(0, 4.8, 2.6, 0.32, 0.34, 0.75, 8, 5);
      g.tex('concrete', '#c8bfae');
      for (const s of [-1, 1]) {
        g.rod([s * 0.2, 5.0, 2.3], [s * 1.0, 5.4, 2.0], 0.08, 5);
        g.box(s * 1.35, 5.35, 2.0, 0.9, 0.1, 0.7);
        for (let i = 0; i < 4; i++) g.rod([s * (1.0 + i * 0.25), 5.4, 2.3], [s * (1.05 + i * 0.28), 6.0, 2.5], 0.05, 4);
      }
      S.sign('THE ELK\nerected by public subscription\nand private guilt', 0, 0.45, 2.32, 2.2, 0.6, {
        w: 256,
        h: 72,
        bg: '#c8c0b0',
        fg: '#4a443a',
        border: null,
        shadow: null,
      });
    },
    Math.PI / 2,
  );
  at('stones', null, (S, g) => {
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * 6.28,
        x = Math.cos(a) * 7,
        z = Math.sin(a) * 7,
        h = 1.8 + (i % 3) * 0.6,
        y = T.height(S.x + x, S.z + z) - S.y;
      g.push();
      g.move(x, y - 0.3, z);
      g.rot(0.05 * i, -a, 0.06);
      g.tex('rock', '#c8c4b8');
      g.box(0, 0, 0, 0.55, h + 0.3, 1.1, { ao: 0.6 });
      g.pop();
      S.solid(x, y - 0.3, z, 0.9, h + 0.3, 0.9);
    }
  });
  at('bus', 0, (S, g) => {
    const y = WATER_Y - 1.4;
    g.push();
    g.move(0, y, 0);
    g.rot(0.1, 0.5, -0.16);
    g.tex('corrugated', '#c8b04a');
    g.box(0, 0.4, 0, 2.5, 1.2, 8.5);
    g.tex('planks', '#d8cfb8');
    g.box(0, 2.6, 0, 2.5, 0.3, 8.5);
    g.tex('plastic', '#2f3a3c', { gloss: 0.4 });
    g.box(0, 1.6, 0, 2.4, 1.0, 8.4);
    g.tex('planks', '#d8cfb8');
    for (let i = 0; i < 6; i++) g.box(0, 1.6, -4 + i * 1.6, 2.52, 1.0, 0.12);
    g.pop();
    S.solid(0, y, 0, 3, 3, 8);
  });
  at(
    'mill',
    T.pads.find((q) => q.id === 'mill').h,
    (S, g) => {
      const o = { out: ['stone', '#b0a898'] };
      S.wall(-4.5, 3.5, 4.5, 3.5, -2, 5.4, [], o);
      S.wall(4.5, 3.5, 4.5, -3.5, -2, 5.4, [], o);
      S.wall(4.5, -3.5, -4.5, -3.5, -2, 5.4, [], o);
      S.wall(-4.5, -3.5, -4.5, 3.5, -2, 5.4, [], o);
      g.push();
      g.move(0, 3.4, 0);
      S.gable(9, 7, 0, 2.6, 0.4, 'tiles', '#6e4a3c', ['vplanks', '#8a6a4a']);
      g.pop();
      g.tex('door', '#5a4a34');
      g.quad([-0.6, 0, 3.62], [0.6, 0, 3.62], [0.6, 2.2, 3.62], [-0.6, 2.2, 3.62], [0, 1, 1, 0]);
      for (const x of [-2.6, 2.6]) {
        g.tex('window', '#d8d0b8');
        g.quad([x - 0.5, 1, 3.6], [x + 0.5, 1, 3.6], [x + 0.5, 2.1, 3.6], [x - 0.5, 2.1, 3.6], [0, 1, 1, 0]);
      }
      g.push();
      g.move(5.3, 0.4, 0);
      g.rot(0, 0, -Math.PI / 2);
      g.tex('planks', '#6a5238');
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * 6.283;
        g.push();
        g.rot(0, a, 0);
        g.box(2.2, -0.5, 0, 0.6, 1, 0.06);
        g.rod([0, 0, 0], [2.3, 0, 0], 0.05, 4);
        g.pop();
      }
      g.cyl(0, -0.55, 0, 2.05, 2.05, 0.08, 14, 0);
      g.cyl(0, 0.47, 0, 2.05, 2.05, 0.08, 14, 0);
      g.pop();
    },
    0.2,
  );
  at(
    'chapel',
    T.pads.find((q) => q.id === 'chapel').h,
    (S, g) => {
      const o = { out: ['planks', '#e4dccc'] };
      S.wall(-3.5, 6, 3.5, 6, 0, 3.6, [], o);
      S.wall(3.5, 6, 3.5, -6, 0, 3.6, [], o);
      S.wall(3.5, -6, -3.5, -6, 0, 3.6, [], o);
      S.wall(-3.5, -6, -3.5, 6, 0, 3.6, [], o);
      g.push();
      g.move(0, 3.6, 0);
      g.rot(0, Math.PI / 2, 0);
      S.gable(12, 7, 0, 3.4, 0.3, 'tiles', '#55504c', ['planks', '#e4dccc']);
      g.pop();
      g.tex('planks', '#e4dccc');
      g.box(0, 0, 7, 2.6, 9, 2.6);
      g.tex('tiles', '#55504c');
      g.cyl(0, 9, 7, 2.1, 0.05, 4.4, 4, 2, { ph: Math.PI / 4 });
      S.solid(0, 0, 7, 2.6, 9, 2.6);
      g.tex('door', '#6a4a34');
      g.quad([-0.7, 0.1, 8.33], [0.7, 0.1, 8.33], [0.7, 2.5, 8.33], [-0.7, 2.5, 8.33], [0, 1, 1, 0]);
      for (const s of [-1, 1])
        for (let i = 0; i < 4; i++) {
          g.push();
          g.move(s * 3.6, 1.2, -4.2 + i * 2.6);
          g.rot(0, (s * Math.PI) / 2, 0);
          g.tex('window', '#d8d0b8', { emit: EMIT.WINDOW });
          g.quad([-0.4, 0, 0.02], [0.4, 0, 0.02], [0.4, 1.7, 0.02], [-0.4, 1.7, 0.02], [0, 1, 1, 0]);
          g.pop();
        }
    },
    0,
  );
  W.lawns.push({
    id: 'chapel',
    name: 'Chapel Green',
    x: -285,
    z: -372,
    w: 12,
    d: 18,
    y: T.pads.find((q) => q.id === 'chapel').h,
  });
  // quarry: a pump house and a warning
  {
    const S = W.site(-640, 872, 0.4),
      g = S.g;
    roadsign(W, 'QUARRY\nno swimming, no digging,\nno crying', -628, 868, 0.2, {
      sw: 2.2,
      sh: 1.0,
      w: 256,
      h: 108,
      bg: '#d9b03c',
      fg: '#2c241c',
      y: 1.9,
    });
    g.tex('rust');
    g.box(0, 0, 0, 2.4, 2.0, 2.2);
    S.solid(0, 0, 0, 2.4, 2, 2.2);
    g.rod([1.2, 0.6, 0], [5, -2, 18], 0.18, 7);
    S.done();
  }
  // --- finger posts at junctions
  const post = (x, z, list) => {
    const S = W.site(x, z),
      g = S.g;
    g.tex('planks', '#8a7a58');
    g.box(0, 0, 0, 0.12, 2.9, 0.12);
    S.solid(0, 0, 0, 0.2, 2.9, 0.2);
    list.forEach(([t, tx, tz], i) => {
      const a = Math.atan2(tx - x, tz - z);
      S.g.push();
      S.sg.push();
      S.sg.move(0, 2.65 - i * 0.34, 0);
      S.sg.rot(0, a - Math.PI / 2, 0);
      S.sign(t, 0.75, 0, 0.03, 1.5, 0.3, { w: 176, h: 34, bg: '#efe6cc', fg: '#3b2f22', shadow: null });
      S.sign(t, 0.75, 0, -0.03, 1.5, 0.3, { w: 176, h: 34, bg: '#efe6cc', fg: '#3b2f22', shadow: null }, Math.PI);
      S.sg.pop();
      S.g.pop();
    });
    S.done();
  };
  post(-526, -311, [
    ['Town 2 km', -380, -300],
    ['Lake', -640, -220],
  ]);
  post(68, -243, [
    ['Crooked Mile', 38, -206],
    ['Town', 200, -262],
    ['Village', -95, -332],
  ]);
  post(478, -297, [
    ['Lookout', 492, -372],
    ['Town', 592, -186],
  ]);
  post(-88, -324, [['Timber Yard', -116, -424]]);
  post(-437, 708, [['Quarry', -468, 790]]);
  post(-716, -58, [['Old Pier', -630, -28]]);
  post(650, -24, [['Windmill', 742, 0]]);
  post(-704, 520, [['Scrapyard', -822, 560]]);
  post(-392, -290, [['Loggers Track', -360, -366]]);
  post(-692, 316, [['Shore Track', -610, 372]]);
  // --- power line along the county road, field fences and hay, and the clutter of a town that people live in
  {
    const r = T.roads[0],
      g0 = [];
    for (let i = 6; i < r.n - 8; i += 17) {
      const x = r.x[i] + r.tz[i] * (r.hw + 5),
        z = r.z[i] - r.tx[i] * (r.hw + 5);
      const town = Math.abs(x - 432) < 150 && Math.abs(z - 380) < 136,
        near = T.roads.some(
          (q, k) =>
            k > 0 && Math.min(Math.hypot(q.x[0] - x, q.z[0] - z), Math.hypot(q.x[q.n - 1] - x, q.z[q.n - 1] - z)) < 13,
        );
      if (town || near || riverDist(x, z) < 26 || W.blockers.some((b) => Math.hypot(b[0] - x, b[1] - z) < b[2])) {
        g0.push(null);
        continue;
      }
      g0.push({ x, z, y: T.height(x, z), a: Math.atan2(r.tx[i], r.tz[i]) });
    }
    g0.forEach((p, k) => {
      if (!p) return;
      const S = W.site(p.x, p.z, p.a, p.y),
        g = S.g;
      g.tex('bark', '#c8bca8');
      g.cyl(0, -0.4, 0, 0.13, 0.09, 7.6, 6, 0);
      g.tex('planks', '#8a7a62');
      g.box(0, 6.6, 0, 1.7, 0.11, 0.11);
      g.tex('ceramic', '#d8d4c4', { uv: 0.3 });
      for (const s of [-0.75, 0.75]) g.cyl(s, 6.7, 0, 0.05, 0.03, 0.13, 6, 1);
      S.solid(0, 0, 0, 0.24, 6, 0.24);
      S.done();
      const q = g0[k + 1];
      if (!q) return;
      const w = W.site(0, 0, 0, 0);
      w.done();
      const G = W.chunk(p.x, p.z).g;
      G.tex('plastic', '#2a2826');
      for (const s of [-0.75, 0.75]) {
        const A = [p.x + Math.cos(p.a) * s, p.y + 6.82, p.z - Math.sin(p.a) * s],
          B = [q.x + Math.cos(q.a) * s, q.y + 6.82, q.z - Math.sin(q.a) * s];
        let o = A;
        for (let i = 1; i <= 4; i++) {
          const t = i / 4,
            n = [
              A[0] + (B[0] - A[0]) * t,
              A[1] + (B[1] - A[1]) * t - Math.sin(t * Math.PI) * 0.8,
              A[2] + (B[2] - A[2]) * t,
            ];
          G.rod(o, n, 0.02, 3);
          o = n;
        }
      }
    });
  }
  for (const [fx, fz, w, d] of FIELDS) {
    const post = (x, z, a) => {
      const y = T.height(x, z),
        S = W.site(x, z, a, y),
        g = S.g;
      g.tex('planks', '#8f8468');
      g.box(0, -0.2, 0, 0.09, 1.2, 0.09);
      S.done();
    };
    const rail = (x0, z0, x1, z1) => {
      const G = W.chunk(x0, z0).g,
        y0 = T.height(x0, z0),
        y1 = T.height(x1, z1);
      G.tex('planks', '#8f8468');
      for (const h of [0.45, 0.82]) G.rod([x0, y0 + h, z0], [x1, y1 + h, z1], 0.035, 4);
      W.solids.push([
        (x0 + x1) / 2,
        (y0 + y1) / 2 + 0.45,
        (z0 + z1) / 2,
        0.05,
        0.5,
        Math.hypot(x1 - x0, z1 - z0) / 2,
        Math.atan2(x1 - x0, z1 - z0),
        null,
      ]);
    };
    const c = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    for (let e = 0; e < 4; e++) {
      const a = c[e],
        b = c[(e + 1) % 4],
        ax = fx + a[0] * (w + 5),
        az = fz + a[1] * (d + 5),
        bx = fx + b[0] * (w + 5),
        bz = fz + b[1] * (d + 5),
        n = Math.round(Math.hypot(bx - ax, bz - az) / 3.4);
      for (let i = 0; i < n; i++) {
        const t = i / n,
          u = (i + 1) / n,
          x = ax + (bx - ax) * t,
          z = az + (bz - az) * t,
          x1 = ax + (bx - ax) * u,
          z1 = az + (bz - az) * u,
          free = (px, pz) => {
            const o = T.nearRoad(px, pz, 2.2);
            return !o && riverDist(px, pz) > 16 && T.height(px, pz) > WATER_Y + 0.6;
          };
        if (!free(x, z)) continue;
        post(x, z, 0);
        if (free(x1, z1) && i % n !== n >> 1) rail(x, z, x1, z1);
      }
    }
    for (let i = 0; i < 9; i++) {
      const x = fx + (R() * 2 - 1) * w * 0.85,
        z = fz + (R() * 2 - 1) * d * 0.85;
      if (T.nearRoad(x, z, 4)) continue;
      const S = W.site(x, z, R() * 3, null),
        g = S.g;
      g.tex('hay');
      g.push();
      g.move(0, 0.72, 0);
      g.rot(0, 0, Math.PI / 2);
      g.cyl(0, -0.65, 0, 0.78, 0.78, 1.3, 12, 3);
      g.pop();
      S.solid(0, 0, 0, 1.3, 1.5, 1.4);
      S.done();
    }
  }
  {
    const y = T.pads[0].h,
      put = (x, z, yaw, fn) => {
        const S = W.site(x, z, yaw, y);
        fn(S, S.g);
        S.done();
      };
    for (const [x, z] of [
      [436, 330],
      [424, 350],
      [436, 372],
      [424, 392],
      [436, 424],
      [424, 452],
      [436, 480],
      [360, 311.4],
      [505, 311.6],
      [348, 439.8],
      [512, 448.6],
    ])
      put(x, z, 0, (S, g) => {
        g.tex('corrugated', '#5f6a5c');
        g.cyl(0, 0.13, 0, 0.24, 0.27, 0.85, 10, 1);
        g.tex('plastic', '#2a2826');
        g.cyl(0, 0.98, 0, 0.29, 0.2, 0.09, 10, 1);
        S.solid(0, 0.13, 0, 0.5, 0.9, 0.5);
      });
    put(424.4, 332, Math.PI / 2, (S, g) => {
      g.tex('planks', '#a83a28');
      g.box(0, 0.13, 0, 0.95, 2.3, 0.95);
      g.tex('shopwin', null, { gloss: 0.3 });
      for (const r of [0, 1, 2, 3]) {
        g.push();
        g.rot(0, (r * Math.PI) / 2, 0);
        g.quad([-0.36, 0.6, 0.485], [0.36, 0.6, 0.485], [0.36, 2.05, 0.485], [-0.36, 2.05, 0.485], [0, 0.5, 0.4, 0]);
        g.pop();
      }
      S.sign('TELEPHONE', 0, 2.24, 0.49, 0.8, 0.16, {
        w: 128,
        h: 26,
        bg: '#efe6cc',
        fg: '#7c2a1e',
        border: null,
        shadow: null,
      });
      S.solid(0, 0.13, 0, 0.95, 2.3, 0.95);
    });
    put(436.6, 398, -Math.PI / 2, (S, g) => {
      g.tex('metal', '#5f7a72');
      for (const x of [-1.8, 1.8]) for (const z of [-0.6, 0.6]) g.box(x, 0.13, z, 0.07, 2.3, 0.07);
      g.tex('corrugated', '#5f7a72');
      g.box(0, 2.42, 0.1, 4.2, 0.08, 1.9);
      g.tex('planks', '#b8a47a');
      g.box(0, 0.55, -0.4, 3.2, 0.06, 0.4);
      g.tex('glassy', '#a8b8b0', { gloss: 0.5 });
      g.quad([-1.8, 0.5, -0.62], [1.8, 0.5, -0.62], [1.8, 2.3, -0.62], [-1.8, 2.3, -0.62], null, null, true);
      S.sign('BUS 12\nsee lake', 1.5, 1.7, 0.66, 0.7, 0.5, { w: 128, h: 90, bg: '#e8c13a', fg: '#26221e' });
      S.solid(0, 0.13, -0.6, 3.7, 2.2, 0.1);
      S.solid(0, 0.13, -0.4, 3.2, 0.5, 0.4);
    });
    for (const x of [324, 544])
      for (const z of [340, 358, 379, 400, 421])
        put(x + (x < 400 ? 6.6 : -6.6), z, Math.PI / 2, (S, g) => {
          if (z % 2) {
            g.tex('hedge');
            g.box(0, 0, 0, 7, 1.0, 0.7, { ao: 0.6 });
            S.solid(0, 0, 0, 7, 1, 0.7);
          } else {
            for (let i = -2; i <= 1; i++) {
              g.push();
              g.move(i * 2 + 1, 0, 0);
              addModel(g, 'fence');
              g.pop();
            }
            S.solid(0, 0, 0, 8, 0.9, 0.1);
          }
        });
    for (const [x, z, s] of [
      [424, 262, 1],
      [437, 280, 1],
      [352, 330, 1],
      [508, 332, 1],
      [352, 458, 1],
      [508, 430, 1],
      [330, 480, 0],
      [540, 470, 0],
      [556, 350, 2],
      [310, 400, 2],
      [312, 345, 1],
      [554, 420, 1],
      [400, 500, 1],
      [462, 505, 1],
      [350, 268, 1],
      [500, 270, 1],
      [520, 285, 1],
      [340, 282, 0],
      [405, 322, 1],
      [456, 322, 1],
      [496, 356, 1],
      [368, 362, 1],
      [364, 430, 1],
      [506, 412, 0],
    ])
      W.trees.push([x, z, s]);
  }
  // --- taxi stops: people wait here
  for (const [x, z] of [
    [-512, -334],
    [444, 330],
    [-300, -350],
    [420, 458],
    [866, 120],
    [40, -640],
    [-440, 70],
    [655, -645],
    [-166, 604],
    [-842, 742],
    [120, 150],
    [500, 330],
    [545, 372],
  ])
    W.stops.push([x, z]);
  for (const [i, x, z] of [
    [0, -513, -331],
    [1, 442, 333.5],
    [2, -300, -348],
  ])
    roadsign(W, 'TAXI', x, z + 0, i === 0 ? Math.PI * 0.5 : 0, {
      sw: 0.6,
      sh: 0.4,
      w: 96,
      h: 60,
      bg: '#e8c13a',
      fg: '#26221e',
      y: 2.1,
    });
  W.address = ADDRESSES.map(([n, x, z]) => ({ n, x, z }));
}

/** Tree list: [x, z, species(0 spruce,1 birch,2 pine,3 bush), scale, rotation]. Same on every peer. */
export function plantTrees(W) {
  const T = W.T,
    R = rng(909),
    out = [],
    blocked = (x, z, r) => {
      for (const [bx, bz, br] of W.blockers) if ((x - bx) ** 2 + (z - bz) ** 2 < (br + r) ** 2) return true;
      for (const p of T.pads)
        if (
          p.id !== 'pier' &&
          p.id !== 'mill' &&
          p.id !== 'chapel' &&
          p.id !== 'farm' &&
          Math.abs(x - p.x) < p.hw &&
          Math.abs(z - p.z) < p.hd
        )
          return true;
      return false;
    };
  const fields = (W.fields = FIELDS);
  W.forest = (x, z) => {
    let f = fbm(x / 210 + 5, z / 210 - 3, 3) * 0.75 + 0.02;
    f += clamp((-430 - z) / 260, -0.4, 0.45) * (x > -420 && x < 480 ? 1 : 0.4);
    const e = Math.max(Math.abs(x), Math.abs(z));
    f += clamp((e - 780) / 160, 0, 0.7);
    const l = lakeDist(x, z);
    if (l < 1.8) f -= (1.8 - l) * 0.35;
    const d = Math.hypot(x - 668, z + 650);
    if (d < 300) f += 0.1 - (d < 120 ? 0.45 : 0);
    if (d < 175 && x < 690 && z > -735) return -0.8; // bald on the valley side, or there is nothing to look at
    for (const [fx, fz, w, h] of fields) if (Math.abs(x - fx) < w + 8 && Math.abs(z - fz) < h + 8) return -1;
    return f;
  };
  const S = 9.4;
  for (let gz = -HALF + 14; gz < HALF - 14; gz += S)
    for (let gx = -HALF + 14; gx < HALF - 14; gx += S) {
      const x = gx + R() * S,
        z = gz + R() * S,
        a = R(),
        b = R(),
        c = R(),
        f = W.forest(x, z),
        p = f < 0 ? (f < -0.9 ? 0 : 0.012 + Math.max(0, f + 0.25) * 0.1) : 0.1 + Math.min(0.62, f * 1.5);
      if (a > p) continue;
      const h = T.height(x, z);
      if (h < WATER_Y + 0.8) continue;
      if (Math.hypot(T.height(x + 2, z) - h, T.height(x, z + 2) - h) > 2.1) continue; // nothing grows on a cliff
      const i = Math.round((x + HALF) / 4),
        j = Math.round((z + HALF) / 4);
      if (T.rd[j * 513 + i] < 4.2) continue;
      if (blocked(x, z, 2)) continue;
      if (riverDist(x, z) < 15) continue;
      let sp = noise2(x / 60, z / 60 + 40) * 0.8 + b * 0.35;
      sp = f > 0.2 ? (sp < 0.66 ? 0 : sp < 0.86 ? 2 : 1) : sp < 0.4 ? 0 : sp < 0.82 ? 1 : 2;
      if (c < 0.12) sp = 3;
      out.push([x, z, sp, 0.75 + b * 0.6 + (f > 0.3 ? 0.15 : 0), c * 6.283]);
    }
  for (const [x, z, sp] of W.trees) out.push([x, z, sp, 0.85, x % 6]);
  // birches the timber yard has marked for felling: taken out of the scenery, they are live objects
  W.chop = [];
  const cx = 22,
    cz = -636;
  for (let k = 0; k < 400 && W.chop.length < 14; k++) {
    const a = k * 2.399,
      r = 20 + k * 0.32,
      x = cx + Math.cos(a) * r,
      z = cz + Math.sin(a) * r;
    if (
      blocked(x, z, 1.5) ||
      T.rd[Math.round((z + HALF) / 4) * 513 + Math.round((x + HALF) / 4)] < 5 ||
      W.chop.some((t) => Math.hypot(t.x - x, t.z - z) < 9)
    )
      continue;
    W.chop.push({ x, z, y: T.height(x, z) });
  }
  const clear = out.filter((t) => !W.chop.some((c) => Math.hypot(c.x - t[0], c.z - t[1]) < 4.5));
  // places where people have dumped things: lay-bys, forest edges, the shore
  W.dumps = [];
  for (const r of T.roads) {
    if (['loop', 'timber', 'quarry', 'farm', 'loggers', 'shore', 'crooked', 'pier'].indexOf(r.id) < 0) continue;
    const n = Math.max(2, Math.round(r.total / 330));
    for (let i = 0; i < n; i++) {
      const k = Math.min(r.n - 3, Math.floor(((i + 0.3 + R() * 0.4) / n) * r.n)),
        s = R() > 0.5 ? 1 : -1,
        d = r.hw + 3 + R() * 4,
        x = r.x[k] - r.tz[k] * s * d,
        z = r.z[k] + r.tx[k] * s * d;
      if (
        T.height(x, z) < WATER_Y + 0.6 ||
        riverDist(x, z) < 18 ||
        (Math.abs(x - 432) < 150 && Math.abs(z - 380) < 140) ||
        (Math.abs(x + 520) < 70 && Math.abs(z + 416) < 100)
      )
        continue;
      W.dumps.push({ x, z });
    }
  }
  return clear;
}
