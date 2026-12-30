// Players and shopkeepers: one rigidly skinned low-poly body, posed in code.
import * as THREE from 'three';
import { Geo } from '../gfx/geo.js';
import { personMaterial } from '../gfx/material.js';
import { Track } from '../net/pose.js';
import { clamp, damp, lerp, rng, wrapPi } from '../core/math.js';

export const COLORS = [
  '#b5492f',
  '#3f6a8a',
  '#5f7a3c',
  '#c9962f',
  '#6a4a7a',
  '#2f7a72',
  '#a85a78',
  '#7a5a3a',
  '#4a4f58',
  '#c8bfa8',
  '#8a2f3a',
  '#7f9a4a',
];
export const ANIM = {
  STAND: 0,
  WALK: 1,
  RUN: 2,
  AIR: 3,
  SIT: 4,
  DRIVE: 5,
  CARRY: 6,
  CROUCH: 7,
  SWING: 8,
  PUSH: 9,
  FISH: 10,
  SLEEP: 11,
};
const J = {
  hips: [null, 0, 0.92, 0],
  torso: ['hips', 0, 1.0, 0],
  head: ['torso', 0, 1.47, 0],
  armL: ['torso', -0.225, 1.4, 0],
  foreL: ['armL', -0.235, 1.13, 0],
  armR: ['torso', 0.225, 1.4, 0],
  foreR: ['armR', 0.235, 1.13, 0],
  legL: ['hips', -0.095, 0.9, 0],
  shinL: ['legL', -0.1, 0.48, 0],
  legR: ['hips', 0.095, 0.9, 0],
  shinR: ['legR', 0.1, 0.48, 0],
};
const NAMES = Object.keys(J),
  cache = new Map();
function bodyGeo(c) {
  // c: {jacket, trousers, skin, hair, hat, seed}
  const k = JSON.stringify(c);
  if (cache.has(k)) return cache.get(k);
  const g = new Geo(),
    idx = [];
  const part = (b, fn) => {
    const s = g.count;
    fn();
    for (let i = s; i < g.count; i++) idx.push(NAMES.indexOf(b), 0, 0, 0);
  };
  const taper = (x, y0, y1, z, w0, d0, w1, d1) => {
    const P = (w, d, y) => [
        [x - w / 2, y, z + d / 2],
        [x + w / 2, y, z + d / 2],
        [x + w / 2, y, z - d / 2],
        [x - w / 2, y, z - d / 2],
      ],
      a = P(w0, d0, y0),
      b = P(w1, d1, y1);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      g.quad(a[i], a[j], b[j], b[i], null, [0.82, 0.82, 1, 1]);
    }
    g.quad(b[0], b[1], b[2], b[3]);
    g.quad(a[3], a[2], a[1], a[0], null, [0.7, 0.7, 0.7, 0.7]);
  };
  part('hips', () => {
    g.tex('denim', c.trousers);
    taper(0, 0.82, 1.02, 0, 0.32, 0.2, 0.34, 0.21);
  });
  part('torso', () => {
    g.tex('fabric', c.jacket);
    taper(0, 0.96, 1.2, 0, 0.36, 0.23, 0.4, 0.25);
    taper(0, 1.2, 1.45, 0, 0.4, 0.25, 0.42, 0.21);
    g.tex('fabric', '#2d2a28');
    g.box(0, 0.97, -0.121, 0.02, 0.46, 0.012);
    g.tex('fabric', '#d8cfb8');
    g.box(0, 1.43, 0, 0.17, 0.05, 0.16);
  });
  part('head', () => {
    g.tex('fabric', c.skin);
    g.box(0, 1.46, 0, 0.1, 0.06, 0.1);
    g.tex('face', c.skin);
    const w = 0.19,
      h = 0.23,
      d = 0.2,
      y = 1.51;
    g.quad([w / 2, y, -d / 2], [-w / 2, y, -d / 2], [-w / 2, y + h, -d / 2], [w / 2, y + h, -d / 2], [0, 1, 1, 0]);
    g.tex('white', c.skin);
    g.box(0, y, 0.001, w, h, d - 0.002, { skip: 'z', ao: 0.85 });
    g.box(0, y + 0.08, -d / 2 - 0.012, 0.035, 0.05, 0.03);
    g.tex('hay', c.hair);
    if (c.hat) {
      g.tex('fabric', c.hat);
      g.box(0, y + h - 0.045, 0.004, w + 0.025, 0.075, d + 0.03);
      g.box(0, y + h - 0.045, -d / 2 - 0.05, w, 0.014, 0.1);
      g.tex('hay', c.hair);
      g.box(0, y + 0.08, 0.075, w + 0.014, 0.12, 0.07);
    } else {
      g.box(0, y + h - 0.05, 0.012, w + 0.024, 0.075, d + 0.02);
      g.box(0, y + 0.06, 0.07, w + 0.022, 0.16, 0.09);
    }
  });
  for (const [s, a, f] of [
    [-1, 'armL', 'foreL'],
    [1, 'armR', 'foreR'],
  ]) {
    part(a, () => {
      g.tex('fabric', c.jacket);
      taper(s * 0.24, 1.11, 1.44, 0, 0.1, 0.115, 0.125, 0.14);
    });
    part(f, () => {
      g.tex('fabric', c.jacket);
      taper(s * 0.24, 0.9, 1.13, 0, 0.09, 0.1, 0.1, 0.115);
      g.tex('white', c.skin);
      g.box(s * 0.24, 0.8, -0.005, 0.065, 0.11, 0.085);
    });
  }
  for (const [s, a, f] of [
    [-1, 'legL', 'shinL'],
    [1, 'legR', 'shinR'],
  ]) {
    part(a, () => {
      g.tex('denim', c.trousers);
      taper(s * 0.095, 0.46, 0.92, 0, 0.13, 0.145, 0.16, 0.185);
    });
    part(f, () => {
      g.tex('denim', c.trousers);
      taper(s * 0.1, 0.07, 0.49, 0, 0.115, 0.13, 0.13, 0.145);
      g.tex('rubber', '#c8b8a0');
      g.box(s * 0.1, 0, -0.04, 0.11, 0.09, 0.27);
    });
  }
  const geo = g.build(),
    n = g.count;
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(Uint8Array.from(idx), 4));
  const w = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) w[i * 4] = 1;
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4));
  cache.set(k, geo);
  return geo;
}
let mat = null;
export class Person {
  constructor(scene, look) {
    mat ??= personMaterial();
    this.scene = scene;
    this.bones = {};
    const list = NAMES.map((n) => {
      const b = new THREE.Bone();
      this.bones[n] = b;
      return b;
    });
    NAMES.forEach((n, i) => {
      const [p, x, y, z] = J[n];
      if (p) {
        const q = J[p];
        list[i].position.set(x - q[1], y - q[2], z - q[3]);
        this.bones[p].add(list[i]);
      } else list[i].position.set(x, y, z);
    });
    this.m = new THREE.SkinnedMesh(bodyGeo(look), mat);
    this.m.add(this.bones.hips);
    this.m.updateMatrixWorld(true);
    this.m.bind(new THREE.Skeleton(list));
    this.m.frustumCulled = false;
    this.m.castShadow = true;
    this.m.receiveShadow = true;
    this.g = new THREE.Group();
    this.g.add(this.m);
    scene.add(this.g);
    this.ph = Math.random() * 6;
    this.lean = 0;
    this.sw = 0;
  }
  look(l) {
    this.m.geometry = bodyGeo(l);
  }
  pose(anim, dt, speed = 0, pitch = 0, t = 0) {
    const b = this.bones,
      r = (n, x, z = 0, y = 0) => {
        const q = b[n].rotation,
          k = 1 - Math.exp(-14 * dt);
        q.x += (x - q.x) * k;
        q.y += (y - q.y) * k;
        q.z += (z - q.z) * k;
      };
    let hy = 0.92;
    const walk =
      anim === ANIM.WALK ||
      anim === ANIM.RUN ||
      ((anim === ANIM.CARRY || anim === ANIM.PUSH || anim === ANIM.CROUCH) && speed > 0.3);
    this.ph += dt * (walk ? 3.2 + speed * 1.7 : 0);
    const s = Math.sin(this.ph),
      c = Math.cos(this.ph),
      A = walk ? clamp(0.28 + speed * 0.11, 0, 0.95) : 0;
    r('head', clamp(-pitch, -0.7, 0.7) * 0.8);
    r('torso', walk ? -0.05 - speed * 0.015 : Math.sin(t * 1.6 + this.ph) * 0.012, 0, 0);
    if (anim === ANIM.SIT || anim === ANIM.DRIVE) {
      hy = 0.12;
      r('legL', 1.45, -0.1);
      r('legR', 1.45, 0.1);
      r('shinL', -1.1);
      r('shinR', -1.1);
      r('torso', 0.12);
      if (anim === ANIM.DRIVE) {
        r('armL', 1.05, 0.05);
        r('armR', 1.05, -0.05);
        r('foreL', 0.55);
        r('foreR', 0.55);
      } else {
        r('armL', 0.6, 0.1);
        r('armR', 0.6, -0.1);
        r('foreL', 0.7);
        r('foreR', 0.7);
      }
    } else if (anim === ANIM.SLEEP) {
      r('legL', 0);
      r('legR', 0);
      r('shinL', 0);
      r('shinR', 0);
      r('armL', 0.1, 0.1);
      r('armR', 0.1, -0.1);
      r('foreL', 0.2);
      r('foreR', 0.2);
    } else {
      r('legL', s * A);
      r('legR', -s * A);
      r('shinL', -Math.max(0, -c) * A * 1.5 - 0.03);
      r('shinR', -Math.max(0, c) * A * 1.5 - 0.03);
      if (anim === ANIM.CARRY || anim === ANIM.PUSH) {
        r('armL', 0.95, 0.08);
        r('armR', 0.95, -0.08);
        r('foreL', anim === ANIM.PUSH ? 0.25 : 0.7);
        r('foreR', anim === ANIM.PUSH ? 0.25 : 0.7);
      } else if (anim === ANIM.SWING) {
        const k = Math.sin((t * 9) % 6.28);
        r('armL', 1.5 + k, 0.3);
        r('armR', 1.5 + k, -0.3);
        r('foreL', 0.4);
        r('foreR', 0.4);
      } else if (anim === ANIM.FISH) {
        r('armR', 0.9, -0.1);
        r('foreR', 0.7);
        r('armL', 0.6, 0.25);
        r('foreL', 1.0);
      } else {
        r('armL', -s * A * 0.9, -0.07);
        r('armR', s * A * 0.9, 0.07);
        r('foreL', 0.18 + A * 0.5);
        r('foreR', 0.18 + A * 0.5);
      }
      if (anim === ANIM.AIR) {
        r('legL', 0.5);
        r('legR', -0.2);
        r('shinL', -0.8);
        r('shinR', -0.5);
      }
      if (anim === ANIM.CROUCH) {
        hy = 0.58;
        r('legL', 1.2 + s * A * 0.5);
        r('legR', 1.2 - s * A * 0.5);
        r('shinL', -1.9);
        r('shinR', -1.9);
        r('torso', -0.35);
      }
      if (walk) hy += Math.abs(c) * 0.025;
    }
    this.bones.hips.position.y = damp(this.bones.hips.position.y, hy, 16, dt);
  }
  hand(out) {
    return this.bones.foreR.getWorldPosition(out);
  }
  dispose() {
    this.scene.remove(this.g);
  }
}
export const lookOf = (c, seed = c) => {
  const R = rng(seed * 131 + 7);
  return {
    jacket: COLORS[c % 12],
    trousers: R.pick(['#4a5666', '#5a4a3a', '#3f4238', '#6a5f4a']),
    skin: R.pick(['#e6b896', '#d8a07c', '#b07a56', '#8a5a3e', '#f0c8a8']),
    hair: R.pick(['#5a3a22', '#2a221c', '#a8793c', '#8a8478', '#6a2f1c']),
    hat: R() > 0.55 ? R.pick(['#3f4a3a', '#7a2f24', '#4a4a50']) : null,
  };
};
const NPC = {
  clerk: ['#6a5a3a', '#e6dcc0'],
  hardware: ['#c9562a'],
  furniture: ['#6a5478'],
  garden: ['#3f7a4a'],
  fuel: ['#c8492e'],
  mechanic: ['#3f5a7a'],
  dealer: ['#b8452e'],
  len: ['#c9b25a'],
  scrap: ['#7a6a4a'],
  timber: ['#8a3f2a'],
};

/** Another player: follows the pose stream. */
export class Remote {
  constructor(game, pid, p) {
    this.game = game;
    this.pid = pid;
    this.track = new Track();
    this.body = new Person(game.scene, lookOf(p.c, pid.length + p.c * 3));
    this.pos = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.anim = 0;
    this.speed = 0;
    this.tag = document.createElement('div');
    this.tag.className = 'tag';
    this.tag.textContent = p.n;
    this.tag.style.setProperty('--c', COLORS[p.c]);
    game.ui.tags.append(this.tag);
    const b = game.ph;
    this.rb = b.world.createRigidBody(b.R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -50, 0));
    this.col = b.world.createCollider(
      b.R.ColliderDesc.capsule(0.5, 0.28).setCollisionGroups(((16 << 16) | 0xffef) >>> 0),
      this.rb,
    );
    this.seen = false;
    if (game.ses.S.players[pid]._pos) this.pos.set(...game.ses.S.players[pid]._pos);
  }
  sync(p) {
    this.body.look(lookOf(p.c, this.pid.length + p.c * 3));
    this.tag.textContent = p.n;
    this.tag.style.setProperty('--c', COLORS[p.c]);
  }
  update(dt, now, cam) {
    const g = this.game,
      p = g.ses.S.players[this.pid],
      c = g.ses.clocks.get(this.pid);
    if (!p) return;
    const car = p.car ? g.cars.get(p.car) : null;
    const r = c && this.track.at(c.at(now, 120));
    if (r) {
      this.seen = true;
      const [a, b, k] = r;
      const ox = this.pos.x,
        oz = this.pos.z;
      this.anim = b.anim;
      this.tool = b.tool;
      this.act = b;
      this.yaw = a.yaw + wrapPi(b.yaw - a.yaw) * Math.min(1, k);
      this.pitch = lerp(a.pitch, b.pitch, Math.min(1, k));
      if (!car) {
        this.pos.set(lerp(a.x, b.x, Math.min(1, k)), lerp(a.y, b.y, Math.min(1, k)), lerp(a.z, b.z, Math.min(1, k)));
        this.speed = damp(this.speed, dt > 0 ? Math.hypot(this.pos.x - ox, this.pos.z - oz) / dt : 0, 8, dt);
        if (this.speed > 30) this.speed = 0;
      }
    }
    const B = this.body;
    if (car) {
      const s = car.model.seats[p.seat],
        q = car.place(s.x, s.y - 0.02, s.z + 0.12);
      this.pos.set(q.x, q.y, q.z);
      B.g.position.copy(this.pos);
      B.g.quaternion.copy(car.quat);
      B.pose(p.seat === 0 ? ANIM.DRIVE : ANIM.SIT, dt, 0, this.pitch, g.time);
      this.rb.setNextKinematicTranslation({ x: 0, y: -50, z: 0 });
    } else {
      B.g.position.copy(this.pos);
      B.g.rotation.set(0, this.yaw, 0);
      B.pose(p.zz ? ANIM.SLEEP : this.anim, dt, this.speed, this.pitch, g.time);
      if (p.zz) {
        B.g.rotation.x = -Math.PI / 2;
        B.g.position.y += 0.35;
      }
      this.rb.setNextKinematicTranslation({ x: this.pos.x, y: this.pos.y + 0.8, z: this.pos.z });
    }
    const d = cam.position.distanceTo(this.pos);
    B.g.visible = this.seen && d < g.world.q.people + 30;
    B.m.castShadow = d < 30;
    const v = g._v.copy(this.pos);
    v.y += car ? 1.15 : p.zz ? 0.8 : 1.98;
    v.project(cam);
    const vis = this.seen && v.z < 1 && d < 60 && d > 0.6;
    this.tag.style.display = vis ? '' : 'none';
    if (vis) {
      this.tag.style.transform = `translate(-50%,-100%) translate(${((v.x * 0.5 + 0.5) * innerWidth).toFixed(1)}px,${((-v.y * 0.5 + 0.5) * innerHeight).toFixed(1)}px)`;
      this.tag.style.opacity = clamp(1.4 - d / 50, 0.25, 1);
    }
  }
  dispose() {
    this.body.dispose();
    this.tag.remove();
    this.game.ph.world.removeRigidBody(this.rb);
  }
}
/** Shopkeepers and people waiting for taxis. They mostly stand there. */
export class Npc {
  constructor(game, n) {
    this.game = game;
    const R = rng((n.role.length * 77 + n.x * 13) | 0);
    const l = lookOf(R.int(0, 11), R.int(0, 999));
    const o = NPC[n.role];
    if (o) {
      l.jacket = o[0];
    }
    this.b = new Person(game.scene, l);
    this.b.g.position.set(n.x, n.y, n.z);
    this.yaw = n.yaw + Math.PI;
    this.b.g.rotation.y = this.yaw;
    this.n = n;
    this.head = 0;
  }
  update(dt, cam, t) {
    const p = this.b.g.position,
      d = Math.hypot(p.x - cam.position.x, p.z - cam.position.z);
    this.b.g.visible = d < 45;
    if (d > 45) return;
    let y = 0,
      pt = 0;
    if (d < 7) {
      y = clamp(wrapPi(Math.atan2(p.x - cam.position.x, p.z - cam.position.z) - this.yaw), -1.1, 1.1);
      pt = clamp((cam.position.y - p.y - 1.6) / d, -0.4, 0.4);
    }
    this.head = damp(this.head, y, 5, dt);
    this.b.pose(this.n.anim ?? 0, dt, 0, pt, t);
    this.b.bones.head.rotation.y = this.head;
    if (this.n.wave) this.b.bones.armR.rotation.set(2.6 + Math.sin(t * 6) * 0.25, 0, -0.35);
  }
  dispose() {
    this.b.dispose();
  }
}
