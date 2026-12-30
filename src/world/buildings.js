// Town, village and everything with walls. Building fronts face +z in their local frame.
import { EMIT } from '../gfx/geo.js';
import { addModel } from '../gfx/models.js';
import { rng } from '../core/math.js';
import { SURF, PLACES, PLOTS, PLOT } from './layout.js';
import { CARS } from '../data/cars.js';
import { FURN, ITEMS, SHOPS, priceOf, stockOf } from '../data/items.js';

const WALLC = ['#d9c9a0', '#c8a888', '#b9b7a0', '#d6c8b8', '#a9b0a0', '#c99a7a', '#cdbb8a', '#b4a7a0'];
const ROOFC = ['#8f4a38', '#6e4a3c', '#55504c', '#7a5a48', '#94604a'];
const PAINTC = ['#c9b37a', '#8c4a3a', '#7f9183', '#d8d0ba', '#5f7684', '#a8804a', '#9d9a6a', '#b56f4c'];

export function lamppost(W, x, z, yaw) {
  // yaw: arm direction
  const S = W.site(x, z, yaw),
    g = S.g;
  g.tex('metal', '#5a5e58');
  g.cyl(0, 0, 0, 0.09, 0.055, 5.2, 7, 0);
  g.cyl(0, 0, 0, 0.15, 0.13, 0.5, 7, 1);
  g.rod([0, 5.15, 0], [0, 5.45, 1.1], 0.04, 5);
  g.box(0, 5.38, 1.25, 0.24, 0.1, 0.5);
  g.tex('white', '#ffe2a8', { emit: EMIT.STREET });
  g.box(0, 5.34, 1.25, 0.18, 0.04, 0.4);
  S.solid(0, 0, 0, 0.24, 5, 0.24);
  S.street(0, 5.2, 1.3, 17, 1.15);
  W.glows.push([...Object.values(S.world(0, 5.3, 1.25)), 1.5]);
  S.done();
}
export function roadsign(W, text, x, z, yaw, st = {}) {
  const S = W.site(x, z, yaw),
    g = S.g,
    w = st.sw ?? 1.6,
    h = st.sh ?? 0.42,
    y = st.y ?? 1.9;
  g.tex('metal', '#8a8a80');
  for (const s of w > 1 ? [-1, 1] : [0]) g.cyl(s * w * 0.36, 0, -0.05, 0.04, 0.04, y + h / 2, 6, 1);
  g.tex('metal', '#8f8c80');
  g.box(0, y - h / 2, -0.012, w, h, 0.02);
  S.sign(text, 0, y, 0.006, w, h, st);
  S.solid(0, 0, 0, w * 0.8, y, 0.12);
  S.done();
}
const bay = (S, x0, z0, n, w, l) => {
  S.g.tex('white', '#d6d0bc');
  for (let i = 0; i <= n; i++) S.g.box(x0 + i * w, 0.03, z0, 0.1, 0.012, l, { skip: 'yxXzZ' });
};
export const slab = (S, x, z, w, d, h, tex, col, surf) => {
  S.g.tex(tex, col);
  const n = Math.ceil(w / 6),
    m = Math.ceil(d / 6),
    tm = S.g.s.tm;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < m; j++) {
      const a = x - w / 2 + (w * i) / n,
        b = x - w / 2 + (w * (i + 1)) / n,
        c = z - d / 2 + (d * j) / m,
        e = z - d / 2 + (d * (j + 1)) / m;
      S.g.quad([a, h, e], [b, h, e], [b, h, c], [a, h, c], [a / tm, e / tm, b / tm, c / tm]);
    }
  S.g.box(x, h - 0.4, z, w, 0.4, d, { skip: 'Yy' });
  S.solid(x, h - 0.4, z, w, 0.4, d, 0, { surf });
};

export function shell(S, w, d, h, ops, o) {
  // four walls, floor, ceiling
  const base = { out: o.out, inn: o.inn ?? ['plaster', '#e0d6c0'], isky: o.isky ?? 0.4, trim: o.trim };
  S.wall(-w / 2, d / 2, w / 2, d / 2, 0, h, ops.f ?? [], base);
  S.wall(w / 2, d / 2, w / 2, -d / 2, 0, h, ops.r ?? [], base);
  S.wall(w / 2, -d / 2, -w / 2, -d / 2, 0, h, ops.b ?? [], base);
  S.wall(-w / 2, -d / 2, -w / 2, d / 2, 0, h, ops.l ?? [], base);
  S.floor(w - 0.1, d - 0.1, o.floor?.[0] ?? 'concrete', o.floor?.[1] ?? '#c8c0b0');
  S.solid(0, -0.3, 0, w - 0.02, 0.42, d - 0.02, 0, { surf: SURF.FLOOR });
  S.ceil(w - 0.1, d - 0.1, 'ceiling', '#e6dfd0', h - 0.02);
}
export function counter(S, x, z, w, ry = 0) {
  S.i.push();
  S.i.move(x, 0.12, z);
  S.i.rot(0, ry, 0);
  S.i.tex('planks', '#8a6a4a', { sky: 0.45 });
  S.i.box(0, 0, 0, w, 0.95, 0.6);
  S.i.tex('wood', '#b98a56', { sky: 0.5 });
  S.i.box(0, 0.95, 0, w + 0.1, 0.05, 0.72);
  S.i.tex('plastic', '#4a4844', { sky: 0.5 });
  S.i.box(w * 0.28, 1.0, 0, 0.36, 0.2, 0.34);
  S.i.tex('white', '#a8c0a0', { emit: EMIT.ON, sky: 0.5 });
  S.i.box(w * 0.28, 1.2, 0.02, 0.22, 0.08, 0.02);
  S.i.pop();
  S.solid(x, 0.12, z, Math.abs(Math.cos(ry)) * w + 0.05, 1, Math.abs(Math.cos(ry)) > 0.5 ? 0.62 : w, 0);
}
function goods(S, k, x, y, z, ry, shop) {
  // one item on display, with a tag
  const def = ITEMS[k] ?? FURN[k],
    s = def.size,
    I = S.i;
  I.push();
  I.move(x, y, z);
  I.rot(0, ry, 0);
  I.s.skyLock = 0.55;
  I.sky0 = 0.55;
  addModel(I, k);
  I.sky0 = 1;
  I.pop();
  const f = Math.min(0.36, Math.max(0.2, s[0] * 0.5));
  S.isg.push();
  S.isg.move(x, y, z);
  S.isg.rot(0, ry, 0);
  S.sign(
    `${priceOf(k)} mk`,
    Math.min(0.5, s[0] * 0.32),
    Math.max(0.09, Math.min(s[1] * 0.35, 0.7)),
    s[2] / 2 + 0.03,
    f,
    f * 0.42,
    { w: 96, h: 40, bg: '#f0e6c4', fg: '#8c2a1e', border: null, shadow: null },
    0,
    S.isg,
  );
  S.isg.pop();
  S.spot('buy', x, y + Math.min(s[1] / 2, 1), z, Math.max(0.24, Math.min(0.75, Math.max(s[0], s[1], s[2]) * 0.42)), {
    item: k,
    shop,
  });
  if (y < 0.3 && s[1] > 0.3)
    S.solid(
      x,
      y,
      z,
      Math.abs(Math.cos(ry)) * s[0] + Math.abs(Math.sin(ry)) * s[2],
      s[1],
      Math.abs(Math.cos(ry)) * s[2] + Math.abs(Math.sin(ry)) * s[0],
    );
}
const shelf = (S, x, z, w, ys, d = 0.45, ry = 0) => {
  S.i.push();
  S.i.move(x, 0.12, z);
  S.i.rot(0, ry, 0);
  S.i.tex('planks', '#9a7f58', { sky: 0.45 });
  const h = Math.max(...ys) + 0.5;
  for (const s of [-1, 1]) S.i.box((s * w) / 2, 0, 0, 0.05, h, d);
  for (const y of ys) S.i.box(0, y, 0, w, 0.035, d);
  S.i.box(0, 0, -d / 2, w, h, 0.02);
  S.i.pop();
  S.solid(x, 0.12, z, Math.abs(Math.cos(ry)) * w + 0.04, h, Math.abs(Math.cos(ry)) > 0.5 ? d : w);
};

function store(W, id, w, d, h, o) {
  const p = PLACES[id],
    S = W.site(p.x, p.z, p.yaw, W.T.pads[0].h, id),
    sw = (w - 3.2) / 2;
  W.blockers.push([p.x, p.z, Math.max(w, d) / 2 + 3]);
  const fr = [
    { a: 0.8, b: sw - 0.4, y0: 0.75, y1: 2.6, k: 'shop' },
    { a: w / 2 - 0.95, b: w / 2 + 0.95, y0: 0.12, y1: 2.5, k: 'door' },
    { a: w - sw + 0.4, b: w - 0.8, y0: 0.75, y1: 2.6, k: 'shop' },
  ];
  shell(S, w, d, h, { f: fr, ...(o.ops ?? {}) }, o);
  S.flatRoof(w, d, h, 'tar', '#6f6a62', 0.5, o.out);
  S.g.tex('corrugated', o.awn ?? '#9c4634');
  S.g.push();
  S.g.move(0, 2.95, d / 2 + 0.55);
  S.g.rot(0.35, 0, 0);
  S.g.box(0, 0, 0, w - 1, 0.04, 1.2);
  S.g.pop();
  S.sign(p.name, 0, h + 0.05, d / 2 + 0.16, Math.min(w - 1.5, 11), 1.0, {
    w: 512,
    h: 48,
    bg: o.sbg,
    fg: o.sfg,
    lit: true,
  });
  S.g.tex('metal', '#4a4844');
  S.g.box(0, h - 0.5, d / 2 + 0.1, Math.min(w - 1.3, 11.2), 1.1, 0.08);
  for (const x of [-w * 0.25, w * 0.25]) {
    S.lamp(x, h - 0.4, 0, 9, 0.85);
    S.i.tex('white', '#fff4d8', { emit: EMIT.ON });
    S.i.box(x, h - 0.09, 0, 1.6, 0.06, 0.22);
    S.street(x, 2.7, d / 2 + 1.6, 8, 0.6);
  }
  S.g.tex('concrete', '#a8a296');
  S.g.box(0, 0, d / 2 + 0.5, 2.6, 0.12, 0.9);
  S.solid(0, 0, d / 2 + 0.5, 2.6, 0.12, 0.9);
  // forecourt with marked bays
  slab(S, 0, d / 2 + 6.4, w + 6, 10.6, 0.05, 'concrete', '#8f8b84', SURF.ASPHALT);
  const n = Math.floor((w + 2) / 3);
  bay(S, (-n * 3) / 2, d / 2 + 7.6, n, 3, 5);
  W.lots.push({ x: p.x, z: p.z, yaw: p.yaw });
  const ad = {
    depot: ['WE CARRY IT.\nEVENTUALLY.', '#d8c890', '#7a3a24'],
    hardware: ['NAILS\nBY THE KILO', '#c9562a', '#f6e6be'],
    furniture: ['SIT DOWN.\nYOU LOOK TIRED.', '#5a4a6a', '#f0dca8'],
    garden: ['DIRT\nSOLD HERE', '#3f6a44', '#f0e6c0'],
  }[id];
  if (ad)
    for (const s of [-1, 1])
      S.sign(
        ad[0],
        s * (w / 2 + 0.1),
        2.2,
        -0.5,
        7,
        2.6,
        { w: 320, h: 118, bg: ad[1], fg: ad[2], border: null },
        (s * Math.PI) / 2,
      );
  const b = S.world(-w / 2 - 1.6, 0.06, d / 2 + 2.6);
  W.bays[id] = { x: b.x, y: b.y, z: b.z };
  S.g.tex('white', '#d9b03c');
  for (const [bx, bz, bw, bd] of [
    [-1.6, 1.3, 2.7, 0.08],
    [-1.6, 3.9, 2.7, 0.08],
    [-2.9, 2.6, 0.08, 2.7],
    [-0.3, 2.6, 0.08, 2.7],
  ])
    S.g.box(-w / 2 + bx, 0.05, d / 2 + bz, bw, 0.012, bd, { skip: 'yxXzZ' });
  S.sign('PICK-UP', -w / 2 - 1.6, 1.35, d / 2 + 1.0, 1.3, 0.36, { w: 192, h: 48, bg: '#d9b03c', fg: '#2c241c' });
  S.g.tex('metal', '#77756c');
  S.g.cyl(-w / 2 - 1.6, 0, d / 2 + 0.95, 0.035, 0.035, 1.4, 6, 1);
  return S;
}

export function buildTown(W) {
  const T = W.T,
    y0 = T.pads[0].h,
    R = rng(31);
  // --- depot / job office
  {
    const w = 21,
      d = 13,
      S = store(W, 'depot', w, d, 4.2, {
        out: ['brick', '#b98a68'],
        sbg: '#3f4f3c',
        sfg: '#ecdcae',
        awn: '#4d5f48',
        floor: ['floorboards', null],
      });
    counter(S, 5, -2.5, 5);
    S.npc('clerk', 5, -3.5, 0, 0.12);
    S.spot('counter', 5, 1.1, -2.5, 0.9, { shop: 'depot' });
    S.i.tex('wood', '#7a5a38', { sky: 0.5 });
    S.i.box(-4.5, 1.0, -d / 2 + 0.14, 4.4, 2.2, 0.08);
    S.sign('JOBS', -4.5, 3.4, -d / 2 + 0.16, 2.2, 0.5, { w: 256, h: 56, bg: '#8c3a2a', fg: '#f0e2b8' }, 0, S.isg);
    const Rn = rng(9);
    S.i.tex('white', '#efe6cc', { sky: 0.6 });
    for (let i = 0; i < 12; i++) {
      S.i.push();
      S.i.move(-6.2 + (i % 6) * 0.7, 1.35 + Math.floor(i / 6) * 0.95, -d / 2 + 0.19);
      S.i.rot(0, 0, (Rn() - 0.5) * 0.16);
      S.i.box(0, 0, 0, 0.5, 0.66, 0.01);
      S.i.pop();
    }
    S.i.tex('white', '#7a6a58', { sky: 0.6 });
    for (let i = 0; i < 12; i++)
      for (let k = 0; k < 4; k++)
        S.i.box(
          -6.2 + (i % 6) * 0.7,
          1.5 + Math.floor(i / 6) * 0.95 + k * 0.1,
          -d / 2 + 0.2,
          0.34 - (k % 3) * 0.06,
          0.02,
          0.004,
        );
    S.spot('jobs', -4.5, 2.0, -d / 2 + 0.2, 1.7);
    goods(S, 'taxisign', 6.8, 1.12, -2.5, 0, 'depot');
    shelf(S, -8.6, 1.5, 3, [0.1, 0.8, 1.5], 0.6, Math.PI / 2);
    S.i.tex('cardboard', null, { sky: 0.5 });
    for (let i = 0; i < 9; i++)
      S.i.box(-8.6, 0.27 + (i % 3) * 0.7, 0.4 + Math.floor(i / 3) * 1.0, 0.4, 0.3 + (i % 2) * 0.1, 0.5, { fit: true });
    S.sign(
      'WELCOME TO POTHOLM\nmind the road',
      8.2,
      2.6,
      -d / 2 + 0.12,
      3.0,
      0.9,
      { w: 256, h: 80, bg: '#d8cca4', fg: '#3b4a5a' },
      0,
      S.isg,
    );
    S.i.tex('tartan', '#8a5a3a', { sky: 0.5 });
    for (const x of [-1.6, -0.6]) {
      S.i.box(x, 0.12, 4.9, 0.8, 0.45, 0.6);
      S.solid(x, 0.12, 4.9, 0.8, 0.45, 0.6);
    }
    S.done();
  }
  // --- hardware
  {
    const w = 20,
      d = 13,
      S = store(W, 'hardware', w, d, 4, {
        out: ['planks', '#7f9183'],
        sbg: '#c9562a',
        sfg: '#fbeecb',
        awn: '#c9562a',
        floor: ['floorboards', null],
      });
    counter(S, 6, -3, 4.4);
    S.npc('hardware', 6, -4.1, 0, 0.12);
    S.spot('counter', 6, 1.1, -3, 0.9, { shop: 'hardware' });
    const it = stockOf('hardware');
    shelf(S, -3, -5.9, 9.5, [0.25, 0.95, 1.65], 0.6);
    it.forEach((k, i) => {
      const col = i % 5,
        row = Math.floor(i / 5),
        long = ITEMS[k].size[2] > 0.6;
      goods(
        S,
        k,
        -6.8 + col * 1.9,
        0.29 + 0.12 + (row ? 0.7 : 0) * 1 + (row ? 0 : 0.7),
        -5.85,
        long ? Math.PI / 2 : 0,
        'hardware',
      );
    });
    S.i.tex('goods', null, { sky: 0.5 });
    for (const x of [-7, -3.5]) {
      S.i.box(x, 0.12, 1.4, 0.7, 1.7, 3.4);
      S.solid(x, 0.12, 1.4, 0.7, 1.7, 3.4);
    }
    S.i.box(9.4, 0.12, 2, 0.5, 2.2, 5);
    S.solid(9.4, 0.12, 2, 0.5, 2.2, 5);
    S.done();
  }
  // --- furniture showroom
  {
    const w = 27,
      d = 15,
      S = store(W, 'furniture', w, d, 4.2, {
        out: ['plaster', '#c8a07a'],
        sbg: '#4a3a5a',
        sfg: '#f0dca8',
        awn: '#6a5478',
        floor: ['floorboards', null],
      });
    counter(S, 10.6, 4.6, 3.6);
    S.npc('furniture', 10.6, 3.4, 0, 0.12);
    S.spot('counter', 10.6, 1.1, 4.6, 0.9, { shop: 'furniture' });
    const it = stockOf('furniture'),
      wall = it.filter((k) => FURN[k].wall),
      small = it.filter((k) => FURN[k].small),
      flat = it.filter((k) => FURN[k].flat),
      big = it.filter((k) => !FURN[k].wall && !FURN[k].small && !FURN[k].flat);
    wall.forEach((k, i) => goods(S, k, -13.38 + 0.02, 1.4, -5.4 + i * 1.7, Math.PI / 2, 'furniture'));
    shelf(S, 0, -7.0, 11, [0.35, 1.05], 0.6);
    small.forEach((k, i) => goods(S, k, -4.4 + i * 1.75, i < 6 ? 1.2 : 0.5, -7.0, 0, 'furniture'));
    flat.forEach((k, i) => goods(S, k, -10.8 + i * 2, 0.125, 5.6, Math.PI / 2, 'furniture'));
    big.forEach((k, i) => {
      const col = i % 8,
        row = Math.floor(i / 8);
      goods(S, k, -11 + col * 2.9, 0.12, -4.4 + row * 3.1, 0, 'furniture');
    });
    S.done();
  }
  // --- garden centre
  {
    const w = 25,
      d = 15,
      S = store(W, 'garden', w, d, 4.2, {
        out: ['planks', '#a8b48c'],
        sbg: '#2f5a38',
        sfg: '#f2e8c0',
        awn: '#3f7a4a',
        floor: ['concrete', '#b8b0a0'],
      });
    counter(S, 9.4, 4.6, 3.6);
    S.npc('garden', 9.4, 3.4, 0, 0.12);
    S.spot('counter', 9.4, 1.1, 4.6, 0.9, { shop: 'garden' });
    const it = stockOf('garden').filter((k) => FURN[k]),
      tools = stockOf('garden').filter((k) => ITEMS[k]);
    const s2 = it.filter((k) => FURN[k].small),
      big = it.filter((k) => !FURN[k].small);
    tools.forEach((k, i) => goods(S, k, -10.5 + i * 1.7, 0.12, 5.4, Math.PI, 'garden'));
    shelf(S, 10.6, -3.6, 3.4, [0.35, 1.05], 0.6, -Math.PI / 2);
    s2.forEach((k, i) => goods(S, k, 10.6, i < 2 ? 1.2 : 0.5, -4.4 + (i % 2) * 1.5, -Math.PI / 2, 'garden'));
    big.forEach((k, i) => {
      const col = i % 7,
        row = Math.floor(i / 7);
      goods(S, k, -10.8 + col * 2.95, 0.12, -5.6 + row * 3.4, 0, 'garden');
    });
    S.done();
  }
  // --- fuel station, pumps and repair garage
  {
    const p = PLACES.fuel,
      w = 11,
      d = 9,
      S = store0(W, 'fuel', p.x + 11, p.z, w, d);
    counter(S, 3, -1.4, 3);
    S.npc('fuel', 3, -2.5, 0, 0.12);
    S.spot('counter', 3, 1.1, -1.4, 0.8, { shop: 'fuel' });
    shelf(S, -2, -4.0, 5.6, [0.25, 0.95], 0.6);
    stockOf('fuel').forEach((k, i) => goods(S, k, -4.2 + (i % 3) * 2.2, i < 3 ? 1.1 : 0.4, -3.95, 0, 'fuel'));
    S.i.tex('goods', null, { sky: 0.5 });
    S.i.box(-4.9, 0.12, 1, 0.5, 1.9, 4);
    S.solid(-4.9, 0.12, 1, 0.5, 1.9, 4);
    S.i.tex('paint', '#d8dcd8', { gloss: 0.3, sky: 0.6 });
    S.i.box(0.2, 0.12, 3.4, 1.5, 0.95, 0.7);
    S.solid(0.2, 0.12, 3.4, 1.5, 0.95, 0.7);
    S.sign(
      'WE BUY FISH',
      0.2,
      0.7,
      3.4 - 0.36,
      1.2,
      0.32,
      { w: 192, h: 48, bg: '#3f7a94', fg: '#f4ecd0' },
      Math.PI,
      S.isg,
    );
    S.spot('sellfish', 0.2, 0.9, 3.4, 0.7);
    S.done();
    // garage hall
    const G = W.site(p.x - 9, p.z, 0, y0, 'garage'),
      gw = 12,
      gd = 9;
    shell(
      G,
      gw,
      gd,
      4,
      {
        f: [
          { a: 1.2, b: 5.2, y0: 0.05, y1: 3.2, k: 'door' },
          { a: 6.8, b: 10.8, y0: 0.05, y1: 3.2, k: 'door' },
        ],
      },
      { out: ['corrugated', '#8fa39a'], inn: ['brick', '#a89a88'], floor: ['concrete', '#a09a90'] },
    );
    G.flatRoof(gw, gd, 4, 'corrugated', '#7c7468', 0.3, ['corrugated', '#8fa39a']);
    G.sign('REPAIRS  PAINT  WASH', 0, 3.65, gd / 2 + 0.12, 7, 0.55, {
      w: 384,
      h: 44,
      bg: '#e0c26a',
      fg: '#3b2a20',
      lit: true,
    });
    for (const x of [-3, 3]) {
      G.lamp(x, 3.5, 0, 9, 0.9);
      G.i.tex('white', '#fff4d8', { emit: EMIT.ON });
      G.i.box(x, 3.9, 0, 1.4, 0.05, 0.2);
    }
    G.i.tex('wood', '#8a6a44', { sky: 0.5 });
    G.i.box(0, 0.12, -3.9, 9, 0.85, 0.8);
    G.solid(0, 0.12, -3.9, 9, 0.85, 0.8);
    G.i.tex('goods', null, { sky: 0.5 });
    G.i.box(-3, 1.5, -4.25, 4, 1.2, 0.2);
    G.i.tex('metal', '#a32c20', { sky: 0.5 });
    G.i.box(3.5, 0.97, -3.9, 0.7, 0.5, 0.45);
    G.npc('mechanic', -0.2, -2.9, 0, 0.12);
    for (const x of [-3, 3]) {
      G.i.tex('hazard', null, { sky: 0.6 });
      for (const s of [-1, 1]) G.i.box(x + s * 1.7, 0.12, 0.2, 0.12, 0.05, 6.4);
    }
    G.spot('garage', -0.2, 1.4, -2.9, 0.8, { bays: [G.world(-3, 0.12, 0.3), G.world(3, 0.12, 0.3)] });
    G.done();
    W.blockers.push([p.x - 9, p.z, 9], [p.x + 11, p.z, 8]);
    // forecourt and canopy
    const F = W.site(p.x + 2, p.z + 14.5, 0, y0);
    slab(F, 0, 0.4, 42, 19, 0.05, 'concrete', '#8f8b84', SURF.ASPHALT);
    F.g.tex('corrugated', '#c8492e');
    F.g.box(0, 4.2, 0, 13, 0.55, 7);
    F.g.tex('ceiling', '#e8e0cc', { sky: 0.7 });
    F.g.quad([-6.4, 4.19, -3.4], [6.4, 4.19, -3.4], [6.4, 4.19, 3.4], [-6.4, 4.19, 3.4]);
    F.solid(0, 4.2, 0, 13, 0.55, 7);
    F.sign('HALFWAY FUEL', 0, 4.48, 3.52, 6, 0.5, {
      w: 384,
      h: 44,
      bg: '#c8492e',
      fg: '#f8ecc8',
      border: null,
      lit: true,
    });
    F.sign(
      'HALFWAY FUEL',
      0,
      4.48,
      -3.52,
      6,
      0.5,
      { w: 384, h: 44, bg: '#c8492e', fg: '#f8ecc8', border: null, lit: true },
      Math.PI,
    );
    for (const x of [-3.4, 3.4]) {
      F.g.tex('metal', '#d8d0bc');
      F.g.box(x, 0, 0, 0.3, 4.2, 0.3);
      F.solid(x, 0, 0, 0.3, 4.2, 0.3);
      F.g.tex('concrete', '#b0aa9c');
      F.g.box(x, 0.05, 0, 1.1, 0.14, 3.4);
      F.solid(x, 0.05, 0, 1.1, 0.14, 3.4);
      for (const z of [-1, 1]) {
        F.g.tex('paint', '#c8492e', { gloss: 0.25 });
        F.g.box(x, 0.19, z, 0.6, 1.5, 0.46);
        F.g.tex('white', '#f0e8d0');
        F.g.box(x, 1.2, z, 0.62, 0.34, 0.34);
        F.g.tex('rubber');
        F.g.rod([x + 0.32, 1.1, z], [x + 0.36, 0.4, z + 0.14], 0.02);
        F.g.rod([x - 0.32, 1.1, z], [x - 0.36, 0.4, z + 0.14], 0.02);
        F.solid(x, 0.19, z, 0.6, 1.5, 0.46);
        F.spot('pump', x, 1.05, z, 0.5, { pump: 1 });
      }
      F.street(x, 4, 0, 13, 1.1);
      F.g.tex('white', '#fff2d0', { emit: EMIT.STREET });
      F.g.box(x, 4.15, 0, 1.6, 0.05, 0.6);
    }
    F.done();
    const b = W.site(p.x + 3.6, p.z + 6, 0, y0);
    W.bays.fuel = b.world(0, 0.08, 0);
    b.done();
    roadsign(W, 'FUEL\nREPAIR', p.x - 17, p.z + 24, 0, {
      sw: 1.8,
      sh: 1.3,
      y: 3.6,
      w: 160,
      h: 112,
      bg: '#c8492e',
      fg: '#f8ecc8',
      lit: true,
    });
  }
  // --- new cars
  {
    const p = PLACES.dealer,
      S = W.site(p.x, p.z + 6, p.yaw, y0, 'dealer'),
      w = 14,
      d = 8;
    shell(
      S,
      w,
      d,
      3.8,
      {
        f: [
          { a: 0.6, b: 5.4, y0: 0.4, y1: 3.1, k: 'shop' },
          { a: 6.1, b: 7.9, y0: 0.12, y1: 2.5, k: 'door' },
          { a: 8.6, b: 13.4, y0: 0.4, y1: 3.1, k: 'shop' },
        ],
      },
      { out: ['plaster', '#d8d4c4'], floor: ['ceramic', '#cfc8b8'] },
    );
    S.flatRoof(w, d, 3.8, 'tar', '#6f6a62', 0.5, ['plaster', '#b8452e']);
    S.sign(p.name, 0, 3.95, d / 2 + 0.17, 9, 0.9, { w: 448, h: 48, bg: '#b8452e', fg: '#f6ecd0', lit: true });
    counter(S, 3.4, -1.4, 3.4);
    S.npc('dealer', 3.4, -2.5, 0, 0.12);
    S.spot('dealer', 3.4, 1.2, -2.0, 1.0, { lot: 'new' });
    for (const x of [-3.5, 3.5]) {
      S.lamp(x, 3.3, 0, 8, 0.9);
      S.street(x, 3, d / 2 + 2, 10, 0.8);
    }
    S.i.tex('tartan', '#5a6a78', { sky: 0.5 });
    S.i.box(-4.6, 0.12, -2.8, 2, 0.45, 0.8);
    S.sign(
      'EVERY CAR\nSOMEBODY’S FIRST',
      -4.4,
      2.2,
      -d / 2 + 0.12,
      2.6,
      0.9,
      { w: 224, h: 80, bg: '#d8cca4', fg: '#8c2a1e' },
      0,
      S.isg,
    );
    slab(S, 0, d / 2 + 11.4, 34, 21.6, 0.05, 'concrete', '#9a958c', SURF.ASPHALT);
    const ids = Object.keys(CARS).filter((k) => k !== 'sputta');
    ids.forEach((id, i) => {
      const q = S.world(-12.6 + i * 6.3, 0.05, d / 2 + 8.4);
      W.slots.new.push({ ...q, yaw: S.yaw + Math.PI - 0.35, model: id });
      S.g.tex('white', '#d6d0bc');
      S.g.box(-14.9 + i * 6.3, 0.05, d / 2 + 8.4, 0.1, 0.012, 6);
    });
    for (const x of [-15, 15]) W.posts.push([...Object.values(S.world(x, 0, d / 2 + 16))]);
    const b = S.world(-12, 0.05, d / 2 + 18);
    W.bays.dealer = b;
    S.g.tex('fabric', '#c84a32');
    for (let i = 0; i < 26; i++) {
      const x = -16 + i * 1.28,
        sag = Math.sin((i / 26) * Math.PI) * -0.7;
      S.g.s.col = [
        [200, 74, 50],
        [226, 200, 120],
        [90, 120, 140],
      ][i % 3];
      const k = S.g.count;
      S.g.vert(x, 5 + sag, d / 2 + 15.8, 0, 0, 1, 0, 0);
      S.g.vert(x + 0.6, 5 + sag, d / 2 + 15.8, 0, 0, 1, 1, 0);
      S.g.vert(x + 0.3, 4.4 + sag, d / 2 + 15.8, 0, 0, 1, 0.5, 1);
      S.g.i.push(k, k + 2, k + 1, k, k + 1, k + 2);
    }
    S.done();
    W.blockers.push([p.x, p.z, 20]);
  }
  // --- used cars
  {
    const p = PLACES.used,
      S = W.site(p.x, p.z + 7, p.yaw, y0, 'used'),
      w = 9,
      d = 5;
    shell(
      S,
      w,
      d,
      3,
      {
        f: [
          { a: 0.7, b: 3, y0: 0.9, y1: 2.2, k: 'win' },
          { a: 3.9, b: 5.1, y0: 0.12, y1: 2.3, k: 'door' },
          { a: 6, b: 8.3, y0: 0.9, y1: 2.2, k: 'win' },
        ],
      },
      { out: ['corrugated', '#c9b25a'], floor: ['lino', null] },
    );
    S.flatRoof(w, d, 3, 'corrugated', '#8a7a5a', 0.15, ['corrugated', '#c9b25a']);
    S.sign(p.name, 0, 3.5, d / 2 + 0.1, 7.6, 0.8, { w: 448, h: 48, bg: '#2f3f5a', fg: '#f4d460', lit: true });
    counter(S, 2.2, -0.9, 2.4);
    S.npc('len', 2.2, -1.8, 0, 0.12);
    S.spot('dealer', 2.2, 1.2, -1.2, 1.0, { lot: 'used' });
    S.lamp(0, 2.6, 0, 7, 1);
    S.street(0, 3, d / 2 + 2, 10, 0.8);
    slab(S, 0, d / 2 + 11.4, 30, 21.6, 0.05, 'gravel', null, SURF.GRAVEL);
    for (let i = 0; i < 4; i++) {
      const q = S.world(-10.5 + i * 7, 0.05, d / 2 + 8);
      W.slots.used.push({ ...q, yaw: S.yaw + Math.PI + 0.3 });
    }
    W.bays.used = S.world(-11, 0.05, d / 2 + 18);
    W.posts.push([...Object.values(S.world(0, 0, d / 2 + 15.5))]);
    S.done();
    W.blockers.push([p.x, p.z, 18]);
  }

  // --- filler houses and rowhouses: closed fronts with lit windows at night
  const house = (x, z, yaw, w, d, fl, i, o = {}) => {
    const S = W.site(x, z, yaw, o.y ?? y0),
      g = S.g,
      wt = o.wall ?? [R.pick(['planks', 'plaster', 'brick', 'planks']), R.pick(WALLC)],
      h = 2.75 * fl + 0.35;
    g.tex('stone', '#8f887a');
    g.box(0, 0, 0, w + 0.1, 0.4, d + 0.1);
    S.wall(-w / 2, d / 2, w / 2, d / 2, 0.35, h, [], { out: wt, solid: false });
    S.wall(w / 2, d / 2, w / 2, -d / 2, 0.35, h, [], { out: wt, solid: false });
    S.wall(w / 2, -d / 2, -w / 2, -d / 2, 0.35, h, [], { out: wt, solid: false });
    S.wall(-w / 2, -d / 2, -w / 2, d / 2, 0.35, h, [], { out: wt, solid: false });
    S.solid(0, 0, 0, w, h + 1.6, d);
    if (o.flat) S.flatRoof(w, d, h + 0.35, 'tar', '#6f6a62', 0.4, wt);
    else S.gable(w, d, h + 0.35, d * 0.36, 0.45, R() > 0.35 ? 'tiles' : 'corrugated', R.pick(ROOFC), wt);
    if (!o.flat) {
      g.tex('brick', '#a86a50');
      g.box(w * 0.22, h + 0.5, -d * 0.12, 0.6, d * 0.36 + 0.7, 0.6);
    }
    const win = (xx, y, zz, ry, lit) => {
      g.push();
      g.move(xx, y, zz);
      g.rot(0, ry, 0);
      g.tex('window', R.pick(['#e8e0cc', '#e0d8c0', '#c8d0c4']), { emit: lit ? EMIT.WINDOW : 0, gloss: 0.12 });
      g.quad([-0.55, 0, 0.03], [0.55, 0, 0.03], [0.55, 1.25, 0.03], [-0.55, 1.25, 0.03], [0, 1, 1, 0]);
      g.tex('planks', '#d8cfb8');
      g.box(0, -0.09, 0.06, 1.3, 0.07, 0.14);
      g.pop();
    };
    const n = Math.max(2, Math.floor(w / 2.6));
    for (let f = 0; f < fl; f++)
      for (let k = 0; k < n; k++) {
        const xx = -w / 2 + (w / n) * (k + 0.5),
          dr = f === 0 && k === i % n;
        if (!dr) win(xx, 1.2 + f * 2.75, d / 2 + 0.08, 0, R() > 0.45);
        win(xx, 1.2 + f * 2.75, -d / 2 - 0.08, Math.PI, R() > 0.6);
        if (dr) {
          g.tex('door', R.pick(['#7a3a2c', '#3f5a4c', '#8a6a3a', '#46566a']));
          g.quad(
            [xx - 0.5, 0.38, d / 2 + 0.11],
            [xx + 0.5, 0.38, d / 2 + 0.11],
            [xx + 0.5, 2.45, d / 2 + 0.11],
            [xx - 0.5, 2.45, d / 2 + 0.11],
            [0, 1, 1, 0],
          );
          g.tex('concrete', '#b0a898');
          g.box(xx, 0, d / 2 + 0.55, 1.5, 0.36, 1.0);
          S.solid(xx, 0, d / 2 + 0.55, 1.5, 0.36, 1.0);
          g.tex('planks', '#d8cfb8');
          g.box(xx, 2.6, d / 2 + 0.45, 1.5, 0.07, 0.9);
          S.street(xx, 2.4, d / 2 + 0.6, 5, 0.6);
        }
      }
    for (let f = 0; f < fl; f++) {
      win(w / 2 + 0.08, 1.2 + f * 2.75, 0, Math.PI / 2, R() > 0.5);
      win(-w / 2 - 0.08, 1.2 + f * 2.75, 0, -Math.PI / 2, R() > 0.5);
    }
    S.done();
    W.blockers.push([x, z, Math.max(w, d) / 2 + 2]);
    return S;
  };
  W.house = house;
  let k = 0;
  for (const z of [330, 350, 368, 390, 410, 430]) {
    house(324, z, Math.PI / 2, 9 + (k % 3), 8, 1 + (k % 2), k++);
  }
  for (const z of [326, 346, 366, 392, 412, 432]) house(544, z, -Math.PI / 2, 9 + (k % 3), 8, 1 + ((k + 1) % 2), k++);
  for (const z of [376, 396, 416]) house(355, z, -Math.PI / 2, 10, 8, 2, k++);
  house(356, 296, 0, 9, 8, 2, k++);
  house(505, 296, 0, 11, 8, 1, k++);
  house(511, 366, Math.PI / 2, 10, 8, 2, k++);
  house(511, 390, Math.PI / 2, 10, 8, 1, k++);
  house(338, 470, 0, 9, 8, 1, k++);
  house(442, 390, -Math.PI / 2, 14, 9, 3, k++, { flat: true, wall: ['brick', '#b98a68'] });
  house(415.6, 271, Math.PI / 2, 10, 9, 1, k++);
  house(444.4, 271, -Math.PI / 2, 10, 9, 2, k++);
  house(415.6, 466, Math.PI / 2, 14, 9, 2, k++);
  house(444.4, 466, -Math.PI / 2, 14, 9, 2, k++, { flat: true });
  // --- Main Street proper: terraces shoulder to shoulder, some with a painted shop front that closed long ago
  const terrace = (x, z, yaw, name, col) => {
    const S = house(x, z, yaw, 11.6, 9, 2 + (((z / 12) | 0) % 2), k++, { flat: k % 3 === 0 });
    if (name) {
      const T2 = W.site(x, z, yaw, y0);
      T2.sign(name, 0, 3.05, 4.62, 6.4, 0.62, { w: 288, h: 30, bg: col, fg: '#f0e6c8', border: null });
      T2.done();
    }
    return S;
  };
  [
    [285, 'MARTA’S HAIR', '#7a3f5a'],
    [297, null],
    [341, 'BAKERY', '#a8622c'],
    [353, null],
    [365, 'SHOES & KEYS', '#3f5a6a'],
    [377, null],
  ].forEach(([z, n, c]) => terrace(415.6, z, Math.PI / 2, n, c));
  [
    [285, null],
    [297, 'POST', '#b8862c'],
    [341, 'CAFÉ HALFWAY', '#4a6a4a'],
    [353, null],
    [365, 'KINO', '#6a2c2c'],
    [408, null],
  ].forEach(([z, n, c]) => terrace(444.4, z, -Math.PI / 2, n, c));
  [
    [484, 'HOTEL'],
    [496, null],
  ].forEach(([z, n]) => {
    terrace(415.6, z, Math.PI / 2, n, '#2f4a5a');
    terrace(444.4, z, -Math.PI / 2, null);
  });
  // --- town square: lawn, fountain, benches, bandstand-ish tree
  {
    const S = W.site(394, 398, 0, y0),
      g = S.g;
    slab(S, 0, 0, 30, 34, 0.1, 'paving', '#c0b8a8', SURF.FLOOR);
    g.tex('grass');
    for (const [x, z, w, d] of [
      [-8, 0, 10, 28],
      [8, 0, 10, 28],
    ]) {
      g.tex('kerb', '#c8c0b0');
      g.box(x, 0.1, z, w + 0.4, 0.08, d + 0.4);
      g.tex('grass', '#ffffff');
      g.box(x, 0.12, z, w, 0.1, d);
      S.solid(x, 0.1, z, w, 0.1, d, 0, { surf: SURF.GRASS });
    }
    g.tex('stone', '#b0a898');
    g.cyl(0, 0.1, 0, 1.9, 1.9, 0.55, 12, 1);
    g.tex('white', '#5f8a94', { gloss: 0.9 });
    g.cyl(0, 0.6, 0, 1.65, 1.65, 0.02, 12, 1);
    g.tex('stone', '#a8a092');
    g.cyl(0, 0.5, 0, 0.4, 0.25, 1.5, 8, 1);
    g.cyl(0, 2.0, 0, 0.8, 0.9, 0.2, 10, 3);
    g.tex('metal', '#6a8a72');
    g.ball(0, 2.6, 0, 0.32, 0.45, 0.32);
    S.solid(0, 0.1, 0, 3.4, 0.6, 3.4);
    S.solid(0, 0.1, 0, 0.8, 2.8, 0.8);
    for (const [x, z, r] of [
      [0, 7, Math.PI],
      [0, -7, 0],
      [0, 11, Math.PI],
      [0, -11, 0],
    ]) {
      g.push();
      g.move(x, 0.1, z);
      g.rot(0, r, 0);
      addModel(g, 'bench');
      g.pop();
      S.solid(x, 0.1, z, 1.5, 0.8, 0.6);
    }
    S.done();
    W.areas.square = { x: 394, z: 398 };
    W.lawns.push(
      { id: 'square', name: 'Town square', x: 386, z: 398, w: 9, d: 27, y: y0 + 0.22 },
      { id: 'square2', name: 'Bandstand lawn', x: 402, z: 398, w: 9, d: 27, y: y0 + 0.22 },
    );
    W.trees.push([379.6, 384.5, 1], [379.6, 411, 1], [408.6, 384.5, 1], [408.6, 411, 1]);
  }
  // --- pavements with kerbs along the streets
  const strip = (x, z, w, d) => {
    const S = W.site(x, z, 0, y0),
      h = 0.13,
      g = S.g;
    g.tex('paving', '#c4bcae');
    const nx = Math.ceil(w / 8),
      nz = Math.ceil(d / 8),
      tm = g.s.tm;
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) {
        const a = -w / 2 + (w * i) / nx,
          b = -w / 2 + (w * (i + 1)) / nx,
          c = -d / 2 + (d * j) / nz,
          e = -d / 2 + (d * (j + 1)) / nz;
        g.quad([a, h, e], [b, h, e], [b, h, c], [a, h, c], [a / tm, e / tm, b / tm, c / tm]);
      }
    g.tex('kerb', '#d8d0c0');
    g.box(0, h - 0.4, 0, w, 0.4, d, { skip: 'Yy' });
    S.solid(0, h - 0.4, 0, w, 0.4, d, 0, { surf: SURF.FLOOR });
    S.done();
  };
  // leave openings for forecourts
  const V = (x, a, b) => strip(x, (a + b) / 2, 2.2, b - a),
    H = (z, a, b) => strip((a + b) / 2, z, b - a, 2.2);
  for (const s of [-1, 1]) {
    V(430 + s * 4.8, 252, 312.7);
    V(430 + s * 4.8, 319.3, 440.7);
    V(430 + s * 4.8, 447.3, 504);
  }
  V(338 - 4.2, 322, 438);
  V(338 + 4.2, 352, 438);
  V(528 + 4.2, 322, 374);
  V(528 + 4.2, 386, 438);
  V(528 - 4.2, 352, 438);
  H(316 - 4.4, 342, 370);
  H(316 - 4.4, 402, 424.1);
  H(316 - 4.4, 435.9, 459);
  H(316 - 4.4, 489, 524);
  H(316 + 4.4, 342, 368);
  H(316 + 4.4, 404, 424.1);
  H(316 + 4.4, 435.9, 457);
  H(316 + 4.4, 491, 524);
  H(444 - 4.4, 342, 424.1);
  H(444 - 4.4, 435.9, 458);
  H(444 - 4.4, 502, 524);
  H(444 + 4.4, 342, 360);
  H(444 + 4.4, 396, 424.1);
  H(444 + 4.4, 435.9, 478);
  H(444 + 4.4, 510, 524);
  for (const z of [268, 296, 338, 362, 386, 410, 432, 462, 490]) {
    const s = (z / 2) % 2 ? 1 : -1;
    lamppost(W, 430 + s * 5.5, z, s > 0 ? -Math.PI / 2 : Math.PI / 2);
  }
  for (const x of [352, 378, 404, 456, 482, 508]) {
    lamppost(W, x, 316 + (x % 4 ? 5.1 : -5.1), x % 4 ? Math.PI : 0);
    lamppost(W, x + 6, 444 + (x % 4 ? -5.1 : 5.1), x % 4 ? 0 : Math.PI);
  }
  for (const z of [340, 372, 404, 430]) {
    lamppost(W, 338 - 4.9, z, Math.PI / 2);
    lamppost(W, 528 + 4.9, z + 6, -Math.PI / 2);
  }
  for (const [x, , z] of W.posts) lamppost(W, x, z, 0);
  roadsign(W, 'POTHOLM\nTOWN', 437.5, 246, Math.PI, {
    sw: 2.2,
    sh: 1.0,
    w: 224,
    h: 100,
    bg: '#e8e2cc',
    fg: '#2c2a28',
    y: 2.2,
  });
  roadsign(W, 'POTHOLM\nTOWN', 420, 524, 0, { sw: 2.2, sh: 1.0, w: 224, h: 100, bg: '#e8e2cc', fg: '#2c2a28', y: 2.2 });
  roadsign(W, 'MILL STREET', 424, 310.4, 0, { sw: 1.3, sh: 0.26, w: 192, h: 36, bg: '#2f4a6a', fg: '#f0ecd8', y: 2.4 });
  roadsign(W, 'STATION STREET', 424, 438.4, 0, {
    sw: 1.4,
    sh: 0.26,
    w: 224,
    h: 36,
    bg: '#2f4a6a',
    fg: '#f0ecd8',
    y: 2.4,
  });
  // water tower as a skyline mark
  {
    const S = W.site(566, 380, 0, y0),
      g = S.g;
    g.tex('metal', '#6f7a78');
    for (const [x, z] of [
      [-2.4, -2.4],
      [2.4, -2.4],
      [2.4, 2.4],
      [-2.4, 2.4],
    ]) {
      g.rod([x * 1.3, 0, z * 1.3], [x, 15, z], 0.16, 6);
      S.solid(x * 1.25, 0, z * 1.25, 0.5, 6, 0.5);
    }
    for (const y of [5, 10])
      for (let i = 0; i < 4; i++) {
        const c = [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
          ],
          a = c[i],
          b = c[(i + 1) % 4],
          f = 2.4 * (1.3 - (0.3 * y) / 15);
        g.rod([a[0] * f, y, a[1] * f], [b[0] * f, y, b[1] * f], 0.07, 4);
      }
    g.tex('corrugated', '#b98f7a');
    g.cyl(0, 15, 0, 3.8, 3.8, 5, 14, 2);
    g.tex('corrugated', '#7c4a3a');
    g.cyl(0, 20, 0, 4.1, 0.3, 2, 14, 2);
    S.sign('POTHOLM', 0, 17.6, 3.84, 5, 1.2, { w: 256, h: 60, bg: '#d8cba8', fg: '#7c2a1e', border: null });
    S.sign(
      'POTHOLM',
      -3.84,
      17.6,
      0,
      5,
      1.2,
      { w: 256, h: 60, bg: '#d8cba8', fg: '#7c2a1e', border: null },
      -Math.PI / 2,
    );
    S.done();
  }
}
function store0(W, id, x, z, w, d) {
  const S = W.site(x, z, 0, W.T.pads[0].h, id);
  shell(
    S,
    w,
    d,
    3.4,
    {
      f: [
        { a: 0.7, b: 4, y0: 0.75, y1: 2.5, k: 'shop' },
        { a: 4.7, b: 6.3, y0: 0.12, y1: 2.4, k: 'door' },
        { a: 7, b: 10.3, y0: 0.75, y1: 2.5, k: 'shop' },
      ],
    },
    { out: ['plaster', '#e0d4b4'], floor: ['lino', null] },
  );
  S.flatRoof(w, d, 3.4, 'tar', '#6f6a62', 0.4, ['plaster', '#c8492e']);
  S.lamp(0, 2.9, 0, 9, 1);
  S.i.tex('white', '#fff4d8', { emit: EMIT.ON });
  S.i.box(0, 3.3, 0, 2, 0.06, 0.24);
  S.street(0, 2.8, d / 2 + 1.5, 9, 0.8);
  return S;
}

// ---- the village: eight nearly identical houses, which is how you know they were built in one summer
export const HOUSE = { w: 10, d: 8.4, h: 2.7, x: -3.4, z: 7.5, y: 0.35, gx: 8.6, gz: 8.2, gw: 4.6, gd: 6.8 };
export function buildVillage(W) {
  const T = W.T,
    y = T.pads.find((p) => p.id === 'village').h,
    H = HOUSE;
  PLOTS.forEach((P) => {
    const S = W.site(P.x, P.z, P.yaw, y, 'house' + P.i),
      g = S.g,
      wall = [P.i % 3 === 1 ? 'vplanks' : 'planks', PAINTC[P.i]];
    P.y = y;
    W.blockers.push([P.x, P.z, 26]);
    // everything below is offset to the house centre
    const X = H.x,
      Z = H.z,
      y0 = H.y,
      w = H.w,
      d = H.d,
      h = H.h,
      o = {
        out: wall,
        inn: ['wallpaper', ['#c8b890', '#a8b8a4', '#c4a08c', '#b0b4bc'][P.i % 4]],
        isky: 0.36,
        trim: '#e4dcc4',
      };
    const L = (x) => x + X,
      K = (z) => z + Z;
    g.tex('stone', '#9a9284');
    g.box(X, 0, Z, w + 0.12, y0 + 0.02, d + 0.12, { skip: 'yY' });
    S.solid(X, -0.2, Z, w, y0 + 0.2, d, 0, { surf: SURF.FLOOR });
    S.wall(
      L(-w / 2),
      K(d / 2),
      L(w / 2),
      K(d / 2),
      y0,
      h,
      [
        { a: 1.0, b: 2.7, y0: y0 + 0.85, y1: y0 + 2.1, k: 'win' },
        { a: 4.4, b: 5.4, y0, y1: y0 + 2.08, k: 'door' },
        { a: 7.2, b: 8.7, y0: y0 + 1.0, y1: y0 + 2.1, k: 'win' },
      ],
      o,
    );
    S.wall(
      L(w / 2),
      K(d / 2),
      L(w / 2),
      K(-d / 2),
      y0,
      h,
      [{ a: 1.6, b: 3.0, y0: y0 + 1.0, y1: y0 + 2.1, k: 'win' }],
      o,
    );
    S.wall(
      L(w / 2),
      K(-d / 2),
      L(-w / 2),
      K(-d / 2),
      y0,
      h,
      [
        { a: 0.7, b: 1.4, y0: y0 + 1.3, y1: y0 + 2.1, k: 'win' },
        { a: 3.0, b: 3.95, y0, y1: y0 + 2.08, k: 'door' },
        { a: 6.6, b: 8.4, y0: y0 + 0.9, y1: y0 + 2.1, k: 'win' },
      ],
      o,
    );
    S.wall(
      L(-w / 2),
      K(-d / 2),
      L(-w / 2),
      K(d / 2),
      y0,
      h,
      [
        { a: 1.2, b: 2.7, y0: y0 + 0.9, y1: y0 + 2.1, k: 'win' },
        { a: 5.4, b: 7.1, y0: y0 + 0.85, y1: y0 + 2.1, k: 'win' },
      ],
      o,
    );
    // inner walls: living room (front left), kitchen (front right), bedroom (back left), bathroom and hall (back right)
    const inner = (ax, az, bx, bz, ops) => {
      const col = o.inn;
      const q = { out: col, inn: col, isky: 0.36, osky: 0.36, t: 0.1, trim: '#e4dcc4' };
      const sv = S.g;
      S.g = S.i;
      S.wall(L(ax), K(az), L(bx), K(bz), y0, h, ops, q);
      S.g = sv;
    };
    inner(-5, -0.4, 5, -0.4, [
      { a: 2.8, b: 3.75, y0, y1: y0 + 2.08, k: 'door' },
      { a: 6.0, b: 6.95, y0, y1: y0 + 2.08, k: 'door' },
    ]);
    inner(1.7, 4.2, 1.7, -0.4, [{ a: 1.4, b: 3.4, y0, y1: y0 + 2.2, k: 'door' }]);
    inner(-0.4, -0.4, -0.4, -4.2, []);
    inner(2.6, -0.4, 2.6, -4.2, [{ a: 1.2, b: 2.1, y0, y1: y0 + 2.08, k: 'door' }]);
    S.floor(w - 0.1, d - 0.1, 'floorboards', null, y0 + 0.012, X, Z);
    S.floor(3.2, 4.5, 'lino', null, y0 + 0.022, L(3.35), K(1.9));
    S.floor(2.3, 3.7, 'ceramic', '#c8d0c8', y0 + 0.022, L(3.8), K(-2.3));
    S.ceil(w - 0.1, d - 0.1, 'ceiling', '#e6dfd0', y0 + h - 0.02, X, Z);
    g.push();
    g.move(X, y0 + h, Z);
    S.gable(w, d, 0, 2.5, 0.5, 'tiles', ROOFC[P.i % 5], wall);
    g.pop();
    g.tex('brick', '#a86a50');
    g.box(L(2.2), y0 + h + 1.0, K(-1.2), 0.6, 2.3, 0.6);
    S.solid(X, y0 + h, Z, w + 0.6, 0.12, d + 0.6);
    // porch
    g.tex('planks', '#b8a888');
    g.box(L(-0.1), 0, K(d / 2 + 0.9), 2.2, y0 - 0.02, 1.7);
    S.solid(L(-0.1), 0, K(d / 2 + 0.9), 2.2, y0 - 0.02, 1.7);
    g.box(L(-0.1), 0, K(d / 2 + 2.0), 1.6, 0.18, 0.5);
    S.solid(L(-0.1), 0, K(d / 2 + 2.0), 1.6, 0.18, 0.5);
    g.tex('planks', '#e4dcc4');
    for (const x of [-1.05, 0.85]) g.box(L(x), y0 - 0.02, K(d / 2 + 1.6), 0.1, 2.3, 0.1);
    g.tex('tiles', ROOFC[P.i % 5]);
    g.push();
    g.move(L(-0.1), y0 + 2.32, K(d / 2 + 0.95));
    g.rot(0.22, 0, 0);
    g.box(0, 0, 0, 2.5, 0.08, 2.0);
    g.pop();
    g.box(L(3.0) - 0.0, 0, K(-d / 2 - 0.6), 1.4, y0 - 0.02, 1.1);
    g.tex('concrete', '#b0a898');
    g.box(L(1.52), 0, K(-d / 2 - 0.6), 1.4, y0 - 0.02, 1.1);
    S.solid(L(1.52), 0, K(-d / 2 - 0.6), 1.4, y0 - 0.02, 1.1);
    g.box(L(1.52), 0, K(-d / 2 - 1.35), 1.4, 0.18, 0.4);
    S.solid(L(1.52), 0, K(-d / 2 - 1.35), 1.4, 0.18, 0.4);
    W.doors.push(
      {
        id: `h${P.i}f`,
        house: P.i,
        ...S.world(L(-0.6), y0, K(d / 2)),
        yaw: P.yaw,
        w: 1.0,
        h: 2.08,
        col: ['#7a3a2c', '#3f5a4c', '#8a6a3a', '#46566a'][P.i % 4],
      },
      {
        id: `h${P.i}b`,
        house: P.i,
        ...S.world(L(2.0), y0, K(-d / 2)),
        yaw: P.yaw + Math.PI,
        w: 0.95,
        h: 2.08,
        col: '#c8b890',
      },
    );
    // garage
    const gX = H.gx,
      gZ = H.gz,
      gw = H.gw,
      gd = H.gd,
      go = { out: ['corrugated', '#a8a898'], inn: ['vplanks', '#9a8a6a'], isky: 0.4, trim: '#d8cfb8' };
    S.wall(
      gX - gw / 2,
      gZ + gd / 2,
      gX + gw / 2,
      gZ + gd / 2,
      0,
      2.7,
      [{ a: 0.6, b: gw - 0.6, y0: 0.03, y1: 2.4, k: 'door' }],
      go,
    );
    S.wall(gX + gw / 2, gZ + gd / 2, gX + gw / 2, gZ - gd / 2, 0, 2.7, [], go);
    S.wall(
      gX + gw / 2,
      gZ - gd / 2,
      gX - gw / 2,
      gZ - gd / 2,
      0,
      2.7,
      [{ a: 1.6, b: 2.9, y0: 1.2, y1: 2.0, k: 'win' }],
      go,
    );
    S.wall(gX - gw / 2, gZ - gd / 2, gX - gw / 2, gZ + gd / 2, 0, 2.7, [], go);
    S.floor(gw - 0.1, gd - 0.1, 'concrete', '#a09a90', 0.05, gX, gZ, 0.45);
    S.solid(gX, -0.3, gZ, gw, 0.35, gd, 0, { surf: SURF.FLOOR });
    g.push();
    g.move(gX, 2.7, gZ);
    g.rot(0, Math.PI / 2, 0);
    S.gable(gd, gw, 0, 1.0, 0.3, 'corrugated', '#7a6a5a', ['corrugated', '#a8a898']);
    g.pop();
    S.i.tex('wood', '#8a6a44', { sky: 0.45 });
    S.i.box(gX, 0.05, gZ - gd / 2 + 0.35, 3.4, 0.85, 0.5);
    S.solid(gX, 0.05, gZ - gd / 2 + 0.35, 3.4, 0.85, 0.5);
    S.i.tex('goods', null, { sky: 0.4 });
    S.i.box(gX - gw / 2 + 0.2, 1.4, gZ - 1.2, 0.22, 0.6, 2);
    W.doors.push({
      id: `h${P.i}g`,
      house: P.i,
      ...S.world(gX, 0.03, gZ + gd / 2 - 0.02),
      yaw: P.yaw,
      w: gw - 1.2,
      h: 2.37,
      up: true,
      col: PAINTC[P.i],
    });
    // drive, path, letterbox, plot edges
    const front = PLOT.d / 2;
    slab(S, gX, (gZ + gd / 2 + front + 2.6) / 2, 3.6, front + 2.6 - gZ - gd / 2, 0.03, 'gravel', null, SURF.GRAVEL);
    g.tex('paving', '#b8ae9c');
    for (let i = 0; i < 6; i++) g.box(L(-0.1) + ((i * 7) % 3) * 0.05, 0, K(d / 2 + 2.8 + i * 1.05), 0.8, 0.05, 0.75);
    g.tex('planks', '#d8cfb8');
    g.box(L(1.2), 0, front - 0.4, 0.08, 1.0, 0.08);
    g.tex('metal', ['#a83c2c', '#3f5f7d', '#c8a040', '#5f7a5a'][P.i % 4], { gloss: 0.15 });
    g.box(L(1.2), 1.0, front - 0.4, 0.24, 0.24, 0.42);
    S.sign(
      String(P.i + 1),
      L(1.2) + 0.125,
      1.12,
      front - 0.4,
      0.2,
      0.2,
      { w: 48, h: 48, bg: '#e8e2cc', fg: '#2c2a28', border: null },
      Math.PI / 2,
    );
    S.sign(String(P.i + 1), L(-1.6), y0 + 1.7, K(d / 2) + 0.1, 0.34, 0.34, {
      w: 48,
      h: 48,
      bg: '#e8e2cc',
      fg: '#2c2a28',
      border: null,
    });
    S.solid(L(1.2), 0, front - 0.4, 0.2, 1.2, 0.3);
    g.tex('planks', '#8f8468');
    const post = (x, z, len, r) => {
      g.push();
      g.move(x, 0, z);
      g.rot(0, r, 0);
      for (let i = 0; i <= len / 2.8; i++) g.box(-len / 2 + (i * len) / Math.round(len / 2.8), 0, 0, 0.09, 0.95, 0.09);
      for (const yy of [0.4, 0.78]) g.box(0, yy, 0, len, 0.09, 0.03);
      g.pop();
      S.solid(x, 0, z, r ? 0.1 : len, 0.95, r ? len : 0.1);
    };
    post(0, -PLOT.d / 2 + 0.3, PLOT.w - 0.6, 0);
    post(PLOT.w / 2 - 0.2, -7, 28, Math.PI / 2);
    if (P.i < 2) post(-PLOT.w / 2 + 0.2, -7, 28, Math.PI / 2);
    for (const [lx, lz, r] of [
      [L(-1.7), K(2), 6.5],
      [L(3.4), K(1.9), 5.5],
      [L(-2.7), K(-2.3), 5.5],
      [L(3.6), K(-2.3), 4.5],
      [gX, gZ, 7],
    ])
      S.room.lamps.push([lx, 2.6, lz, r, 0.75]);
    S.room.r = 26;
    W.spots.push({ kind: 'claim', house: P.i, ...S.world(L(-0.1), 1.4, K(d / 2 + 1.0)), r: 0.0 });
    P.spawn = S.world(L(-2), y0 + 0.05, K(2));
    P.carSpot = { ...S.world(gX, 0.05, 17.2), yaw: P.yaw + Math.PI };
    P.porch = S.world(L(0.55), y0, K(d / 2 + 1.0));
    P.drop = S.world(3.8, 0.05, 17.6);
    S.done();
    W.trees.push(
      [...(({ x, z }) => [x, z])(S.world(-11, 0, -17)), 1],
      [...(({ x, z }) => [x, z])(S.world(9, 0, -18)), 0],
    );
  });
  for (const z of [-352, -388, -424, -460]) {
    lamppost(W, -520 + 3.7, z, -Math.PI / 2);
  }
  roadsign(W, 'POTHOLM LANE\nplease drive around them', -514.6, -339, Math.PI * 0.75, {
    sw: 1.9,
    sh: 0.7,
    w: 256,
    h: 88,
    bg: '#e8e2cc',
    fg: '#2c2a28',
    y: 2.0,
  });
  // turning circle with the noticeboard at the end of the lane
  {
    const S = W.site(-520, -498, 0, y),
      g = S.g;
    slab(S, 0, 0, 17, 13, 0.03, 'gravel', null, SURF.GRAVEL);
    g.tex('planks', '#7a5a38');
    for (const x of [-1.1, 1.1]) g.box(x, 0, -5.4, 0.12, 2.1, 0.12);
    g.box(0, 0.9, -5.4, 2.3, 1.1, 0.06);
    S.sign('VILLAGE NOTICE\nCar found in lake again.\nWhose is it. Come and get it.', 0, 1.45, -5.36, 2.1, 1.0, {
      w: 256,
      h: 112,
      bg: '#e8dfc0',
      fg: '#4a3a2a',
      shadow: null,
    });
    S.solid(0, 0, -5.4, 2.4, 2, 0.2);
    S.done();
    W.lawns.push({ id: 'common', name: 'Village common', x: -520, z: -511, w: 26, d: 10, y: y + 0.0 });
    W.blockers.push([-520, -505, 17]);
  }
}
