// One car in the world: its model, hinges, wheels and gauges, plus either the real simulation (if this browser owns it)
// or an interpolated ghost (if somebody else does).
import * as THREE from 'three';
import { buildCar } from '../gfx/carmodel.js';
import { carGlass, carMaterial } from '../gfx/material.js';
import { CARS, PARTS } from '../data/cars.js';
import { Vehicle } from '../sim/vehicle.js';
import { RAPIER } from '../sim/physics.js';
import { Track } from '../net/pose.js';
import { clamp, damp, lerp, qInvRot, qRot, round, smooth } from '../core/math.js';
import { DIAL_TILT } from '../gfx/carmodel.js';
const IDLE = 900;

const cache = new Map();
export function carGeometry(model, color, ru) {
  const k = model + color + ru;
  let g = cache.get(k);
  if (!g) {
    if (cache.size > 40) {
      const [a] = cache.keys();
      cache.delete(a);
    }
    g = buildCar(CARS[model], color, { id: model, rusty: !!ru });
    cache.set(k, g);
  }
  return g;
}
export const DOOR = { hood: 4, trunk: 5 };
const WEAR_X = 4,
  FUEL_X = 8;
const M1 = new THREE.Matrix4(),
  M2 = new THREE.Matrix4(),
  M3 = new THREE.Matrix4();

export class CarUnit {
  constructor(game, id, o) {
    this.game = game;
    this.id = +id;
    this.o = o;
    this.spec = CARS[o.m];
    this.track = new Track();
    this.g = new THREE.Group();
    game.scene.add(this.g);
    this.pos = this.g.position;
    this.quat = this.g.quaternion;
    this.vel = { x: 0, y: 0, z: 0 };
    this.hinge = [];
    this.wh = [0.1, 0.1, 0.1, 0.1];
    this.spin = [0, 0, 0, 0];
    this.spinV = [0, 0, 0, 0];
    this.steer = 0;
    this.rpm = 0;
    this.load = 0;
    this.flags = 0;
    this.slip = 0;
    this.gear = 0;
    this.statT = Math.random();
    this.near = true;
    this.lights = 0;
    this.v = new Vehicle(game.ph, this.spec, o.p[0], o.p[1], o.p[2], { x: o.q[0], y: o.q[1], z: o.q[2], w: o.q[3] });
    this.v.colliders.forEach((c) => (c.userData = { car: this.id }));
    this.mode = '';
    this.setMode('sleep');
    this.sync();
    this.paint();
    this.tp = o.tp || 0;
    this.pos.set(...o.p);
    this.quat.set(...o.q);
  }
  // ---- looks
  paint() {
    const o = this.o,
      key = o.m + o.c + o.ru;
    if (key === this.look) return;
    this.look = key;
    this.g.clear();
    const M = (this.model = carGeometry(o.m, o.c, o.ru));
    this.mat ??= carMaterial();
    this.glassMat ??= carGlass();
    this.u = this.mat.userData.u;
    this.gu = this.glassMat.userData.u;
    this.u.uBox.value.set(M.box[0], M.box[1], M.box[2], 1);
    this.gu.uEmit.value = this.u.uEmit.value;
    this.parts = {};
    this.detail = new THREE.Group();
    this.g.add(this.detail);
    const add = (n, geo, mat, parent) => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = mat === this.mat && n !== 'interior' && n !== 'bay';
      m.receiveShadow = true;
      if (mat === this.glassMat) m.renderOrder = 6;
      parent.add(m);
      return m;
    };
    for (const n in M.parts) {
      if (n === 'wheel' || n === 'needle') continue;
      const p = M.parts[n],
        h = new THREE.Group();
      this.detail.add(h);
      if (p.geo) add(n, p.geo, this.mat, h);
      if (p.glass) add(n, p.glass, this.glassMat, h);
      if (p.hinge) h.matrixAutoUpdate = false;
      this.parts[n] = h;
    }
    this.hinges = [...M.doors.map((n) => [n, M.parts[n].idx]), ['hood', 4], ['trunk', 5]].map(([n, bit]) => ({
      n,
      bit,
      h: M.parts[n].hinge,
      g: this.parts[n],
      a: this.o.dm & (1 << bit) ? M.parts[n].hinge.max : 0,
      v: 0,
    }));
    this.parts.steer.position.set(...M.steer.p);
    this.parts.steer.rotation.set(-M.steer.tilt, 0, 0, 'YXZ');
    this.parts.gear.position.set(...M.gearPos);
    this.needles = M.needles.map((q) => {
      const h = new THREE.Mesh(M.parts.needle.geo, this.mat);
      h.position.set(...q.p);
      h.scale.setScalar(q.l);
      this.detail.add(h);
      return h;
    });
    this.wheels = [0, 1, 2, 3].map((i) => {
      const h = new THREE.Group(),
        m = add('w', M.parts.wheel.geo, this.mat, h);
      h.rotation.order = 'YXZ';
      this.detail.add(h);
      h.m = m;
      return h;
    });
    this.far = new THREE.Mesh(M.far, this.mat);
    this.far.castShadow = true;
    this.far.visible = false;
    this.g.add(this.far);
    this.mir = null;
    this.paintDirt();
  }
  paintDirt() {
    const o = this.o;
    this.u.uDirt.value = o.dirt * 0.95;
    this.gu.uDirt.value = o.dirt * 0.7;
    this.u.uDent.value.set(...o.dmg);
  }
  /** State changed on the host */
  sync(ch) {
    const o = this.o;
    if (this.look) this.paint();
    if (this.look) this.paintDirt();
    if (this.v) {
      this.v.wear = Object.fromEntries(Object.keys(PARTS).map((k) => [k, Math.max(0, o.w[k])]));
      this.v.damage = (o.dmg[0] + o.dmg[1] + o.dmg[2] + o.dmg[3]) / 4;
      if (!this.mine || !ch || ch.fuel !== undefined || ch.fv !== undefined) this.v.fuel = o.fuel;
    }
    if ((o.tp || 0) !== this.tp) {
      this.tp = o.tp || 0;
      if (this.v && !o.en) this.v.engine = false;
      this.teleport({ x: o.p[0], y: o.p[1], z: o.p[2] }, { x: o.q[0], y: o.q[1], z: o.q[2], w: o.q[3] });
      this.track.s.length = 0;
    }
    if (ch && !this.mine && this.mode === 'kin' && !this.track.s.length)
      this.teleport({ x: o.p[0], y: o.p[1], z: o.p[2] }, { x: o.q[0], y: o.q[1], z: o.q[2], w: o.q[3] });
  }
  teleport(p, q) {
    const b = this.v.body;
    b.setTranslation(p, true);
    b.setRotation(q, true);
    if (this.mode === 'dyn') {
      b.setLinvel({ x: 0, y: 0, z: 0 }, true);
      b.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
    this.v.prevV = null;
    this.pos.set(p.x, p.y, p.z);
    this.quat.set(q.x, q.y, q.z, q.w);
    this.wake();
  }
  // ---- ownership
  get driver() {
    return this.o.seats[0];
  }
  get mine() {
    const s = this.game.ses,
      o = this.o;
    return o.seats[0] ? o.seats[0] === s.pid : o.sim ? o.sim === s.pid : s.isHost;
  }
  get local() {
    return this.driver === this.game.ses.pid;
  }
  setMode(m) {
    if (this.mode === m) return;
    const T = RAPIER.RigidBodyType,
      b = this.v.body;
    this.mode = m;
    b.setBodyType({ dyn: T.Dynamic, kin: T.KinematicPositionBased, sleep: T.Fixed }[m], true);
    if (m === 'dyn') {
      this.v.prevV = null;
      this.v.still = 0;
      b.setLinvel(this.vel, true);
    }
  }
  wake() {
    this.v.still = 0;
    if (this.mine && this.mode === 'sleep') this.setMode('dyn');
  }
  place(x, y, z) {
    const p = qRot(this.quat, x, y, z);
    return { x: p.x + this.pos.x, y: p.y + this.pos.y, z: p.z + this.pos.z };
  }
  toLocal(x, y, z) {
    return qInvRot(this.quat, x - this.pos.x, y - this.pos.y, z - this.pos.z);
  }

  // ---- 60 Hz
  step(dt) {
    const o = this.o,
      v = this.v,
      mine = this.mine;
    if (!mine) {
      v.engine = !!o.en; // so that whoever takes the car over finds the engine as it was left
      if (this.mode === 'dyn') {
        this.track.s.length = 0;
      }
      if (this.track.s.length) this.setMode('kin');
      else if (this.mode === 'dyn') this.setMode('sleep');
      if (this.mode === 'kin') {
        v.body.setNextKinematicTranslation(this.pos);
        v.body.setNextKinematicRotation(this.quat);
      }
      return;
    }
    if (this.track.s.length) this.track.s.length = 0;
    if (this.mode === 'kin') this.setMode('dyn');
    const drv = !!o.seats[0];
    if (this.mode === 'sleep') {
      if (drv) this.wake();
      else {
        if (v.engine) this.idle(dt);
        return;
      }
    }
    if (!drv) {
      v.in.throttle = 0;
      v.in.brake = 0;
      v.in.steer = 0;
      v.in.hand = o.hb ? 1 : 0;
      v.cranking = false;
      if (v.gear !== 0 && v.s.gearbox !== 'auto' && (!o.hb || v.engine)) v.gear = 0; // left running, it idles in neutral
    }
    let kg = 0;
    for (const s of o.seats) if (s) kg += 78;
    kg -= drv ? 78 : 0;
    v.cargo = kg + this.game.cargoOf(this.id);
    v.step(dt, this.game.wet);
    if (v.impact) {
      this.crash(v.impact);
      v.impact = null;
    }
    const p = v.body.translation();
    if (p.y < this.game.T.height(p.x, p.z) - 4 || p.y < -30)
      this.teleport({ x: p.x, y: this.game.T.height(p.x, p.z) + 1, z: p.z }, this.quat);
    if (p.y < 3.4) {
      const lv = v.body.linvel();
      v.body.setLinvel({ x: lv.x * 0.96, y: lv.y * 0.97 + (p.y < 2.4 ? 0.1 : 0), z: lv.z * 0.96 }, true);
      if (p.y < 3.0 && v.engine) {
        v.engine = false;
        v.stalled = 'water';
      }
    }
    this.consume(dt);
    this.tellEngine();
    this.statT += dt;
    if (this.statT > 1) {
      this.statT = 0;
      this.report();
    }
    if (!drv && v.still > 1.2) {
      this.report(true);
      this.vel = { x: 0, y: 0, z: 0 };
      this.setMode('sleep');
    }
  }
  /** Parked with the engine running: no physics needed, but it still drinks. */
  idle(dt) {
    const v = this.v;
    v.fuel = Math.max(0, v.fuel - dt * 0.0009);
    if (v.fuel <= 0) v.engine = false;
    this.statT += dt;
    if (this.statT > 10 || !v.engine) {
      this.statT = 0;
      this.report();
    }
    this.tellEngine();
  }
  tellEngine() {
    const en = this.v.engine ? 1 : 0;
    if ((this.o.en || 0) === en) return;
    this.o.en = en;
    this.game.ses.act('carstat', { c: this.id, en });
  }
  consume(dt) {
    const v = this.v,
      s = this.spec,
      km = (Math.abs(v.vLong) * dt) / 1000,
      o = this.o;
    if (o.test) return;
    if (v.engine) {
      v.fuel = Math.max(0, v.fuel - (s.use / 100) * km * FUEL_X * (0.45 + 0.8 * Math.max(0, v.loadT)) - dt * 0.0009);
      const hard = 1 + 2.5 * smooth(s.red * 0.8, s.red, v.rpm);
      for (const k in PARTS)
        if (o.w[k] > 0) o.w[k] = Math.max(0, o.w[k] - ((km * WEAR_X) / PARTS[k].wear) * (k === 'oil' ? hard : 1));
      if (o.w.belt < 0.03 && o.w.battery > 0) o.w.battery = Math.max(0, o.w.battery - dt / 240);
      else if (o.w.battery >= 0 && o.w.battery < 0.12) o.w.battery += dt / 900;
    }
    this.dirtAcc =
      (this.dirtAcc || 0) + km * [0.012, 0.05, 0.11, 0.05, 0.05, 0, 0.01][v.wheels[2].surf] * (1 + this.game.wet * 1.4);
    if (this.dirtAcc > 0.01) {
      o.dirt = Math.min(1, o.dirt + this.dirtAcc);
      this.dirtAcc = 0;
      this.paintDirt();
    }
    o.odo += km;
    if (v.crankOn && o.w.battery > 0) o.w.battery = Math.max(0, o.w.battery - dt * 0.006);
  }
  report(final) {
    if (this.o.test && !final) return;
    const p = this.v.body.translation(),
      q = this.v.body.rotation(),
      o = this.o;
    this.game.ses.act('carstat', {
      c: this.id,
      p: [round(p.x, 3), round(p.y, 3), round(p.z, 3)],
      q: [round(q.x, 5), round(q.y, 5), round(q.z, 5), round(q.w, 5)],
      fuel: round(this.v.fuel, 2),
      dirt: round(o.dirt, 3),
      dmg: o.dmg.map((v) => round(v, 3)),
      w: Object.fromEntries(Object.entries(o.w).map(([k, v]) => [k, round(v, 4)])),
      odo: round(o.odo, 2),
    });
  }
  crash(h) {
    const o = this.o;
    if (h.m < 1.6) return;
    if (this.game.time - (this.lastHit || -9) < 0.12) return;
    this.lastHit = this.game.time;
    const a = clamp((h.m - 1.6) * 0.045, 0, 0.5);
    const d = [...o.dmg];
    if (Math.abs(h.z) > Math.abs(h.x)) d[h.z > 0 ? 0 : 1] = Math.min(1, d[h.z > 0 ? 0 : 1] + a);
    else d[h.x > 0 ? 2 : 3] = Math.min(1, d[h.x > 0 ? 2 : 3] + a);
    if (!o.sale || o.test) {
      o.dmg = d;
      if (h.z > 0 && h.m > 4) {
        if (o.w.coolant > 0) o.w.coolant = Math.max(0, o.w.coolant - a * 0.5);
      }
      this.v.damage = d.reduce((x, y) => x + y, 0) / 4;
    }
    this.paintDirt();
    this.game.audio?.crash(this.pos, h.m);
    if (this.local) this.game.me.shake(h.m * 0.02);
    if (h.m > 5)
      for (const k of this.hinges)
        if (Math.random() < 0.25 && !(o.dm & (1 << k.bit)) && (k.bit === 4 ? h.z > 0 : k.bit === 5 ? h.z < 0 : false))
          this.game.ses.act('cardoor', { c: this.id, b: k.bit });
    this.game.spill(this, h.m);
  }

  // ---- every frame
  update(dt, now, cam) {
    const o = this.o,
      v = this.v,
      game = this.game,
      mine = this.mine;
    const d = Math.hypot(this.pos.x - cam.position.x, this.pos.z - cam.position.z);
    const seen = d < game.world.q.far + 30;
    this.g.visible = seen;
    let ax = 0;
    if (mine) {
      const a = game.alpha,
        p = v.body.translation(),
        q = v.body.rotation();
      if (this.mode === 'dyn') {
        this.p0 ??= { ...p };
        this.p1 ??= { ...p };
        this.pos.set(lerp(this.p0.x, this.p1.x, a), lerp(this.p0.y, this.p1.y, a), lerp(this.p0.z, this.p1.z, a));
        if (this.q1)
          this.quat
            .set(this.q0.x, this.q0.y, this.q0.z, this.q0.w)
            .slerp(game._q.set(this.q1.x, this.q1.y, this.q1.z, this.q1.w), a);
        this.vel = v.body.linvel();
        ax = v.gLong;
      } else {
        this.pos.set(p.x, p.y, p.z);
        this.quat.set(q.x, q.y, q.z, q.w);
      }
      v.wheels.forEach((w, i) => {
        this.wh[i] = w.y;
        this.spinV[i] = w.w;
      });
      this.steer = v.steer;
      this.rpm = this.mode === 'dyn' ? v.rpm : v.engine ? IDLE : 0;
      this.load = v.throttle;
      this.slip = 0;
      if (this.mode === 'dyn')
        for (const w of v.wheels)
          if (w.onGround && v.speed + Math.abs(w.w * w.R) > 2) this.slip = Math.max(this.slip, Math.min(4, w.slip));
      this.surf = v.wheels[2].onGround ? v.wheels[2].surf : -1;
      this.gear = v.s.gearbox === 'auto' ? { P: -2, R: -1, N: 0, D: 1 }[v.gear] : v.gear;
      this.flags =
        (v.engine ? 1 : 0) |
        (v.in.brake > 0.05 && o.seats[0] ? 2 : 0) |
        (this.horn ? 4 : 0) |
        (this.gear === -1 && v.engine ? 8 : 0) |
        (v.crankOn ? 16 : 0) |
        (v.misfire > 0 ? 32 : 0);
    } else if (this.track.s.length) {
      const c = game.ses.clocks.get(this.from),
        t = c ? c.at(now, 120) : now,
        r = this.track.at(t);
      if (r) {
        const [a, b, k, ex] = r;
        const e = ex;
        this.pos.set(
          lerp(a.p.x, b.p.x, k) + a.v.x * e,
          lerp(a.p.y, b.p.y, k) + a.v.y * e,
          lerp(a.p.z, b.p.z, k) + a.v.z * e,
        );
        this.quat.set(a.q.x, a.q.y, a.q.z, a.q.w).slerp(game._q.set(b.q.x, b.q.y, b.q.z, b.q.w), clamp(k, 0, 1));
        this.vel = b.v;
        for (let i = 0; i < 4; i++) {
          this.wh[i] = lerp(a.wh[i], b.wh[i], k);
          this.spinV[i] = b.spin[i];
        }
        this.steer = lerp(a.steer, b.steer, k);
        this.rpm = lerp(a.rpm, b.rpm, k);
        this.load = b.load;
        this.flags = b.flags;
        this.slip = b.slip;
        this.gear = b.gear;
        this.surf = 0;
        const last = this.track.s[this.track.s.length - 1];
        if (!o.seats[0] && t - last.t > 1500) this.track.s.length = 0;
      }
    } else {
      this.pos.set(...o.p);
      this.quat.set(...o.q);
      this.rpm = o.en ? IDLE : 0;
      this.flags = o.en ? 1 : 0;
      this.slip = 0;
      for (let i = 0; i < 4; i++) {
        this.spinV[i] = 0;
        this.wh[i] = lerp(this.wh[i], this.v.attY[i] - this.v.trav + 0.0975, 0.2);
      }
      const p = this.v.body.translation();
      if (Math.hypot(p.x - o.p[0], p.z - o.p[2]) > 0.05) {
        this.v.body.setTranslation(this.pos, true);
        this.v.body.setRotation(this.quat, true);
      }
    }
    if (!seen) return;
    const speed = Math.hypot(this.vel.x, this.vel.z);
    this.speed = speed;
    // LOD: one merged mesh far away unless something hangs open
    const det = d < 42 * game.world.q.lod + (o.dm ? 25 : 0) || this.local;
    const near = this.local ? -3 : 0; // your own cabin covers a third of the screen: draw it first
    if (near !== this.order) {
      this.order = near;
      this.detail.traverse((m) => m.isMesh && !m.material.transparent && (m.renderOrder = near));
    }
    this.detail.visible = det;
    this.far.visible = !det;
    this.lightsUpdate(dt);
    if (!det) return;
    this.parts.interior.visible = this.parts.steer.visible = this.parts.gear.visible = d < 26;
    this.parts.taxi.visible = !!o.taxi;
    const hoodA = this.hinges[this.hinges.length - 2].a;
    for (const n of ['bay', 'battery', 'oil', 'coolant', 'plugs', 'belt'])
      this.parts[n].visible = hoodA > 0.03 && d < 26 && (n === 'bay' || o.w[n] >= 0);
    this.hinges.forEach((h) => {
      const open = !!(o.dm & (1 << h.bit)),
        max = h.h.max,
        was = h.a;
      let target = open ? max : 0,
        k = open ? 26 : 60;
      const door = h.bit < 4;
      if (open && door) {
        h.v += (-ax * 9 + (speed > 1 ? -Math.min(speed, 25) * 0.16 : 0)) * dt;
        k = speed > 1 ? 5 : 26;
      }
      if (open && h.bit === 4 && speed > 9) {
        h.v += Math.sin(game.time * 23) * 0.4;
      }
      h.v += (target - h.a) * k * dt;
      h.v *= Math.exp(-(open ? 4.2 : 7) * dt);
      h.a += h.v * dt;
      if (open) {
        if (h.a < 0.14) {
          h.a = 0.14;
          h.v = Math.abs(h.v) * 0.4;
        }
        if (h.a > max) {
          h.a = max;
          h.v *= -0.25;
        }
      } else if (h.a < 0.02) {
        h.a = 0;
        h.v = 0;
        if (was > 0.02) game.audio?.door(this.pos, h.bit, false);
      }
      if (h.a !== was || h.fresh !== false) {
        h.fresh = false;
        const p = h.h.p,
          a = h.a * h.h.sign;
        h.g.matrix.copy(
          M1.makeTranslation(p[0], p[1], p[2])
            .multiply(h.h.axis === 'y' ? M2.makeRotationY(a) : M2.makeRotationX(a))
            .multiply(M3.makeTranslation(-p[0], -p[1], -p[2])),
        );
        h.g.matrixWorldNeedsUpdate = true;
      }
    });
    this.wheels.forEach((w, i) => {
      const q = v.wheels[i];
      this.spin[i] = (this.spin[i] + this.spinV[i] * dt) % 6.28318;
      w.position.set(q.x, this.wh[i], q.z);
      w.rotation.y = i < 2 ? -this.steer : 0;
      w.rotation.x = -this.spin[i];
      w.m.rotation.y = q.x < 0 ? Math.PI : 0;
    });
    this.parts.steer.rotation.z = -this.steer * 5.2;
    const gp = { x: 0, z: 0 },
      n = this.gear;
    if (this.model.auto) gp.x = [0.32, 0.2, 0.08, -0.06][clamp(n + 2, 0, 3)];
    else if (n) {
      const col = n < 0 ? -1 : (n - 1) >> 1,
        row = n < 0 ? 1 : (n - 1) % 2;
      gp.x = (row ? 1 : -1) * 0.24;
      gp.z = -(col - 1) * 0.17;
    }
    const gr = this.parts.gear.rotation;
    gr.x = damp(gr.x, gp.x, 16, dt);
    gr.z = damp(gr.z, gp.z, 16, dt);
    if (this.local || d < 6) {
      const [sp, ta, fu] = this.needles,
        a = (t, max) => -(2.356 + clamp(t / max, 0, 1.03) * 4.712) + 0;
      const jit = this.flags & 1 ? Math.sin(game.time * 41) * 0.01 : 0;
      sp.rotation.set(-DIAL_TILT, 0, a(speed * 3.6, this.model.vmax));
      ta.rotation.set(-DIAL_TILT, 0, a(this.rpm / 1000, 8) + jit);
      fu.rotation.set(-DIAL_TILT, 0, -(3.5 + clamp((mine ? v.fuel : o.fuel) / this.spec.tank, 0, 1) * 2.42));
    }
  }
  /** after a physics step: remember both ends for smooth drawing */
  snap() {
    if (this.mode !== 'dyn') {
      this.p1 = this.q1 = null;
      return;
    }
    const p = this.v.body.translation(),
      q = this.v.body.rotation();
    this.p0 = this.p1 ?? { ...p };
    this.q0 = this.q1 ?? { ...q };
    this.p1 = { x: p.x, y: p.y, z: p.z };
    this.q1 = { x: q.x, y: q.y, z: q.z, w: q.w };
    if (Math.hypot(this.p1.x - this.p0.x, this.p1.z - this.p0.z) > 5) {
      this.p0 = this.p1;
      this.q0 = this.q1;
    }
  }
  lightsUpdate(dt) {
    const E = this.u.uEmit.value,
      on = this.o.li && this.o.w.battery > 0.01,
      L = (this.lights = damp(this.lights, on ? 1 : 0, 18, dt));
    E[0] = 0;
    E[1] = 1;
    E[4] = L * 2.4;
    E[5] = L * 1.0;
    E[6] = this.flags & 2 ? 2.2 : 0;
    E[7] = this.flags & 8 ? 1.6 : 0;
    E[8] = L * 0.85 + (this.flags & 1 ? 0.12 : 0);
    E[11] = this.o.taxi ? 0.25 + this.game.sky.night * 1.1 : 0;
    const lamps = this.game.lampAt(this.pos);
    this.u.uGlow.value = this.gu.uGlow.value = damp(this.u.uGlow.value, lamps, 6, dt);
  }
  dispose() {
    this.game.scene.remove(this.g);
    this.v.remove();
  }

  // ---- things to point at. Each: {x,y,z,r,label,use}
  spots(out, me) {
    const o = this.o,
      M = this.model,
      g = this.game,
      ses = g.ses,
      inside = me.car === this,
      H = this.hinges,
      hold = me.held,
      hd = hold?.d;
    const add = (l, r, label, use, extra) => {
      const p = this.place(l[0], l[1], l[2]);
      out.push({ x: p.x, y: p.y, z: p.z, r, label, use, car: this, ...extra });
    };
    for (const h of H) {
      const open = o.dm & (1 << h.bit),
        P = M.parts[h.n];
      let l = P.handle;
      if (open) {
        const a = h.a * h.h.sign,
          p = h.h.p,
          x = l[0] - p[0],
          y = l[1] - p[1],
          z = l[2] - p[2],
          c = Math.cos(a),
          s = Math.sin(a);
        l =
          h.h.axis === 'y'
            ? [p[0] + x * c + z * s, l[1], p[2] - x * s + z * c]
            : [l[0], p[1] + y * c - z * s, p[2] + y * s + z * c];
      }
      const nm =
        h.bit === 4 ? 'bonnet' : h.bit === 5 ? (this.spec.shape.style === 'pickup' ? 'tailgate' : 'boot') : 'door';
      if (inside && h.bit >= 4) continue;
      if (inside && h.bit !== me.seatDoor()) continue;
      const lp = inside ? [l[0] * 0.86, l[1] - 0.06, l[2]] : l;
      add(
        lp,
        inside ? 0.16 : h.bit >= 4 ? 0.34 : 0.3,
        `${open ? 'Close' : 'Open'} ${nm}`,
        () => ses.do('cardoor', { c: this.id, b: h.bit }),
        { door: h.bit, f: h.bit < 4 && !inside ? 'Get in' : null },
      );
    }
    if (inside) {
      if (me.seat === 0)
        add(M.ignition, 0.07, this.v.engine ? 'Turn off the engine' : 'Hold to turn the key', null, {
          hold: 'ignition',
        });
      if (me.seat < 2)
        add(M.radio, 0.11, ['Radio', 'Next station', 'Next station', 'Radio off'][o.rad || 0], () =>
          ses.do('cartune', { c: this.id }),
        );
      return;
    }
    if (o.dm & 16)
      for (const k in PARTS) {
        const s = M.slots[k],
          w = o.w[k],
          P = PARTS[k],
          pct = Math.round(Math.max(0, w) * 100);
        const part = { battery: 'battery', plugs: 'plugs', belt: 'belt', oil: 'oilcan', coolant: 'coolantcan' }[k];
        let label,
          use = null,
          cond = w < 0 ? 'missing' : `${pct}%`;
        if (hd === part) {
          label = P.tool
            ? w < 0
              ? `Fit ${P.name.toLowerCase()}`
              : `${P.name} ${cond}. Take the old one out first`
            : `Top up ${P.name.toLowerCase()} (${cond})`;
          if (!P.tool || w < 0)
            use = () =>
              ses.do('partin', { c: this.id }).then((r) => r.ok && g.audio.play(P.tool ? 'ratchet' : 'pour', this.pos));
        } else if (P.tool && w >= 0) {
          const tool = g.toolIn('spanner');
          if (tool) {
            const left = P.bolts * (tool.tier > 1 ? 1 : 3) - (this.undo?.k === k ? this.undo.n : 0);
            label = `${P.name} ${cond}. Undo bolts (${left})`;
            use = () => {
              if (this.undo?.k !== k) this.undo = { k, n: 0 };
              this.undo.n++;
              g.audio.play('ratchet', this.pos);
              me.swing(0.5);
              if (this.undo.n >= P.bolts * (tool.tier > 1 ? 1 : 3)) {
                this.undo = null;
                ses.do('partout', { c: this.id, k });
              }
            };
          } else label = `${P.name} ${cond}. Needs a spanner set`;
        } else label = `${P.name} ${cond}`;
        add(s.p, s.r, label, use);
      }
    if (hd === 'jerrycan' || g.nozzle)
      add(M.fuelCap, 0.34, `Fuel ${o.fuel.toFixed(1)} / ${this.spec.tank} l. Hold to pour`, null, { hold: 'fuel' });
    if (hd === 'taxisign') add([0, M.taxiY, -0.2], 0.6, 'Fit the taxi sign', () => ses.do('taxisign', { c: this.id }));
    else if (o.taxi && !hold)
      add([0, M.taxiY + 0.08, -(this.spec.shape.zWs - 0.35)], 0.25, 'Take off the taxi sign', () =>
        ses.do('taxisign', { c: this.id }),
      );
    if (hold && g.def(hold).tool === 'sponge')
      add([0, 0.8, 0], 1.5, `Scrub (${Math.round(o.dirt * 100)}% mud)`, null, { hold: 'scrub', far: true });
  }
}
