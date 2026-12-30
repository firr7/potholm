// Rapier world plus the collision groups everything shares. Runs in the browser and in Node.
import RAPIER from '@dimforge/rapier3d-compat';
import { HALF, SIZE } from '../world/layout.js';
import { CELL, N } from '../world/terrain.js';

export const G = { GROUND: 1, STATIC: 2, CAR: 4, ITEM: 8, PLAYER: 16, FURN: 32 };
export const ALL = 0xffff;
export const groups = (member, filter) => ((member << 16) | filter) >>> 0;

let ready = null;
export const initRapier = () => (ready ??= RAPIER.init());
export { RAPIER };

export class Physics {
  constructor(terrain) {
    this.R = RAPIER;
    this.terrain = terrain;
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = 1 / 60;
    this.world.integrationParameters.numSolverIterations = 4;
    this.ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    this.fixed = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    if (terrain) this.addTerrain(terrain);
  }
  addTerrain(t) {
    const n = N - 1,
      h = new Float32Array(N * N); // column-major: rows run along z
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) h[i * N + j] = t.h[j * N + i];
    const d = RAPIER.ColliderDesc.heightfield(n, n, h, { x: SIZE, y: 1, z: SIZE })
      .setFriction(0.8)
      .setCollisionGroups(groups(G.GROUND, ALL));
    this.ground = this.world.createCollider(d, this.fixed);
    for (const r of t.roads) {
      // roads as thin ribbons for feet, boxes and flipped cars
      const v = [],
        ix = [],
        X = [-1.001, 0, 1.001];
      for (let i = 0; i < r.n; i++) {
        for (const s of X) {
          const o = s * r.hw;
          v.push(r.x[i] - r.tz[i] * o, r.y[i] - r.cam[i] * o, r.z[i] + r.tx[i] * o);
        }
        if (i) {
          const a = (i - 1) * 3,
            b = i * 3;
          ix.push(a, a + 1, b, a + 1, b + 1, b, a + 1, a + 2, b + 1, a + 2, b + 2, b + 1);
        }
      }
      const tm = RAPIER.ColliderDesc.trimesh(new Float32Array(v), new Uint32Array(ix))
        .setFriction(0.9)
        .setCollisionGroups(groups(G.GROUND, ALL));
      this.world.createCollider(tm, this.fixed);
    }
    for (const [x, z, a, b] of [
      [1012, 0, 1, HALF],
      [-1012, 0, 1, HALF],
      [0, 1012, HALF, 1],
      [0, -1012, HALF, 1],
    ])
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(a, 400, b).setTranslation(x, 0, z).setCollisionGroups(groups(G.STATIC, ALL)),
        this.fixed,
      );
  }
  /** Static box. rot is a yaw angle or a quaternion. */
  box(x, y, z, hx, hy, hz, rot = 0, data = null) {
    const q = typeof rot === 'number' ? { x: 0, y: Math.sin(rot / 2), z: 0, w: Math.cos(rot / 2) } : rot;
    const c = this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(hx, hy, hz)
        .setTranslation(x, y, z)
        .setRotation(q)
        .setFriction(0.7)
        .setCollisionGroups(groups(G.STATIC, ALL)),
      this.fixed,
    );
    if (data) c.userData = data;
    return c;
  }
  cylinder(x, y, z, hh, r) {
    return this.world.createCollider(
      RAPIER.ColliderDesc.cylinder(hh, r).setTranslation(x, y, z).setCollisionGroups(groups(G.STATIC, ALL)),
      this.fixed,
    );
  }
  cast(ox, oy, oz, dx, dy, dz, max, filter, excludeBody = null) {
    const r = this.ray;
    r.origin.x = ox;
    r.origin.y = oy;
    r.origin.z = oz;
    r.dir.x = dx;
    r.dir.y = dy;
    r.dir.z = dz;
    return this.world.castRayAndGetNormal(
      r,
      max,
      true,
      undefined,
      groups(ALL, filter),
      undefined,
      excludeBody ?? undefined,
    );
  }
  step() {
    this.world.step();
  }
}
