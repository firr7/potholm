// The local player: walking, looking, riding, carrying and placing things.
import * as THREE from 'three';
import { RAPIER, G, ALL, groups } from '../sim/physics.js';
import { ANIM } from '../view/people.js';
import { modelGeo } from '../gfx/models.js';
import { mats } from '../gfx/material.js';
import { FURN, ITEMS, itemKg, itemSize } from '../data/items.js';
import { WATER_Y } from '../world/layout.js';
import { settings } from '../core/store.js';
import { clamp, damp, lerp, qYaw, round, wrapPi, yawOf } from '../core/math.js';
import { Tools } from './tools.js';

const _a = new THREE.Vector3(),
  _b = new THREE.Vector3(),
  _c = new THREE.Vector3(),
  _d = new THREE.Vector3(),
  _q2 = new THREE.Quaternion(),
  _q = new THREE.Quaternion(),
  _e = new THREE.Euler(0, 0, 0, 'YXZ');
const ORIENT = [
  [0, 0],
  [1, 0],
  [0, 1],
  [1, 1],
]; // yaw quarter turns, stood on end

export class Me {
  constructor(game) {
    this.game = game;
    this.pos = new THREE.Vector3(0, 30, 0);
    this.p0 = new THREE.Vector3();
    this.vel = { x: 0, y: 0, z: 0 };
    this.yaw = 0;
    this.pitch = 0;
    this.car = null;
    this.seat = 0;
    this.lookY = 0;
    this.lookP = -0.1;
    this.eye = 1.62;
    this.ground = true;
    this.anim = 0;
    this.bob = 0;
    this.held = null;
    this.heldId = 0;
    this.orient = 0;
    this.shk = 0;
    this.moving = 0;
    this.ghostR = 0;
    this.stepD = 0;
    const w = game.ph.world;
    this.rb = w.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 30, 0));
    this.col = w.createCollider(
      RAPIER.ColliderDesc.capsule(0.52, 0.28).setTranslation(0, 0.82, 0).setCollisionGroups(groups(G.PLAYER, ALL)),
      this.rb,
    );
    this.kc = w.createCharacterController(0.02);
    this.kc.enableAutostep(0.42, 0.15, false);
    this.kc.enableSnapToGround(0.35);
    this.kc.setMaxSlopeClimbAngle(0.95);
    this.kc.setMinSlopeSlideAngle(1.0);
    this.kc.setSlideEnabled(true);
    this.view = new THREE.Group();
    game.cam.add(this.view);
    this.tools = new Tools(this);
    this.ghost = new THREE.Mesh(
      modelGeo('stool'),
      new THREE.MeshBasicMaterial({ color: '#a8e0a0', transparent: true, opacity: 0.45, depthWrite: false }),
    );
    this.ghost.visible = false;
    game.scene.add(this.ghost);
    this.swingT = 0;
  }
  spawn(x, y, z, yaw) {
    this.pos.set(x, y, z);
    this.p0.copy(this.pos);
    this.yaw = yaw ?? this.yaw;
    this.vel.y = 0;
    this.rb.setTranslation(this.pos, true);
  }
  /** The host changed something about us */
  sync() {
    const p = this.game.ses.self,
      g = this.game;
    if (!p) return;
    const c = p.car ? g.cars.get(p.car) : null;
    if (c !== this.car || p.seat !== this.seat) {
      if (this.car && !c) this.stepOut(this.car, this.seat);
      const was = this.car;
      this.car = c;
      this.seat = p.seat;
      if (c) {
        this.lookY = 0;
        this.lookP = -0.1;
        this.col.setEnabled(false);
        if (this.seat === 0) {
          c.wake();
          c.v.in.hand = 0;
          if (c.v.s.gearbox === 'auto' && c.v.gear !== 'P' && !c.v.engine) c.v.gear = 'P';
          if (c.o.test === null && c.o.sale)
            g.ui.toast(
              'This one is for sale. Ask for a test drive at the desk, or press ' + g.key('use') + ' on the price tag.',
            );
          g.ui.carHelp(c);
        }
      } else if (was) {
        this.col.setEnabled(true);
      }
    }
    if (p.hold !== this.heldId || (p.hold && !this.held)) {
      this.heldId = p.hold;
      this.held = p.hold ? g.ses.S.items[p.hold] : null;
      this.view.clear();
      this.orient = 0;
      if (this.held) {
        const m = (this.vm = new THREE.Mesh(modelGeo(this.held.d, this.held.v), mats.dyn));
        m.receiveShadow = false;
        const t = ITEMS[this.held.d];
        if (t.tool !== 'mower') this.view.add(m);
        else {
          this.mower ??= new THREE.Mesh(undefined, mats.dyn);
          this.mower.geometry = m.geometry;
          this.mower.castShadow = true;
          g.scene.add(this.mower);
        }
      } else this.vm = null;
      if (this.mower && ITEMS[this.held?.d]?.tool !== 'mower') this.mower.removeFromParent();
      this.tools.reset();
      this.view.position.y = -0.4;
    }
  }
  stepOut(c, seat) {
    const s = c.model.seats[seat] ?? c.model.seats[0],
      side = s.x < 0 ? -1 : 1,
      w = c.spec.shape.hw;
    let best = null;
    for (const [x, z] of [
      [side * (w + 0.62), s.z - 0.1],
      [-side * (w + 0.62), s.z - 0.1],
      [0, c.model.box[2] + 0.8],
    ]) {
      const p = c.place(x, 0.9, z),
        o = c.place(0, 1.0, s.z);
      const hit = this.game.ph.cast(o.x, o.y, o.z, p.x - o.x, p.y - o.y, p.z - o.z, 1, G.STATIC, c.v.body);
      if (!hit) {
        best = p;
        break;
      }
    }
    best ??= c.place(0, c.spec.shape.roof + 0.3, 0);
    const y = Math.max(this.game.floorAt(best.x, best.y + 0.6, best.z), this.game.T.height(best.x, best.z));
    this.yaw = yawOf(c.quat) + this.lookY;
    this.pitch = this.lookP;
    this.spawn(best.x, y + 0.05, best.z);
    if (seat === 0) {
      c.v.in.throttle = c.v.in.steer = c.v.in.brake = 0;
      c.o.hb = 1;
      if (c.v.s.gearbox === 'auto') c.v.gear = 'P';
      this.game.ses.act('carstat', { c: c.id, hb: 1 });
    }
  }
  shake(v) {
    this.shk = Math.min(1, this.shk + v);
  }
  swing(v = 1) {
    this.swingT = v;
  }
  seatDoor() {
    return this.seat === 4 ? -1 : this.car.model.doors.length > 2 ? this.seat : this.seat % 2;
  }
  get kg() {
    return this.held ? itemKg(this.held) : 0;
  }

  step(dt, inp) {
    this.p0.copy(this.pos);
    if (this.car) {
      const e = this.eyeSeat();
      this.pos.set(e.x, e.y - 1.2, e.z);
      this.p0.copy(this.pos);
      this.rb.setTranslation({ x: 0, y: -60, z: 0 }, true);
      if (this.seat === 0) this.drive(dt, inp);
      this.anim = this.seat === 0 ? ANIM.DRIVE : ANIM.SIT;
      return;
    }
    const g = this.game,
      z = g.ses.self?.zz,
      busy = this.tools.busy;
    const fx = (inp.is('right') ? 1 : 0) - (inp.is('left') ? 1 : 0),
      fz = (inp.is('fwd') ? 1 : 0) - (inp.is('back') ? 1 : 0);
    let len = Math.hypot(fx, fz) || 1;
    const deep = this.pos.y < WATER_Y - 0.5;
    this.crouch = inp.is('crouch') && !deep;
    let sp = this.crouch ? 1.5 : inp.is('run') && fz > 0 && this.kg < 20 ? 5.7 : 3.3;
    sp /= 1 + Math.max(0, this.kg - 4) / 34;
    if (deep) sp *= 0.55;
    sp = this.tools.speed(sp, fz);
    if (busy === 'fight' || z) sp = 0;
    const fw = this.tools.pull ?? fz;
    if (this.tools.pull) len = Math.hypot(fx, fw) || 1;
    const s = Math.sin(this.yaw),
      c = Math.cos(this.yaw),
      tx = ((c * fx - s * fw) / len) * sp,
      tz = ((-s * fx - c * fw) / len) * sp,
      k = this.ground || deep ? 14 : 3;
    const mv = fx || fw;
    this.vel.x = damp(this.vel.x, mv ? tx : 0, k, dt);
    this.vel.z = damp(this.vel.z, mv ? tz : 0, k, dt);
    if (deep) {
      this.vel.y = damp(this.vel.y, this.pos.y < WATER_Y - 1.25 ? 1.2 : inp.is('jump') ? 1.0 : -0.1, 5, dt);
      this.ground = false;
    } else {
      this.vel.y -= 14 * dt;
      if (inp.is('jump') && this.ground && !z) {
        this.vel.y = 4.9;
        this.ground = false;
      }
      if (this.vel.y < -40) this.vel.y = -40;
    }
    const go = (y) => {
      this.kc.computeColliderMovement(
        this.col,
        { x: this.vel.x * dt, y, z: this.vel.z * dt },
        RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
        groups(ALL, G.GROUND | G.STATIC | G.CAR | G.FURN),
      );
      return this.kc.computedMovement();
    };
    let m = go(this.vel.y * dt);
    const was = this.ground;
    this.ground = this.kc.computedGrounded();
    // Now and then Rapier answers "no movement" for one step on a flat floor, because we also press down on it.
    // Felt as stutter. Ask again without pressing down; at a real wall the answer stays the same.
    const want = Math.hypot(this.vel.x, this.vel.z) * dt;
    if (this.ground && this.vel.y <= 0 && want > 0.004 && Math.hypot(m.x, m.z) < want * 0.5) {
      const h = Math.hypot(m.x, m.z),
        n = go(0);
      if (Math.hypot(n.x, n.z) > h * 1.2 + 0.001) m = n;
    }
    // a kerb or doorstep: lift the feet a little so it does not brake us
    if (this.ground && this.vel.y <= 0 && want > 0.004 && m.y > 0.003 && Math.hypot(m.x, m.z) < want * 0.93) {
      const h = Math.hypot(m.x, m.z),
        n = go(0.045);
      if (Math.hypot(n.x, n.z) > h * 1.05) m = n;
    }
    if (this.ground && this.vel.y < 0) {
      if (!was && this.vel.y < -4) {
        g.audio?.step(this.surf(), 1);
        this.view.position.y -= 0.05;
      }
      this.vel.y = -1;
    }
    if (m.y < this.vel.y * dt - 0.001 && this.vel.y > 0) this.vel.y = 0;
    this.pos.x += m.x;
    this.pos.y += m.y;
    this.pos.z += m.z;
    const th = g.T.height(this.pos.x, this.pos.z);
    if (this.pos.y < th - 0.6) this.pos.y = th + 0.05;
    this.rb.setTranslation(this.pos, true);
    const v = Math.hypot(m.x, m.z) / dt;
    this.speed = v;
    if (this.ground && v > 0.5) {
      this.stepD += v * dt;
      const L = this.crouch ? 0.6 : v > 4.4 ? 1.35 : 0.85;
      if (this.stepD > L) {
        this.stepD = 0;
        g.audio?.step(this.surf(), v > 4.4 ? 0.8 : 0.45);
      }
    }
    if (deep && v > 0.5 && Math.random() < dt * 1.5) g.audio?.play('splash', this.pos, 0.3);
    const t = this.held && ITEMS[this.held.d].tool;
    this.anim =
      busy === 'swing'
        ? ANIM.SWING
        : t === 'mower'
          ? ANIM.PUSH
          : this.tools.fishing
            ? ANIM.FISH
            : this.crouch
              ? ANIM.CROUCH
              : !this.ground
                ? ANIM.AIR
                : this.held && !t
                  ? ANIM.CARRY
                  : v > 4.4
                    ? ANIM.RUN
                    : v > 0.3
                      ? ANIM.WALK
                      : ANIM.STAND;
  }
  surf() {
    const o = this.game.T.ground(this.pos.x, this.pos.z, {});
    if (this.pos.y > o.y + 0.03) return 5;
    return o.surf;
  }
  drive(dt, inp) {
    const c = this.car,
      v = c.v,
      I = v.in,
      g = this.game;
    if (!c.local) return;
    const id = g.ses.pid,
      may = c.o.sale ? c.o.test?.pid === id : c.o.o === id || !!c.o.lend[id]; // the owner has the key, or lends it
    I.throttle = inp.is('fwd') && may ? 1 : 0;
    I.brake = inp.is('back') ? 1 : 0;
    I.steer = (inp.is('right') ? 1 : 0) - (inp.is('left') ? 1 : 0);
    I.hand = inp.is('jump') ? 1 : 0;
    c.o.hb = 0;
    if (inp.is('ignition') || g.holdIgn) {
      if (!this.keyDown) {
        this.keyDown = true;
        if (v.engine) {
          v.key(true);
          v.key(false);
          g.audio.play('click', c.pos);
        } else if (!may)
          g.ui.toast(
            c.o.sale
              ? 'It is not yours. Ask for a test drive first.'
              : `No key in it. ${g.ses.S.players[c.o.o]?.n ?? 'The owner'} can lend you the car in the Party panel.`,
          );
        else {
          v.stalled = null;
          v.key(true);
          if (c.o.w.battery < 0) g.ui.toast('Click. There is no battery in it.');
          else if (c.o.w.battery < 0.03) g.ui.toast('Click, click. The battery is flat.');
          else if (v.fuel <= 0) g.ui.toast('It turns over, but the tank is empty.');
        }
      }
    } else if (this.keyDown) {
      this.keyDown = false;
      v.key(false);
    }
    if (v.stalled) {
      g.ui.toast(
        {
          fuel: 'Out of petrol. A jerrycan would be nice right now.',
          heat: 'It boiled over. Let it cool, then add coolant.',
          stall: 'Stalled.',
          water: 'The engine drank the lake.',
        }[v.stalled],
      );
      v.stalled = null;
    }
  }
  eyeSeat() {
    const c = this.car,
      M = c.model;
    if (this.seat === 0) return c.place(M.eye.x, M.eye.y, M.eye.z);
    const s = M.seats[this.seat];
    return c.place(s.x, Math.min(c.spec.shape.roof - 0.16, s.y + 0.64), s.z + 0.02);
  }

  look(inp, dt) {
    const k = 0.0021 * settings.sens,
      dy = inp.dy * (settings.invert ? -1 : 1);
    if (this.car) {
      this.lookY = clamp(this.lookY - inp.dx * k, -2.7, 2.7);
      this.lookP = clamp(this.lookP - dy * k, -1.1, 0.9);
      if (inp.dx === 0 && inp.dy === 0 && this.car.speed > 6 && Math.abs(this.lookY) < 0.5)
        this.lookY = damp(this.lookY, 0, 0.8, dt);
    } else {
      const t = this.tools.turn ?? 1;
      this.yaw -= inp.dx * k * t;
      this.pitch = clamp(this.pitch - dy * k, -1.5, 1.5);
    }
  }
  camera(cam, dt) {
    const g = this.game;
    this.shk = damp(this.shk, 0, 5, dt);
    const sh = this.shk;
    if (this.car) {
      const c = this.car,
        e = this.eyeSeat(),
        v = c.v;
      const gl = c.local ? clamp(v.gLat, -1.4, 1.4) : 0,
        gf = c.local ? clamp(v.gLong, -1.4, 1.4) : 0;
      this.gx = damp(this.gx ?? 0, gl, 7, dt);
      this.gz = damp(this.gz ?? 0, gf, 7, dt);
      const b = settings.bob;
      _a.set(
        this.gx * -0.035 * b + (Math.abs(this.lookY) > 1.7 ? -Math.sign(this.lookY) * 0.16 : 0),
        Math.abs(this.gz) * -0.008 * b,
        this.gz * 0.04 * b,
      ).applyQuaternion(c.quat);
      cam.position.set(e.x + _a.x, e.y + _a.y, e.z + _a.z);
      if (c.local && c.speed > 1) {
        const r = [0.0012, 0.0045, 0.007, 0.008, 0.008, 0.001, 0.003][c.surf] ?? 0;
        cam.position.y += (Math.sin(g.time * 47) + Math.sin(g.time * 31)) * r * Math.min(1, c.speed / 12) * b * 0.5;
      }
      _e.set(this.lookP - this.gz * 0.012 * b, this.lookY, -this.gx * 0.02 * b);
      cam.quaternion.copy(c.quat).multiply(_q.setFromEuler(_e));
    } else {
      const a = g.alpha,
        z = g.ses.self?.zz;
      this.eye = damp(this.eye, z ? 0.45 : this.crouch ? 0.98 : 1.62, 10, dt);
      const sp = this.ground ? (this.speed ?? 0) : 0;
      this.bob += dt * (3 + sp * 1.75) * (sp > 0.4 ? 1 : 0);
      this.bobA = damp(this.bobA ?? 0, sp > 0.4 ? Math.min(1, sp / 5) : 0, 8, dt);
      const B = this.bobA * settings.bob;
      cam.position.set(
        lerp(this.p0.x, this.pos.x, a),
        lerp(this.p0.y, this.pos.y, a) + this.eye + Math.abs(Math.sin(this.bob)) * 0.045 * B - 0.02 * B,
        lerp(this.p0.z, this.pos.z, a),
      );
      const yy = cam.position.y;
      this.smY ??= yy;
      this.smY = Math.abs(this.smY - yy) > 0.6 ? yy : damp(this.smY, yy, 22, dt);
      cam.position.y = this.smY;
      _e.set(this.pitch, this.yaw, Math.sin(this.bob) * 0.005 * B + (z ? 0.5 : 0));
      cam.quaternion.setFromEuler(_e);
    }
    if (sh > 0.01) {
      cam.position.x += (Math.random() - 0.5) * sh * 0.12;
      cam.position.y += (Math.random() - 0.5) * sh * 0.12;
    }
    cam.updateMatrixWorld();
    this.viewModel(dt);
  }
  viewModel(dt) {
    const v = this.view,
      m = this.vm;
    this.swingT = damp(this.swingT, 0, 5, dt);
    if (this.car || !m) {
      v.visible = false;
      if (this.mower && this.car) this.mower.visible = false;
      return;
    }
    v.visible = true;
    const t = ITEMS[this.held.d],
      s = itemSize(this.held),
      B = (this.bobA ?? 0) * settings.bob,
      sw = Math.sin(this.bob) * 0.012 * B;
    v.position.x = damp(v.position.x, sw, 14, dt);
    v.position.y = damp(v.position.y, Math.abs(Math.cos(this.bob)) * -0.012 * B, 9, dt);
    if (t.tool === 'mower') {
      const f = 1.05,
        x = this.pos.x - Math.sin(this.yaw) * f,
        z = this.pos.z - Math.cos(this.yaw) * f;
      this.mower.visible = true;
      const y = Math.max(this.game.T.ground(x, z, {}).y, this.game.floorAt(x, this.pos.y + 0.6, z));
      this.mower.position.set(x, damp(this.mower.position.y || y, y, 18, dt), z);
      this.mower.rotation.set(0, this.yaw, 0);
      if (this.tools.motor) this.mower.position.y += Math.sin(this.game.time * 90) * 0.003;
      return;
    }
    if (t.tool) {
      const k = this.swingT;
      if (t.tool === 'rod') {
        m.position.set(0.24, -0.26 + (this.tools.bend ?? 0) * 0.02, -0.55);
        m.rotation.set(0.5 - (this.tools.charge ?? 0) * -0.9 - (this.tools.bend ?? 0) * 0.5, -0.12, 0);
      } else if (t.tool === 'axe' && t.tier === 3) {
        const r = this.tools.motor && this.tools.cutting ? (Math.random() - 0.5) * 0.012 : 0;
        m.position.set(0.22 + r, -0.42 + r, -0.45);
        m.rotation.set(0.05, 0.12, 0);
      } else if (t.tool === 'axe') {
        m.position.set(0.3 - k * 0.22, -0.26 + Math.sin(k * 3.1) * 0.22, -0.5 - k * 0.2);
        m.rotation.set(1.25 - k * 2.1, 0.25, 0.25 + k * 0.5);
      } else {
        m.position.set(0.24 - k * 0.1, -0.24 + k * 0.06, -0.42 - k * 0.12);
        m.rotation.set(0.25 + k * 0.4, 0.5, 0);
      }
      return;
    }
    const o = ORIENT[this.orient],
      h = o[1] ? s[2] : s[1];
    const d = 0.42 + Math.max(o[1] ? s[1] : o[0] ? s[0] : s[2], 0.2) * 0.62 + Math.max(0, h - 0.6) * 0.3;
    m.rotation.set(o[1] ? Math.PI / 2 : 0, (o[0] * Math.PI) / 2, 0, 'YXZ');
    m.position.set(0, -0.32 - h * 0.62 + (o[1] ? s[2] / 2 : 0), -d);
  }
  aim(o = _b) {
    return this.game.cam.getWorldDirection(o);
  }

  // ---- putting things down
  /** Where the held item would go: into a boot, or on the ground in front. */
  target() {
    const g = this.game,
      it = this.held;
    if (!it) return null;
    const s = itemSize(it),
      o = ORIENT[this.orient],
      cam = g.cam.position,
      d = this.aim();
    let w = o[0] ? s[2] : s[0],
      h = s[1],
      l = o[0] ? s[0] : s[2];
    if (o[1]) {
      h = s[2];
      l = o[0] ? s[0] : s[1];
      w = o[0] ? s[1] : s[0];
    }
    for (const c of g.cars.values()) {
      if (Math.hypot(c.pos.x - this.pos.x, c.pos.z - this.pos.z) > 5.5) continue;
      const C = c.model.cargo;
      if (!C.open && !(c.o.dm & 32)) continue;
      const a = c.toLocal(cam.x, cam.y, cam.z),
        q = _q.copy(c.quat).invert(),
        dl = _a.copy(d).applyQuaternion(q);
      if (Math.abs(a.x) < C.hx && Math.abs(a.z - C.cz) < C.hz && a.y < C.y + C.h) continue;
      if (dl.y > 0.2) continue;
      const yT = C.y + 0.02,
        t = (yT + Math.min(0.25, h / 2) - a.y) / Math.min(-0.05, dl.y);
      let x = a.x + dl.x * t,
        z = a.z + dl.z * t;
      if (t < 0 || Math.abs(x) > C.hx + 0.45 || Math.abs(z - C.cz) > C.hz + 0.55 || t > 4) continue;
      if (w / 2 > C.hx || l / 2 > C.hz + (C.open ? 0.5 : 0.02))
        return { car: c, bad: 'It does not fit in there that way round.' };
      x = clamp(x, -C.hx + w / 2, C.hx - w / 2);
      z = l / 2 > C.hz ? C.cz : clamp(z, C.cz - C.hz + l / 2, C.cz + C.hz - l / 2);
      let y = C.y;
      for (const u of g.items.values()) {
        if (u.o.l !== 'c' || u.o.car !== c.id) continue;
        const b = this.box(u.o);
        if (Math.abs(b.x - x) < (b.w + w) / 2 - 0.02 && Math.abs(b.z - z) < (b.l + l) / 2 - 0.02)
          y = Math.max(y, b.y + b.h);
      }
      if (y + h > C.y + C.h + 0.03) return { car: c, bad: 'No room there.' };
      return { car: c, p: [x, y, z], w, h, l, q: this.quatOf(o), y0: o[1] ? s[2] / 2 : 0 };
    }
    const reach = 1.1 + Math.max(w, l) / 2,
      hit = g.ph.cast(cam.x, cam.y, cam.z, d.x, d.y, d.z, reach + 1.0, G.STATIC | G.GROUND | G.CAR | G.ITEM);
    let x, y, z;
    const f = hit ? Math.max(0.35, hit.timeOfImpact - (hit.normal.y > 0.6 ? 0 : Math.max(w, l) / 2 + 0.03)) : reach;
    x = cam.x + d.x * f;
    y = cam.y + d.y * f;
    z = cam.z + d.z * f;
    const floor = Math.max(
      g.floorAt(x, Math.max(y, this.pos.y) + 0.35, z, G.STATIC | G.GROUND | G.CAR | G.ITEM),
      g.T.ground(x, z, {}).y,
    );
    y = hit && hit.normal.y > 0.6 ? floor : Math.max(floor, y - h * 0.6);
    return { x, y: y + 0.02, z, h, o };
  }
  quatOf(o) {
    _e.set(o[1] ? Math.PI / 2 : 0, (o[0] * Math.PI) / 2, 0);
    const q = _q.setFromEuler(_e);
    return [q.x, q.y, q.z, q.w].map((v) => round(v, 4));
  }
  box(o) {
    const s = itemSize(o),
      q = _q2.set(...o.q),
      a = _c.set(1, 0, 0).applyQuaternion(q),
      ux = Math.abs(a.x) > 0.5;
    const up = _d.set(0, 1, 0).applyQuaternion(q),
      std = Math.abs(up.y) < 0.5;
    let w = s[0],
      h = s[1],
      l = s[2];
    if (std) {
      h = s[2];
      l = s[1];
    }
    if (!ux) [w, l] = [l, w];
    return { x: o.p[0], y: o.p[1] - (std ? s[2] / 2 : 0), z: o.p[2], w, h, l };
  }
  drop(throwIt) {
    const it = this.held,
      g = this.game;
    if (!it) return;
    const id = this.heldId,
      t = this.target();
    if (ITEMS[it.d].tool === 'mower' && !t?.car) {
      const m = this.mower.position;
      g.ses.do('drop', { i: id, p: [m.x, m.y + 0.02, m.z], q: Object.values(qYaw(this.yaw)) });
      return;
    }
    if (!throwIt && t?.car) {
      if (t.bad) {
        g.ui.toast(t.bad, true);
        return;
      }
      g.ses
        .do('stow', { i: id, car: t.car.id, p: [t.p[0], t.p[1] + t.y0, t.p[2]], q: t.q })
        .then((r) => r.ok && g.audio.play('thud', t.car.pos));
      return;
    }
    const d = this.aim(),
      u = g.items.get(id);
    let x = t?.x ?? this.pos.x,
      y = t?.y ?? this.pos.y + 1,
      z = t?.z ?? this.pos.z;
    if (throwIt) {
      const c = g.cam.position;
      x = c.x + d.x * 0.7;
      y = c.y - 0.2 + d.y * 0.4;
      z = c.z + d.z * 0.7;
      const v = 9.5 / (1 + itemKg(it) / 9);
      if (u) u.throwV = { x: d.x * v + this.vel.x, y: d.y * v + 1.6, z: d.z * v + this.vel.z };
      g.audio.play('whoosh', this.pos);
    }
    const o = t?.o ?? [0, 0];
    _e.set(o[1] ? Math.PI / 2 : 0, this.yaw + (o[0] * Math.PI) / 2, 0);
    const q = _q.setFromEuler(_e);
    g.ses.do('drop', { i: id, p: [x, y, z], q: [q.x, q.y, q.z, q.w] });
  }
  // ---- furnishing: ghost preview for a boxed item or for something being moved
  placing(dt, inp) {
    const g = this.game,
      S = g.ses.S,
      boxed = this.held?.d === 'box' ? this.held.v : null;
    let d = null;
    if (this.moving) {
      const f = S.furn[this.moving];
      if (!f) this.moving = 0;
      else d = f.d;
    } else if (boxed) d = boxed;
    const h = d && !this.car ? g.plotAt(this.pos.x, this.pos.z) : -1;
    if (!d || h < 0 || !g.mayHouse(h)) {
      this.ghost.visible = false;
      this.place = null;
      if (this.moving && h < 0) this.cancelMove();
      return false;
    }
    const D = FURN[d],
      c = g.cam.position,
      a = this.aim(),
      hit = g.ph.cast(c.x, c.y, c.z, a.x, a.y, a.z, 6, G.STATIC | G.GROUND, null);
    if (this.ghostD !== d) {
      this.ghostD = d;
      this.ghost.geometry = modelGeo(d);
      this.ghostR = this.moving ? S.furn[this.moving].r + g.houses[h].P.yaw : this.yaw;
    }
    if (inp.wheel) this.ghostR += (inp.wheel * Math.PI) / 12;
    if (inp.was('rotate')) this.ghostR += Math.PI / 4;
    if (!hit) {
      this.ghost.visible = false;
      this.place = { bad: 'Point at a spot.' };
      return true;
    }
    let x = c.x + a.x * hit.timeOfImpact,
      y = c.y + a.y * hit.timeOfImpact,
      z = c.z + a.z * hit.timeOfImpact,
      r = this.ghostR,
      bad = null;
    const n = hit.normal;
    if (D.wall) {
      if (Math.abs(n.y) > 0.4) bad = 'This one hangs on a wall.';
      else {
        r = Math.atan2(n.x, n.z);
        y -= D.size[1] / 2;
        x += n.x * 0.015;
        z += n.z * 0.015;
      }
    } else if (n.y < 0.6) {
      const back = Math.max(D.size[0], D.size[2]) / 2 + 0.02;
      x += n.x * Math.min(back, D.size[2] / 2 + 0.03);
      z += n.z * Math.min(back, D.size[2] / 2 + 0.03);
      y = g.floorAt(x, c.y, z);
    }
    if (!D.wall && !D.flat && !bad) {
      const s = D.size,
        q = qYaw(r),
        k = d === 'parasol' || d === 'appletree' ? 0.1 : 0.94;
      const o = g.ph.world.intersectionWithShape(
        { x, y: y + 0.08 + Math.max(0.05, s[1] - 0.12) / 2, z },
        q,
        new RAPIER.Cuboid((s[0] / 2) * k - 0.02, Math.max(0.03, (s[1] - 0.14) / 2), (s[2] / 2) * k - 0.02),
        RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
        groups(ALL, G.STATIC),
      );
      if (o) bad = 'Something is in the way.';
    }
    const L = g.houses[h].localOf(x, y, z);
    if (Math.abs(L[0]) > 13.8 || Math.abs(L[2]) > 20.8) bad = 'Keep it on the plot.';
    const G2 = this.ghost;
    G2.visible = true;
    G2.position.set(x, y + 0.005, z);
    G2.rotation.set(0, r, 0);
    G2.material.color.set(bad ? '#e07060' : '#a8e8a0');
    this.place = { h, p: L, r: wrapPi(r - g.houses[h].P.yaw), bad, d };
    return true;
  }
  confirmPlace() {
    const q = this.place,
      g = this.game;
    if (!q) return;
    if (q.bad) {
      g.ui.toast(q.bad, true);
      return;
    }
    const a = { h: q.h, p: q.p, r: q.r };
    if (this.moving) {
      g.ses.do('move', { f: this.moving, ...a });
      this.moving = 0;
      g.houses[q.h].dirty = true;
    } else g.ses.do('place', a);
    this.ghostD = null;
    this.ghost.visible = false;
  }
  cancelMove() {
    const f = this.game.ses.S.furn[this.moving];
    this.moving = 0;
    if (f) this.game.houses[f.h].dirty = true;
    this.ghostD = null;
    this.ghost.visible = false;
  }
}
