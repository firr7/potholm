// Writes the height map and roads as a PPM so the layout can be looked at without a browser.
import fs from 'fs';
import { Terrain, N } from '../src/world/terrain.js';
import { PLOTS, PLACES, ADDRESSES, LANDMARKS, WATER_Y, HALF } from '../src/world/layout.js';
const t0 = performance.now();
const T = new Terrain();
console.log('terrain ms', Math.round(performance.now() - t0));
const S = 1024,
  buf = Buffer.alloc(S * S * 3);
const o = {};
for (let j = 0; j < S; j++)
  for (let i = 0; i < S; i++) {
    const x = i * 2 - HALF,
      z = j * 2 - HALF;
    T.ground(x, z, o);
    const n = T.normal(x, z),
      sh = 0.55 + 0.6 * (n.x * -0.5 + n.z * -0.4 + n.y * 0.6);
    let c = o.y < WATER_Y ? [60, 100, 140] : [70 + o.y * 1.6, 120 + o.y * 0.6, 60 + o.y * 0.9];
    if (o.road && Math.abs(o.side) < o.road.hw)
      c = [
        [230, 230, 230],
        [220, 190, 120],
        [170, 110, 60],
      ][o.road.surf];
    for (let k = 0; k < 3; k++) buf[(j * S + i) * 3 + k] = Math.max(0, Math.min(255, c[k] * sh));
  }
const dot = (x, z, c, s = 4) => {
  for (let a = -s; a <= s; a++)
    for (let b = -s; b <= s; b++) {
      const i = Math.round((x + HALF) / 2) + a,
        j = Math.round((z + HALF) / 2) + b;
      if (i >= 0 && j >= 0 && i < S && j < S) for (let k = 0; k < 3; k++) buf[(j * S + i) * 3 + k] = c[k];
    }
};
PLOTS.forEach((p) => dot(p.x, p.z, [255, 80, 80], 5));
Object.values(PLACES).forEach((p) => dot(p.x, p.z, [80, 80, 255], 6));
ADDRESSES.forEach((p) => dot(p[1], p[2], [255, 255, 0], 2));
LANDMARKS.forEach((p) => dot(p.x, p.z, [255, 0, 255], 3));
fs.mkdirSync('shots', { recursive: true });
fs.writeFileSync('shots/map.ppm', Buffer.concat([Buffer.from(`P6 ${S} ${S} 255\n`), buf]));
for (const r of T.roads) {
  let g = 0,
    mn = 1e9,
    mx = -1e9,
    cv = 0;
  for (let i = 1; i < r.n; i++) {
    g = Math.max(g, Math.abs(r.y[i] - r.y[i - 1]) / r.step);
    mn = Math.min(mn, r.y[i]);
    mx = Math.max(mx, r.y[i]);
    cv = Math.max(cv, Math.abs(r.cv[i]));
  }
  console.log(
    r.id.padEnd(9),
    'len',
    Math.round(r.total),
    'y',
    mn.toFixed(1),
    mx.toFixed(1),
    'grade',
    g.toFixed(3),
    'minR',
    (1 / cv).toFixed(1),
  );
}
console.log('pads', T.pads.map((p) => p.id + ':' + p.h.toFixed(1)).join(' '), 'potholes', T.potholes.length);
// steps between road surface and terrain poking through
let poke = 0,
  worst = 0;
for (const r of T.roads)
  for (let i = 0; i < r.n; i++)
    for (const s of [-1, -0.5, 0, 0.5, 1]) {
      const x = r.x[i] - r.tz[i] * s * r.hw,
        z = r.z[i] + r.tx[i] * s * r.hw;
      const g = T.ground(x, z, o);
      const d = T.height(x, z) - g.y;
      if (d > -0.02) {
        poke++;
        if (d > worst) {
          worst = d;
        }
      }
    }
console.log('poke-through samples', poke, 'worst', worst.toFixed(2));
