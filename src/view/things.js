// Loose items, furniture, house doors, fellable trees, long grass: everything that exists because the state says so.
import * as THREE from 'three';
import { Geo } from '../gfx/geo.js';
import { addModel, modelGeo } from '../gfx/models.js';
import { LF } from '../gfx/textures.js';
import { EMIT } from '../gfx/geo.js';
import { mats } from '../gfx/material.js';
import { bakeLamps } from '../world/site.js';
import { RAPIER, G, ALL, groups } from '../sim/physics.js';
import { FURN, itemKg, itemSize } from '../data/items.js';
import { PLOTS } from '../world/layout.js';
import { CELL, bits, lawnGrid } from '../game/jobs.js';
import { Track } from '../net/pose.js';
import { damp, hash2, lerp, round } from '../core/math.js';

export class ItemUnit {
  constructor(game, id, o) {
    this.game = game;
    this.id = +id;
    this.o = o;
    this.m = new THREE.Mesh(modelGeo(o.d, o.v), mats.dyn);
    this.m.castShadow = true;
    this.m.receiveShadow = true;
    this.size = itemSize(o);
    this.track = new Track();
    this.pos = new THREE.Vector3();
    this.loc = '';
    this.sync();
  }
  get mine() {
    const s = this.game.ses;
    return this.o.sim ? this.o.sim === s.pid : s.isHost;
  }
  sync(ch) {
    const o = this.o,
      g = this.game;
    if (o.l !== this.loc) {
      this.loc = o.l;
      this.m.removeFromParent();
      this.track.s.length = 0;
      if (o.l !== 'w') this.kill();
    }
    if (o.l === 'w') {
      if (this.m.parent !== g.scene) {
        g.scene.add(this.m);
      }
      if (!this.rb) this.make();
      const mine = this.mine;
      if (mine !== this.dyn) {
        this.dyn = mine;
        this.rb.setBodyType(mine ? RAPIER.RigidBodyType.Dynamic : RAPIER.RigidBodyType.KinematicPositionBased, true);
      }
      if (!ch || ch.p || ch.l)
        if (!mine || !this.moved || ch?.l) {
          this.rb.setTranslation({ x: o.p[0], y: o.p[1] + this.size[1] / 2, z: o.p[2] }, true);
          this.rb.setRotation({ x: o.q[0], y: o.q[1], z: o.q[2], w: o.q[3] }, true);
        }
      if (this.throwV && mine) {
        this.rb.setLinvel(this.throwV, true);
        this.rb.setAngvel({ x: 0, y: 1, z: 1 }, true);
        this.throwV = null;
      }
      this.moved = false;
    } else if (o.l === 'c') {
      const c = g.cars.get(o.car);
      if (c) {
        c.g.add(this.m);
        this.m.position.set(...o.p);
        this.m.quaternion.set(...o.q);
      }
    }
  }
  make() {
    const s = this.size,
      b = this.game.ph,
      o = this.o,
      d = RAPIER.RigidBodyDesc.dynamic().setLinearDamping(0.12).setAngularDamping(0.7);
    this.rb = b.world.createRigidBody(d);
    const round_ = ['scrap_tyre', 'scrap_barrel'].includes(o.d);
    const cd = round_
      ? RAPIER.ColliderDesc.cylinder(s[1] / 2, s[0] / 2)
      : RAPIER.ColliderDesc.cuboid(
          Math.max(0.02, s[0] / 2 - 0.005),
          Math.max(0.02, s[1] / 2 - 0.005),
          Math.max(0.02, s[2] / 2 - 0.005),
        );
    cd.setMass(Math.max(0.5, itemKg(o)))
      .setFriction(0.75)
      .setRestitution(0.12)
      .setCollisionGroups(groups(G.ITEM, ALL));
    this.col = b.world.createCollider(cd, this.rb);
    this.dyn = undefined;
  }
  kill() {
    if (this.rb) {
      this.game.ph.world.removeRigidBody(this.rb);
      this.rb = null;
      this.dyn = undefined;
    }
  }
  update(dt, now) {
    if (this.o.l !== 'w') return;
    const m = this.m,
      h = this.size[1] / 2;
    let p, q;
    if (!this.mine && this.track.s.length) {
      const c = this.game.ses.clocks.get(this.from),
        r = this.track.at(c ? c.at(now, 120) : now);
      const [a, b, k] = r;
      p = { x: lerp(a.p.x, b.p.x, k), y: lerp(a.p.y, b.p.y, k), z: lerp(a.p.z, b.p.z, k) };
      q = b.q;
      this.rb.setNextKinematicTranslation(p);
      this.rb.setNextKinematicRotation(q);
    } else {
      p = this.rb.translation();
      q = this.rb.rotation();
    }
    m.quaternion.set(q.x, q.y, q.z, q.w);
    const u = this.game._v.set(0, -h, 0).applyQuaternion(m.quaternion);
    m.position.set(p.x + u.x, p.y + u.y, p.z + u.z);
    this.pos.set(p.x, p.y, p.z);
    const d = Math.hypot(p.x - this.game.cam.position.x, p.z - this.game.cam.position.z);
    m.visible = d < 170;
    m.castShadow = d < 35;
    if (this.mine) {
      const aw = !this.rb.isSleeping();
      if (aw) {
        this.moved = true;
        if (p.y < this.game.T.height(p.x, p.z) - 3)
          this.rb.setTranslation({ x: p.x, y: this.game.T.height(p.x, p.z) + 1, z: p.z }, true);
        if (p.y < 3.6) this.rb.applyImpulse({ x: 0, y: this.rb.mass() * 0.17, z: 0 }, true);
      } else if (this.moved) {
        this.moved = false;
        this.game.rested.push([
          this.id,
          [round(m.position.x, 3), round(m.position.y, 3), round(m.position.z, 3)],
          [q.x, q.y, q.z, q.w].map((v) => round(v, 4)),
        ]);
      }
    }
  }
  dispose() {
    this.m.removeFromParent();
    this.kill();
  }
}

const TH = new THREE.Object3D();
/** A house: furniture is baked into one mesh together with its lamp light, so a full home costs two draw calls. */
export class HouseUnit {
  constructor(game, i) {
    this.game = game;
    this.i = i;
    this.P = PLOTS[i];
    this.room = game.world.rooms.find((r) => r.house === i);
    this.g = new THREE.Group();
    game.scene.add(this.g);
    this.cols = new Map();
    this.dirty = true;
    this.on = [];
    this.tvT = 0;
    this.sale = new THREE.Group();
    game.scene.add(this.sale);
    const D = game.world.D.doors.filter((d) => d.house === i);
    this.doors = D.map((d, b) => {
      const q = new Geo();
      if (d.up) {
        q.tex('garagedoor', d.col);
        q.box(0, 0, 0, d.w, d.h, 0.06, { fit: true });
      } else {
        q.tex('door', d.col);
        q.box(d.w / 2, 0, 0, d.w - 0.02, d.h - 0.02, 0.05, { fit: true });
        q.tex('chrome', '#d8c070');
        for (const s of [-1, 1]) q.box(d.w - 0.1, 1.0, s * 0.05, 0.12, 0.025, 0.04);
      }
      const m = new THREE.Mesh(q.build(), mats.dyn),
        h = new THREE.Group();
      h.position.set(d.x, d.y, d.z);
      h.rotation.y = d.yaw;
      if (d.up) {
        h.add(m);
      } else {
        h.add(m);
      }
      m.castShadow = true;
      m.receiveShadow = true;
      game.scene.add(h);
      const cx = d.up ? 0 : d.w / 2,
        c = Math.cos(d.yaw),
        s = Math.sin(d.yaw),
        col = game.ph.box(d.x + cx * c, d.y + d.h / 2, d.z - cx * s, d.w / 2, d.h / 2, 0.05, d.yaw);
      return { d, b, h, m, a: 0, col, x: d.x + cx * c, y: d.y + 1.05, z: d.z - cx * s };
    });
  }
  items() {
    const F = this.game.ses.S.furn,
      r = [];
    for (const id in F) if (F[id].h === this.i) r.push([id, F[id]]);
    return r;
  }
  worldOf(p) {
    const c = Math.cos(this.P.yaw),
      s = Math.sin(this.P.yaw);
    return { x: this.P.x + p[0] * c + p[2] * s, y: this.P.y + p[1], z: this.P.z - p[0] * s + p[2] * c };
  }
  localOf(x, y, z) {
    const c = Math.cos(this.P.yaw),
      s = Math.sin(this.P.yaw),
      dx = x - this.P.x,
      dz = z - this.P.z;
    return [dx * c - dz * s, y - this.P.y, dx * s + dz * c];
  }
  rebuild() {
    this.dirty = false;
    const g = new Geo(),
      H = this.game.ses.S.houses[this.i],
      lamps = H.li ? this.room.lamps.map((l) => [...l]) : [],
      P = this.P,
      hide = this.game.me.moving;
    this.on = [];
    for (const c of this.cols.values()) this.game.ph.world.removeCollider(c, true);
    this.cols.clear();
    this.list = [];
    for (const [id, f] of this.items()) {
      const D = FURN[f.d],
        w = this.worldOf(f.p),
        r = P.yaw + f.r;
      this.list.push({ id, f, D, w, r });
      if (+id === hide) continue;
      const inside = this.isInside(f.p);
      g.push();
      g.move(w.x, w.y, w.z);
      g.rot(0, r, 0);
      g.sky0 = inside ? 0.42 : 1;
      const s0 = g.count;
      addModel(g, f.d === 'fridge' && f.on ? 'fridge_open' : f.d);
      if (!f.on)
        for (let i = s0; i < g.count; i++) {
          const e = g.m[i * 4 + 1];
          if (e === EMIT.LAMP || e === EMIT.TV) g.m[i * 4 + 1] = 0;
        }
      g.pop();
      g.sky0 = 1;
      if (f.on) {
        this.on.push({ id, f, D, w });
        if (D.f === 'fridge') lamps.push([w.x + Math.sin(r) * 0.4, w.y + 0.9, w.z + Math.cos(r) * 0.4, 2.6, 0.5]);
        if (D.lh) lamps.push([w.x, w.y + D.lh, w.z, D.f === 'lamp' ? 6.5 : 5, D.f === 'lamp' ? 0.85 : 0.7]);
        if (D.f === 'tv') lamps.push([w.x + Math.sin(r) * 0.7, w.y + 0.4, w.z + Math.cos(r) * 0.7, 3.2, 0.45]);
      }
      if (!D.flat && !D.wall && D.size[1] > 0.12) {
        const s = D.size;
        this.cols.set(
          id,
          this.game.ph.box(
            w.x,
            w.y + s[1] / 2,
            w.z,
            (s[0] / 2) * (f.d === 'parasol' || f.d === 'appletree' ? 0.06 : 0.94),
            s[1] / 2,
            (s[2] / 2) * (f.d === 'parasol' || f.d === 'appletree' ? 0.06 : 0.94),
            r,
          ),
        );
      }
    }
    bakeLamps(g, lamps, 230);
    this.g.clear();
    if (g.count) {
      const m = new THREE.Mesh(g.build(), mats.house);
      m.castShadow = true;
      m.receiveShadow = true;
      this.g.add(m);
    }
    const R = this.room.geo;
    for (let i = 0; i < R.count; i++) R.m[i * 4 + 3] = 0;
    bakeLamps(R, lamps, 230);
    const A = this.room.mesh.geometry.attributes.aMat;
    A.array.set(R.m);
    A.needsUpdate = true;
    this.win = H.li;
    this.sale.clear();
    if (!H.o) {
      const s = this.worldOf([-4, 0, 19.2]),
        q = new Geo();
      q.push();
      q.move(s.x, s.y, s.z);
      q.rot(0, P.yaw, 0);
      q.tex('planks', '#e4dcc4');
      q.box(-0.5, 0, 0, 0.07, 1.4, 0.07);
      q.box(0.5, 0, 0, 0.07, 1.4, 0.07);
      q.tex('planks', '#c9b37a');
      q.box(0, 0.75, 0, 1.2, 0.6, 0.05);
      q.pop();
      this.sale.add(new THREE.Mesh(q.build(), mats.dyn));
      this.boards();
    }
  }
  boards() {
    // an empty house has boarded windows
    const q = new Geo(),
      P = this.P;
    q.push();
    q.move(P.x, P.y, P.z);
    q.rot(0, P.yaw, 0);
    const H = { x: -3.4, z: 7.5, y: 0.35 };
    for (const [x, w, y, h] of [
      [-3.15, 1.8, 0.85, 1.3],
      [2.95, 1.6, 1.0, 1.15],
    ])
      for (let i = 0; i < 4; i++) {
        q.push();
        q.move(H.x + x, H.y + y + 0.02 + (i * h) / 4, H.z + 4.2 + 0.14);
        q.rot(0, 0, (hash2(i, this.i * 7 + x) - 0.5) * 0.12);
        q.tex('vplanks', '#a89878');
        q.box(0, 0, 0, w, h / 4 - 0.03, 0.03);
        q.pop();
      }
    q.pop();
    this.sale.add(new THREE.Mesh(q.build(), mats.world));
  }
  isInside(p) {
    return (
      (Math.abs(p[0] + 3.4) < 5 && Math.abs(p[2] - 7.5) < 4.2) ||
      (Math.abs(p[0] - 8.6) < 2.3 && Math.abs(p[2] - 8.2) < 3.4)
    );
  }
  update(dt, cam) {
    const d = Math.hypot(this.P.x - cam.position.x, this.P.z - cam.position.z);
    this.near = d < 60;
    this.g.visible = d < 75;
    if (this.dirty && d < 90) this.rebuild();
    const dr = this.game.ses.S.houses[this.i].dr;
    for (const q of this.doors) {
      const open = !!(dr & (1 << q.b)),
        t = open ? 1 : 0;
      if (Math.abs(q.a - t) > 0.001) {
        q.a = damp(q.a, t, 7, dt);
        if (Math.abs(q.a - t) < 0.01) {
          q.a = t;
          if (!open) this.game.audio?.play('thud', q);
        }
        if (q.d.up) {
          q.m.position.y = q.a * (q.d.h - 0.15);
          q.m.rotation.x = 0;
          q.m.position.z = -q.a * 0.25;
        } else q.m.rotation.y = q.a * 1.75;
        q.col.setSensor(q.a > 0.25);
      }
    }
  }
}

/** Trees the timber yard has marked. */
export class ChopTree {
  constructor(game, i, o) {
    this.game = game;
    this.i = i;
    this.o = o;
    this.e = game.env.chop[i];
    this.g = new THREE.Group();
    this.g.position.set(this.e.x, this.e.y - 0.1, this.e.z);
    game.scene.add(this.g);
    this.fall = o.st ? 1 : 0;
    this.shape();
    this.col = game.ph.cylinder(this.e.x, this.e.y + 1.8, this.e.z, 2, 0.24);
    this.wob = 0;
    this.sync();
  }
  shape() {
    const g = new Geo();
    g.s.tex = LF.tbirch;
    g.s.tm = 1;
    g.s.col = [235, 235, 235];
    g.cyl(0, 0.45, 0, 0.17, 0.06, 7.2, 7, 2);
    g.s.col = [255, 255, 255];
    for (let i = 0; i < 12; i++) {
      const a = i * 2.4,
        r = 0.5 + hash2(i, 3),
        y = 3.6 + i * 0.36;
      g.push();
      g.move(Math.cos(a) * r, y, Math.sin(a) * r);
      g.rot((hash2(i, 9) - 0.5) * 0.7, a, 0);
      g.s.tex = LF.leaves;
      g.s.emit = 0;
      const k = g.count;
      for (const [x, yy, u, v] of [
        [-1.3, -1.2, 0, 1],
        [1.3, -1.2, 1, 1],
        [1.3, 1.2, 1, 0],
        [-1.3, 1.2, 0, 0],
      ])
        g.vert(x, yy, 0, x * 0.3, 0.8, 0.4, u, v);
      g.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
      g.pop();
    }
    this.top = new THREE.Mesh(g.build(), mats.leafStill);
    this.top.castShadow = true;
    this.top.customDepthMaterial = mats.leafDepth;
    const st = new Geo();
    st.tex('birch');
    st.cyl(0, -0.2, 0, 0.2, 0.17, 0.66, 8, 1, { cap: 'endgrain' });
    this.stump = new THREE.Mesh(st.build(), mats.dyn);
    this.stump.castShadow = true;
    const mk = new Geo();
    mk.tex('white', '#d8482a', { gloss: 0.1 });
    mk.cyl(0, 1.3, 0, 0.172, 0.17, 0.1, 8, 0);
    this.mark = new THREE.Mesh(mk.build(), mats.dyn);
    const lg = new Geo();
    for (let i = 0; i < 4; i++) {
      lg.tex('birch');
      lg.push();
      lg.move(0, 0.16, 0.7 + i * 1.5);
      lg.rot(Math.PI / 2, 0, 0);
      lg.cyl(0, 0, 0, 0.155 - i * 0.014, 0.142 - i * 0.014, 1.46, 8, 3, { cap: 'endgrain' });
      lg.pop();
    }
    this.log = new THREE.Mesh(lg.build(), mats.dyn);
    this.log.castShadow = true;
    this.piv = new THREE.Group();
    this.piv.add(this.top, this.mark);
    this.g.add(this.piv, this.stump, this.log);
  }
  sync() {
    const o = this.o;
    if (o.st === 0) {
      this.fall = 0;
      this.fv = 0;
    }
    if (o.st === 1 && this.fall === 0) {
      this.fall = 0.001;
      this.fv = 0.12;
    }
    this.col.setSensor(o.st !== 0);
    this.log.visible = o.st === 1 && this.fall >= 1;
    this.log.rotation.y = o.dir;
    const n = this.log.geometry.index.count / 4;
    this.log.geometry.setDrawRange((4 - o.seg) * n, o.seg * n);
    this.piv.visible = o.st === 0 || (o.st === 1 && this.fall < 1);
    this.log.position.y = 0;
    this.slope = 0;
    if (o.st === 1) {
      const e = this.e,
        x = e.x + Math.sin(o.dir) * 5,
        z = e.z + Math.cos(o.dir) * 5;
      this.slope = -Math.atan2(this.game.T.height(x, z) - e.y, 5);
      this.log.rotation.order = 'YXZ';
      this.log.rotation.x = this.slope;
    }
  }
  hit() {
    this.wob = 1;
  }
  update(dt) {
    this.wob = damp(this.wob, 0, 6, dt);
    const o = this.o;
    if (o.st === 1 && this.fall < 1) {
      this.fv += dt * (0.25 + this.fall * 5.5);
      this.fall = Math.min(1, this.fall + this.fv * dt);
      if (this.fall >= 1) {
        this.sync();
        this.game.audio?.play('treehit', this.e);
        this.game.puff(
          this.e.x + Math.sin(o.dir) * 4,
          this.e.y + 0.4,
          this.e.z + Math.cos(o.dir) * 4,
          14,
          [0.5, 0.55, 0.3],
        );
      }
    }
    this.piv.rotation.order = 'YXZ';
    this.piv.rotation.y = o.st ? o.dir : 0;
    this.piv.rotation.x = o.st ? this.fall * (Math.PI / 2) : Math.sin(this.game.time * 30) * 0.012 * this.wob;
    this.piv.position.y = o.st ? this.fall * 0.1 : 0;
  }
  dispose() {
    this.game.scene.remove(this.g);
  }
}

/** Long grass on a lawn that needs mowing. One tuft per grid cell, removed as the mower passes. */
export class Lawn {
  constructor(game, j) {
    this.game = game;
    this.j = j;
    this.L = game.env.lawns.find((l) => l.id === j.lawn);
    const { nx, nz } = lawnGrid(this.L);
    this.nx = nx;
    this.nz = nz;
    const g = new Geo();
    for (const a of [0.3, 1.87]) {
      g.push();
      g.rot(0, a, 0);
      g.s.tex = LF.tall;
      g.s.emit = 110;
      const k = g.count;
      for (const [x, y, u, v] of [
        [-0.42, 0, 0, 1],
        [0.42, 0, 1, 1],
        [0.42, 0.62, 1, 0],
        [-0.42, 0.62, 0, 0],
      ])
        g.vert(x, y, 0, 0, 1, 0, u, v, y ? 1.1 : 0.72);
      g.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
      g.pop();
    }
    this.m = new THREE.InstancedMesh(g.build(), mats.leaf, nx * nz);
    this.m.receiveShadow = true;
    this.m.frustumCulled = false;
    this.cut = '';
    game.scene.add(this.m);
    this.sync();
  }
  cell(x, z) {
    const i = Math.floor((x - this.L.x + this.L.w / 2) / CELL),
      j = Math.floor((z - this.L.z + this.L.d / 2) / CELL);
    return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? -1 : j * this.nx + i;
  }
  sync() {
    const c = this.j.cut;
    if (c === this.cut) return;
    const L = this.L,
      first = !this.cut;
    for (let k = 0; k < this.nx * this.nz; k++) {
      const cut = bits.get(c, k);
      if (!first && cut === bits.get(this.cut, k)) continue;
      const x = L.x - L.w / 2 + ((k % this.nx) + 0.5) * CELL + (hash2(k, 1) - 0.5) * 0.3,
        z = L.z - L.d / 2 + (Math.floor(k / this.nx) + 0.5) * CELL + (hash2(k, 2) - 0.5) * 0.3;
      TH.position.set(x, L.y - 0.02, z);
      TH.rotation.y = hash2(k, 3) * 6;
      const s = 0.75 + hash2(k, 4) * 0.5;
      TH.scale.set(1, cut ? 0.1 : s, 1);
      TH.updateMatrix();
      this.m.setMatrixAt(k, TH.matrix);
    }
    this.m.instanceMatrix.needsUpdate = true;
    this.cut = c;
  }
  local(k) {
    return bits.get(this.cut, k);
  }
  update(cam) {
    this.m.visible = Math.hypot(this.L.x - cam.position.x, this.L.z - cam.position.z) < 130;
  }
  dispose() {
    this.game.scene.remove(this.m);
    this.m.dispose();
  }
}
