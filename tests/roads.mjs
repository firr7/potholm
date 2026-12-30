// The drawn road and the road the wheels feel must be the same thing, with no steps at junctions and no terrain poking through.
import { Terrain } from '../src/world/terrain.js';
import { WorldDraft } from '../src/world/site.js';
import { World } from '../src/world/index.js';
let fails = 0;
const ok = (c, m) => {
  console.log((c ? '  ok   ' : '  FAIL ') + m);
  if (!c) fails++;
};
const T = new Terrain(),
  D = new WorldDraft(T),
  o = {};
World.prototype.roadMeshes.call({ T }, D);
// road triangles in 4 m buckets
const grid = new Map();
for (const { g } of D.chunks.values())
  for (let k = 0; k < g.i.length; k += 3) {
    const v = [0, 1, 2].map((j) => g.p.slice(g.i[k + j] * 3, g.i[k + j] * 3 + 3)),
      lo = (a) => Math.floor(Math.min(v[0][a], v[1][a], v[2][a]) / 4),
      hi = (a) => Math.floor(Math.max(v[0][a], v[1][a], v[2][a]) / 4);
    for (let x = lo(0); x <= hi(0); x++)
      for (let z = lo(2); z <= hi(2); z++) {
        const q = x + ',' + z;
        if (!grid.has(q)) grid.set(q, []);
        grid.get(q).push(v);
      }
  }
const drawn = (x, z) => {
  let top = -99;
  for (const [A, B, C] of grid.get(Math.floor(x / 4) + ',' + Math.floor(z / 4)) ?? []) {
    const d = (B[2] - C[2]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[2] - C[2]);
    if (Math.abs(d) < 1e-9) continue;
    const u = ((B[2] - C[2]) * (x - C[0]) + (C[0] - B[0]) * (z - C[2])) / d,
      w = ((C[2] - A[2]) * (x - C[0]) + (A[0] - C[0]) * (z - C[2])) / d;
    if (u >= 0 && w >= 0 && u + w <= 1) top = Math.max(top, u * A[1] + w * B[1] + (1 - u - w) * C[1]);
  }
  return top;
};
let worst = 0,
  holes = 0,
  poke = 0,
  steps = 0;
for (const r of T.roads) {
  for (let i = 1; i < r.n - 1; i++)
    for (const s of [-0.9, -0.5, 0, 0.5, 0.9]) {
      const x = r.x[i] - r.tz[i] * s * r.hw + 0.3 * r.tx[i],
        z = r.z[i] + r.tx[i] * s * r.hw + 0.3 * r.tz[i],
        y = T.ground(x, z, o).y,
        d = drawn(x, z);
      if (d < -50) holes++;
      else worst = Math.max(worst, Math.abs(d - y));
      if (T.height(x, z) > y - 0.02) poke++;
    }
  let last = null;
  for (let k = 0; k < r.n - 1; k += 0.1) {
    const i = Math.floor(k),
      f = k - i,
      y = T.ground(r.x[i] + (r.x[i + 1] - r.x[i]) * f, r.z[i] + (r.z[i + 1] - r.z[i]) * f, o).y;
    if (last !== null && Math.abs(y - last) > 0.06) steps++;
    last = y;
  }
}
ok(holes === 0, `road surface has no holes (${holes})`);
ok(worst < 0.05, `wheels and picture agree within ${(worst * 100).toFixed(1)} cm`);
ok(poke === 0, `no terrain sticks through a road (${poke})`);
ok(steps === 0, `no steps along any road or junction (${steps})`);
console.log(fails ? `${fails} FAILED` : 'all road checks passed');
process.exit(fails ? 1 : 0);
