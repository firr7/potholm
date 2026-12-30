// The car. A Rapier body on four ray-cast struts with its own tyre, clutch and engine model.
// Forward is -z, right is +x, up is +y (same as a Three.js camera).
import { approach, clamp, clamp01, damp, lerp, qInvRot, qRot, smooth } from '../core/math.js';
import { GRIP, GRIP_WET } from '../world/terrain.js';
import { SURF } from '../world/layout.js';
import { ALL, G, RAPIER, groups } from './physics.js';

const SUB = 4;
const curve = (pts, x) => {
  if (x <= pts[0][0]) return pts[0][1] * clamp01(x / pts[0][0]);
  for (let i = 1; i < pts.length; i++)
    if (x < pts[i][0]) return lerp(pts[i - 1][1], pts[i][1], (x - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]));
  return 0;
};
const RPM = 60 / (2 * Math.PI);
//            asphalt gravel dirt grass sand floor wood
const SR_PK = [0.11, 0.2, 0.22, 0.24, 0.3, 0.11, 0.13];
const SA_PK = [0.145, 0.24, 0.27, 0.27, 0.33, 0.145, 0.16];
const FALL = [0.24, 0.08, 0.1, 0.12, 0.1, 0.22, 0.2];
const ROLL = [0.012, 0.022, 0.034, 0.06, 0.13, 0.012, 0.014];

export class Vehicle {
  constructor(phys, spec, x, y, z, quat) {
    this.p = phys;
    this.s = spec;
    const m = spec.mass,
      sh = spec.shape,
      L = sh.f - sh.b,
      H = sh.roof - sh.sill,
      W = sh.hw * 2;
    const I = {
      x: (m / 12) * (H * H + L * L) * 1.05,
      y: (m / 12) * (W * W + L * L) * 1.02,
      z: (m / 12) * (H * H + W * W) * 1.25,
    };
    const c = spec.com;
    this.Iy = I.y;
    const bd = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, y, z)
      .setRotation(quat)
      .setAngularDamping(0.15)
      .setCanSleep(false)
      .setAdditionalMassProperties(m, { x: c[0], y: c[1], z: c[2] }, I, { x: 0, y: 0, z: 0, w: 1 })
      .setCcdEnabled(true);
    this.body = phys.world.createRigidBody(bd);
    const add = (hx, hy, hz, px, py, pz) => {
      const d = RAPIER.ColliderDesc.roundCuboid(hx - 0.06, hy - 0.06, hz - 0.06, 0.06)
        .setTranslation(px, py, pz)
        .setDensity(0)
        .setFriction(0.25)
        .setRestitution(0.08)
        .setCollisionGroups(groups(G.CAR, ALL));
      return phys.world.createCollider(d, this.body);
    };
    const mid = -(sh.f + sh.b) / 2; // shape z runs forward-positive, the body runs forward-negative
    this.colliders = [];
    const y0 = sh.sill + 0.02;
    if (spec.shape.style === 'pickup') {
      // open bed: floor, walls
      this.colliders.push(
        add(sh.hw, (sh.belt - y0) / 2, (sh.f - sh.zRoofB) / 2, 0, (sh.belt + y0) / 2, -(sh.f + sh.zRoofB) / 2),
      );
      const bl = (sh.zRoofB - sh.b) / 2,
        bz = -(sh.zRoofB + sh.b) / 2;
      this.colliders.push(add(sh.hw, 0.12, bl, 0, y0 + 0.12, bz));
      this.colliders.push(
        add(0.07, (sh.belt - y0) / 2, bl, -sh.hw + 0.07, (sh.belt + y0) / 2, bz),
        add(0.07, (sh.belt - y0) / 2, bl, sh.hw - 0.07, (sh.belt + y0) / 2, bz),
      );
    } else this.colliders.push(add(sh.hw, (sh.belt - y0) / 2, L / 2, 0, (sh.belt + y0) / 2, mid));
    const rz0 = sh.zWs,
      rz1 = sh.zRoofB;
    this.colliders.push(
      add(
        sh.hw * sh.roofIn,
        (sh.roof - sh.belt) / 2 + 0.06,
        Math.abs(rz0 - rz1) / 2 + 0.12,
        0,
        (sh.roof + sh.belt) / 2 - 0.04,
        -(rz0 + rz1) / 2,
      ),
    );
    const wb = spec.wb / 2,
      t = spec.track / 2,
      R = spec.r;
    this.wheels = [
      [-t, -wb],
      [t, -wb],
      [-t, wb],
      [t, wb],
    ].map(([wx, wz], i) => ({
      x: wx,
      z: wz,
      front: i < 2,
      R,
      w: 0,
      ang: 0,
      steer: 0,
      comp: 0.1,
      load: 0,
      onGround: false,
      surf: 0,
      slip: 0,
      slipSide: 0,
      y: 0,
      cx: 0,
      cy: 0,
      cz: 0,
      driven: spec.drive === 'a' || (spec.drive === 'f') === i < 2,
    }));
    this.trav = spec.susp.travel;
    const g = 9.81; // place struts so that the car rests at its design height
    const front = 0.5 - c[2] / spec.wb;
    ((this.k = []), (this.cd = []), (this.attY = []));
    for (let i = 0; i < 4; i++) {
      const a = i < 2 ? 0 : 1,
        mc = (m * (i < 2 ? front : 1 - front)) / 2,
        om = 2 * Math.PI * spec.susp.f[a];
      this.k[i] = mc * om * om;
      this.cd[i] = 2 * spec.susp.z[a] * Math.sqrt(this.k[i] * mc);
      this.attY[i] = R + this.trav - (mc * g) / this.k[i]; // top of travel, measured from the wheel centre at full droop
    }
    this.in = { throttle: 0, brake: 0, steer: 0, hand: 0 };
    this.gear = spec.gearbox === 'auto' ? 'P' : 0;
    this.autoGear = 1;
    this.shiftT = 0;
    this.shiftHold = 0;
    this.engine = false;
    this.crank = 0;
    this.we = 0;
    this.steer = 0;
    this.throttle = 0;
    this.limT = 0;
    this.boost = 1;
    this.clutch = 0;
    this.cargo = 0;
    this.fuel = 10;
    this.wear = { battery: 1, oil: 1, coolant: 1, plugs: 1, belt: 1 };
    this.temp = 20;
    this.damage = 0;
    this.speed = 0;
    this.vLong = 0;
    this.gLat = 0;
    this.gLong = 0;
    this.impact = null;
    this.prevV = null;
    this.loadT = 0;
    this.misfire = 0;
    this.odo = 0;
    this.still = 0;
    this._g = {};
    this._g2 = {};
    this._g3 = {};
    this._v = {};
  }
  remove() {
    this.p.world.removeRigidBody(this.body);
  }
  get ratio() {
    // total ratio of the selected gear, 0 in neutral
    const s = this.s;
    if (s.gearbox === 'auto')
      return this.gear === 'D' ? s.gears[this.autoGear - 1] * s.final : this.gear === 'R' ? -s.rev * s.final : 0;
    return this.gear === 0 ? 0 : this.gear < 0 ? -s.rev * s.final : s.gears[this.gear - 1] * s.final;
  }
  get rpm() {
    return this.we * RPM;
  }
  get gearLabel() {
    return this.s.gearbox === 'auto' ? this.gear : this.gear < 0 ? 'R' : this.gear === 0 ? 'N' : String(this.gear);
  }
  /** dir +1 up, -1 down. Returns true when the lever moved. */
  shift(dir) {
    if (this.s.gearbox === 'auto') {
      const seq = ['P', 'R', 'N', 'D'],
        i = seq.indexOf(this.gear) + dir;
      if (i < 0 || i > 3) return false;
      if (seq[i] === 'P' && Math.abs(this.vLong) > 1.5) return false;
      if (seq[i] === 'R' && this.vLong > 2.5) return false;
      if (seq[i] === 'D' && this.vLong < -2.5) return false;
      this.gear = seq[i];
      this.shiftT = 0.25;
      return true;
    }
    const n = this.gear + dir;
    if (n < -1 || n > this.s.gears.length) return false;
    if (n === -1 && this.vLong > 2.5) return false;
    if (n === 1 && this.vLong < -3) return false;
    this.gear = n;
    this.shiftT = 0.2;
    this.blip = dir < 0;
    return true;
  }
  /** Turn the key. Returns 'on', 'off', 'cranking'. */
  key(down) {
    if (this.engine && down) {
      this.engine = false;
      return 'off';
    }
    this.cranking = down;
    if (!down) this.crank = 0;
    return down ? 'cranking' : 'idle';
  }

  step(dt, wet = 0) {
    const b = this.body,
      s = this.s,
      q = b.rotation(),
      pos = b.translation(),
      v = b.linvel(),
      av = b.angvel(),
      com = b.worldCom(),
      P = this.p,
      T = P.terrain;
    const fwd = qRot(q, 0, 0, -1),
      right = qRot(q, 1, 0, 0),
      up = qRot(q, 0, 1, 0);
    const M = s.mass + this.cargo;
    if (this._mass !== M) {
      this._mass = M;
      this.massMul = M / s.mass;
    }
    const vl = v.x * fwd.x + v.y * fwd.y + v.z * fwd.z;
    this.vLong = vl;
    this.speed = Math.hypot(v.x, v.y, v.z);
    if (this.prevV) {
      // felt g-forces and impacts, in car space
      const ax = v.x - this.prevV.x,
        ay = v.y - this.prevV.y,
        az = v.z - this.prevV.z,
        a = qInvRot(q, ax, ay, az, this._v);
      this.gLat = damp(this.gLat, a.x / dt / 9.81, 10, dt);
      this.gLong = damp(this.gLong, -a.z / dt / 9.81, 10, dt);
      const hit = Math.hypot(a.x, a.z);
      if (hit > 1.1 || a.y > 3.4) this.impact = { x: a.x, y: a.y, z: a.z, m: Math.max(hit, a.y * 0.4) };
    }
    this.prevV = { x: v.x, y: v.y, z: v.z };

    // ---- struts
    let grounded = 0;
    const W = this.wheels;
    for (let i = 0; i < 4; i++) {
      const w = W[i],
        ay = this.attY[i],
        a = qRot(q, w.x, ay, w.z);
      a.x += pos.x;
      a.y += pos.y;
      a.z += pos.z;
      w.ax = a.x;
      w.ay = a.y;
      w.az = a.z;
      const reach = this.trav + w.R;
      let t = reach,
        surf = -1,
        nx = 0,
        ny = 1,
        nz = 0;
      if (up.y > 0.25) {
        const g = this._g;
        let px = a.x,
          pz = a.z,
          h = 0;
        for (let k = 0; k < 2; k++) {
          T.ground(px, pz, g);
          h = g.y + T.rough(px, pz, g.surf, g.road);
          t = (a.y - h) / up.y;
          const tt = clamp(t, 0, reach);
          px = a.x - up.x * tt;
          pz = a.z - up.z * tt;
        }
        if (t < reach) {
          surf = g.surf;
          const e = 0.5,
            gx = T.ground(px + e, pz, this._g2).y,
            gz = T.ground(px, pz + e, this._g3).y;
          nx = (g.y - gx) / e;
          nz = (g.y - gz) / e;
          const l = Math.hypot(nx, 1, nz);
          nx /= l;
          ny = 1 / l;
          nz /= l;
          if (l > 1.6) {
            nx = up.x;
            ny = up.y;
            nz = up.z;
          }
        }
      }
      if (P.hasStatics !== false) {
        // kerbs, floors, bridges, ramps, other cars' roofs
        const hit = P.cast(a.x, a.y, a.z, -up.x, -up.y, -up.z, reach, G.STATIC | G.CAR | G.FURN, b);
        if (hit && hit.timeOfImpact < t && hit.timeOfImpact > 0.02) {
          t = hit.timeOfImpact;
          nx = hit.normal.x;
          ny = hit.normal.y;
          nz = hit.normal.z;
          surf = hit.collider.userData?.surf ?? SURF.FLOOR;
        }
      }
      w.onGround = t < reach && surf >= 0;
      let comp = w.onGround ? reach - t : 0;
      const old = w.comp;
      comp = Math.min(comp, old + 5.5 * dt); // a tyre rolls over an edge, it does not teleport
      w.comp = comp;
      w.vel = (comp - old) / dt;
      w.surf = w.onGround ? surf : w.surf;
      w.nx = nx;
      w.ny = ny;
      w.nz = nz;
      w.cx = a.x - up.x * (reach - comp);
      w.cy = a.y - up.y * (reach - comp);
      w.cz = a.z - up.z * (reach - comp);
      w.y = ay - (this.trav - comp); // hub height in car space, for drawing
      if (w.onGround) grounded++;
    }
    for (let i = 0; i < 4; i++) {
      const w = W[i],
        o = W[i ^ 1];
      if (!w.onGround) {
        w.load = 0;
        continue;
      }
      const over = Math.max(0, w.comp - this.trav * 0.86),
        mm = 1 + (this.massMul - 1) * (w.front ? 0.35 : 1.5);
      let F =
        this.k[i] * w.comp +
        this.cd[i] * (w.vel > 0 ? 0.8 : 1.25) * w.vel +
        s.susp.arb[w.front ? 0 : 1] * (w.comp - o.comp) +
        over * this.k[i] * 9;
      F += (mm - 1) * M * 9.81 * 0.16; // load levelling so a full boot sags but does not bottom out
      w.load = clamp(F, 0, M * 9.81 * 2.2);
      const J = w.load * dt;
      b.applyImpulseAtPoint({ x: w.nx * J, y: w.ny * J, z: w.nz * J }, { x: w.cx, y: w.cy, z: w.cz }, true);
    }
    this.grounded = grounded;

    // ---- steering: keyboard-friendly lock that shrinks with speed, plus caster so slides are catchable
    const mu0 = GRIP[W[0].surf] * s.grip,
      sp = Math.max(Math.abs(vl), 1);
    const maxA = Math.min(s.lock, (s.wb * mu0 * 9.81 * 1.15) / (sp * sp) + SA_PK[W[0].surf] * 1.15);
    const yawRate = av.x * up.x + av.y * up.y + av.z * up.z,
      vs = v.x * right.x + v.y * right.y + v.z * right.z;
    const beta = vl > 3 ? Math.atan2(vs - yawRate * s.wb * 0.5, vl) : 0; // front axle drift direction
    const cast = clamp(beta * smooth(3, 8, vl) * smooth(0.03, 0.16, Math.abs(beta)) * 0.95, -s.lock, s.lock);
    const want = clamp(this.in.steer * maxA + cast, -s.lock, s.lock);
    this.steer = approach(
      this.steer,
      want,
      dt * (Math.sign(want - this.steer) === -Math.sign(this.steer) ? 3.6 : 2.3) * (0.55 + 0.45 * smooth(25, 5, sp)),
    );
    const ack = this.steer * this.steer * 0.35 * Math.sign(this.steer);
    W[0].steer = this.steer - (this.steer < 0 ? ack * 0.5 : -0);
    W[1].steer = this.steer + (this.steer > 0 ? ack * 0.5 : 0);

    this.updateEngineState(dt);
    // ---- tyres and drivetrain, sub-stepped
    const gT = { x: 0, y: -9.81, z: 0 },
      mc = M / Math.max(1, grounded),
      slow = 1 - smooth(0.6, 2.2, this.speed);
    const parked = this.gear === 'P';
    for (const w of W) {
      if (!w.onGround) {
        w.Fx = w.Fy = 0;
        w.slip = 0;
        continue;
      }
      const cs = Math.cos(w.steer),
        sn = Math.sin(w.steer); // wheel forward = fwd turned towards right by steer
      let dx = fwd.x * cs + right.x * sn,
        dy = fwd.y * cs + right.y * sn,
        dz = fwd.z * cs + right.z * sn;
      const dn = dx * w.nx + dy * w.ny + dz * w.nz;
      dx -= w.nx * dn;
      dy -= w.ny * dn;
      dz -= w.nz * dn;
      const l = Math.hypot(dx, dy, dz) || 1;
      dx /= l;
      dy /= l;
      dz /= l;
      const lx = dy * w.nz - dz * w.ny,
        ly = dz * w.nx - dx * w.nz,
        lz = dx * w.ny - dy * w.nx; // right-hand side of the wheel
      const rx = w.cx - com.x,
        ry = w.cy - com.y,
        rz = w.cz - com.z;
      const px = v.x + av.y * rz - av.z * ry,
        py = v.y + av.z * rx - av.x * rz,
        pz = v.z + av.x * ry - av.y * rx;
      w.d = [dx, dy, dz];
      w.l = [lx, ly, lz];
      w.vx = px * dx + py * dy + pz * dz;
      w.vy = px * lx + py * ly + pz * lz;
      const off = w.surf >= 1 && w.surf <= 4 ? (s.offroad ?? 1) : 1;
      w.mu =
        lerp(GRIP[w.surf], GRIP_WET[w.surf], wet) *
        s.grip *
        (w.front ? 1 : (s.rear ?? 1)) *
        off *
        (1 - 0.07 * (w.load / (M * 2.45) - 1));
      const gm = w.load / 9.81;
      w.gx = -9.81 * dy * gm;
      w.gy = -9.81 * ly * gm;
      if (slow > 0.6) {
        w.ix = clamp((w.ix || 0) + w.vx * mc * 40 * dt, -900, 900);
        w.iy = clamp((w.iy || 0) + w.vy * mc * 40 * dt, -900, 900);
      } else w.ix = w.iy = 0;
      w.Fx = 0;
      w.Fy = 0;
      w.sFx = 0;
      w.sFy = 0;
    }
    const h = dt / SUB,
      g = this.shiftT > 0 ? 0 : this.ratio;
    this.shiftT = Math.max(0, this.shiftT - dt);
    const drv = W.filter((w) => w.driven),
      Iw = 0.9 * (s.r / 0.3) ** 2 * (s.mass / 1000 + 0.4);
    const thr = this.shiftT > 0 ? 0 : this.throttle,
      hand = this.in.hand,
      brk = this.in.brake;
    let clutchT = 0,
      locked = 0;
    for (const w of W) if (w.onGround && (brk > 0.05 || parked || (hand > 0.1 && !w.front))) locked++;
    const share = grounded / Math.max(1, locked);
    for (let n = 0; n < SUB; n++) {
      // engine
      const rpm = this.we * RPM;
      let Te = 0;
      if (this.engine) {
        this.limT = Math.max(0, this.limT - h);
        if (rpm > s.red) this.limT = 0.055;
        const cut = this.limT > 0 || this.misfire > 0 ? 0 : 1,
          idle = clamp((s.idle * (1 + (1 - this.warm) * 0.25) - rpm) / 220, 0, 1);
        const full = curve(s.torque, rpm) * this.health;
        Te = full * Math.max(thr, idle * 0.55) * cut;
        Te -= (5 + rpm * 0.0062) * (s.torque[2][1] / 110) * (1 - thr * 0.75);
        if (this.shiftT > 0 && this.blip) Te += full * 0.55;
      } else {
        Te = -this.we * 0.9;
        if (this.crankOn) Te = clamp((230 / RPM - this.we) * 4, -10, 40);
      }
      this.we = Math.max(0, this.we + (Te / s.inertia) * h);
      // clutch / converter
      let wd = 0;
      for (const w of drv) wd += w.w;
      wd /= drv.length;
      const wIn = wd * g;
      let Tc = 0;
      if (g && !parked) {
        const slip = this.we - wIn,
          Id = drv.length * Iw,
          eq = slip / (h * (1 / s.inertia + (g * g) / Id));
        let cap;
        if (s.gearbox === 'auto') {
          const lock = smooth(1400, 2600, wIn * RPM) * 260;
          cap = s.torque[2][1] * (0.05 + ((this.we * RPM) / 2300) ** 2) + lock;
        } else {
          const eng = smooth(s.idle * 0.82, s.idle * 1.55 + 500 * thr, rpm);
          cap = this.engine
            ? s.torque[2][1] *
              1.9 *
              (thr > 0.02 ? 0.12 + 0.88 * eng : smooth(s.idle * 0.95, s.idle * 1.35, Math.max(rpm, wIn * RPM)))
            : s.torque[2][1] * 0.5;
          if (this.engage < 1) cap *= this.engage;
        }
        Tc = clamp(eq * 0.75, -cap, cap);
        this.clutch = cap;
        this.we = Math.max(0, this.we - (Tc / s.inertia) * h);
        if (s.gearbox === 'auto' && slip > 0) Tc *= 1 + 0.75 * clamp01(slip / Math.max(this.we, 40));
      }
      clutchT += Tc;
      const per = (Tc * g * 0.9) / drv.length;
      for (const w of W) {
        const Td = w.driven && g ? per : 0;
        let Tb = brk * s.brake * (w.front ? s.bias : 1 - s.bias) * 0.5 * (this.brakeHealth ?? 1);
        if (s.abs && w.onGround && brk > 0 && Math.abs(w.vx) > 2.5) {
          const sr = (w.vx - w.w * w.R) / Math.abs(w.vx);
          if (sr > 0.12) Tb *= 0.15;
        }
        if (!w.front) Tb += hand * Math.max(1100, s.mass * 1.15);
        if (parked) Tb += 3000;
        let k = 0,
          Fx = 0,
          Fy = 0;
        if (w.onGround) {
          const vr = w.w * w.R,
            ref = Math.max(Math.abs(w.vx), Math.abs(vr) * 0.6, 1.6),
            sr = (vr - w.vx) / ref,
            ta = w.vy / Math.max(Math.abs(w.vx), 1.6);
          const sx = sr / SR_PK[w.surf],
            sy = ta / SA_PK[w.surf],
            ss = Math.hypot(sx, sy) + 1e-6,
            fall = FALL[w.surf];
          const m = ss < 1 ? ss * (2 - ss) : 1 - fall * (1 - Math.exp(-(ss - 1) * 0.55)),
            Fm = (w.mu * w.load * m) / ss;
          Fx = Fm * sx;
          Fy = -Fm * sy;
          k = (Fm * w.R) / (SR_PK[w.surf] * ref);
          const lim = (mc * 0.55) / dt,
            lx = Math.abs(vr - w.vx) * lim,
            ly = Math.abs(w.vy) * lim;
          Fx = clamp(Fx, -lx, lx);
          Fy = clamp(Fy, -ly, ly);
          k = Math.min(k, lim * w.R);
          w.slip = ss;
          w.sr = sr;
          w.slipSide = sy;
          w.ta = ta;
          if (slow > 0) {
            // standing still is its own case: hold the car against gravity
            const cap = w.mu * w.load;
            Fy = lerp(Fy, clamp((-w.vy * mc * 0.4) / dt - w.gy - w.iy, -cap, cap), slow);
            if (Tb > 60 && Math.abs(vr) < 1.2) {
              const c2 = Math.min(cap, Tb / w.R);
              Fx = lerp(Fx, clamp((-w.vx * mc * 0.4) / dt - w.gx * share - w.ix, -c2, c2), slow);
              k = 0;
              w.w = damp(w.w, 0, 30, h);
            } else w.ix = 0;
          }
        } else {
          w.slip = 0;
          w.sr = 0;
        }
        w.sFx += Fx;
        w.sFy += Fy;
        const I = Iw,
          rr = w.onGround ? ROLL[w.surf] * w.load * w.R * clamp(w.w * 2, -1, 1) : 0;
        let dw = (h * (Td - Fx * w.R - rr)) / (I + h * k * w.R),
          nw = w.w + dw;
        const db = (h * Tb) / (I + h * k * w.R);
        w.w = Math.abs(nw) <= db ? 0 : nw - Math.sign(nw) * db;
      }
    }
    this.engage = Math.min(1, (this.engage ?? 1) + dt / 0.16);
    if (this.shiftT > 0) this.engage = 0.15;
    if (s.gearbox === 'auto') this.autoShift(dt);
    this.loadT = clamp(clutchT / SUB / s.torque[2][1], -1, 1.5);

    for (const w of W) {
      w.ang += w.w * dt;
      if (!w.onGround) {
        w.w *= 1 - 0.3 * dt;
        continue;
      }
      const Fx = w.sFx / SUB,
        Fy = w.sFy / SUB;
      w.Fx = Fx;
      w.Fy = Fy;
      const J = dt,
        [dx, dy, dz] = w.d,
        [lx, ly, lz] = w.l;
      const roll = 0.42,
        hx = (com.x - w.cx) * w.nx + (com.y - w.cy) * w.ny + (com.z - w.cz) * w.nz; // lift the side force towards the roll centre
      b.applyImpulseAtPoint(
        { x: dx * Fx * J, y: dy * Fx * J, z: dz * Fx * J },
        { x: w.cx + w.nx * hx * 0.12, y: w.cy + w.ny * hx * 0.12, z: w.cz + w.nz * hx * 0.12 },
        true,
      );
      b.applyImpulseAtPoint(
        { x: lx * Fy * J, y: ly * Fy * J, z: lz * Fy * J },
        { x: w.cx + w.nx * hx * roll, y: w.cy + w.ny * hx * roll, z: w.cz + w.nz * hx * roll },
        true,
      );
    }
    // ---- a little help: past a big slide angle the car resists spinning further, so slides can be held and caught
    if (grounded > 1 && this.speed > 3) {
      const slide = Math.abs(Math.atan2(vs, Math.abs(vl) + 0.5)),
        k = smooth(0.12, 0.6, slide) * (this.in.hand ? 0.9 : 3.4) * smooth(3, 7, this.speed),
        Jy = -yawRate * k * dt * this.Iy;
      b.applyTorqueImpulse({ x: up.x * Jy, y: up.y * Jy, z: up.z * Jy }, true);
    }
    // ---- air
    const drag = 0.6 * s.cda * this.speed;
    b.applyImpulse({ x: -v.x * drag * dt, y: -v.y * drag * dt * 0.5, z: -v.z * drag * dt }, true);
    if (this.cargo) b.applyImpulse({ x: 0, y: -this.cargo * 9.81 * dt * (grounded ? 1 : 0), z: 0 }, true);
    if (up.y < 0.3 && this.speed < 6) b.setAngvel({ x: av.x * 0.985, y: av.y * 0.985, z: av.z * 0.985 }, true);
    const moving = this.speed > 0.1 || Math.hypot(av.x, av.y, av.z) > 0.05; // gravity alone reads as 0.06 here
    this.still = moving ? 0 : this.still + dt;
    this.odo += Math.abs(vl) * dt;
  }

  updateEngineState(dt) {
    const s = this.s,
      w = this.wear,
      I = this.in;
    this.throttle = approach(this.throttle, I.throttle, dt * (I.throttle > this.throttle ? 5 : 9));
    this.warm = clamp01((this.temp - 20) / 60);
    const overheat = smooth(108, 128, this.temp);
    this.health = clamp(
      (0.55 + 0.45 * smooth(0, 0.35, w.oil)) *
        (0.72 + 0.28 * smooth(0, 0.4, w.plugs)) *
        (1 - 0.6 * overheat) *
        (1 - 0.25 * this.damage),
      0.15,
      1,
    );
    this.misfire = Math.max(0, this.misfire - dt);
    if (this.engine) {
      const bad = smooth(0.4, 0.02, w.plugs) * 2.6 + (1 - this.warm) * s.rough * 0.25;
      if (Math.random() < bad * dt * (0.4 + this.throttle)) this.misfire = 0.05 + Math.random() * 0.08;
      const target = 86 + smooth(0.25, 0, w.coolant) * 60 + smooth(0.08, 0, w.belt) * 40,
        heat = 0.004 + 0.02 * this.throttle + 0.00001 * this.rpm;
      this.temp += (target - this.temp) * heat * dt * 2.4;
      if (this.fuel <= 0 || (this.rpm < 260 && this.crank > 1) || this.temp > 131) {
        this.engine = false;
        this.stalled = this.fuel <= 0 ? 'fuel' : this.temp > 131 ? 'heat' : 'stall';
      }
      this.crank += dt;
    } else {
      this.temp += (20 - this.temp) * 0.0012 * dt * 5;
      this.crankOn = this.cranking && w.battery > 0.02;
      if (this.crankOn) {
        this.crank += dt * smooth(0, 0.35, w.battery);
        const need = 0.55 + s.rough * 0.9 * (1 - this.warm) + smooth(0.5, 0, w.plugs) * 1.6;
        if (this.crank > need && this.fuel > 0) {
          this.engine = true;
          this.crank = 0;
          this.we = Math.max(this.we, 1100 / RPM);
          this.cranking = false;
          this.crankOn = false;
        }
      }
    }
  }
  autoShift(dt) {
    if (this.gear !== 'D') {
      this.autoGear = 1;
      return;
    }
    this.shiftHold = Math.max(0, this.shiftHold - dt);
    if (this.shiftHold > 0) return;
    const s = this.s,
      wd = Math.abs(this.vLong) / s.r,
      t = this.throttle,
      rpm = (g) => wd * s.gears[g - 1] * s.final * RPM,
      up = lerp(2300, s.red * 0.93, t * t),
      dn = lerp(1150, s.red * 0.55, t * t);
    let n = this.autoGear;
    if (n < s.gears.length && rpm(n) > up) n++;
    else if (n > 1 && rpm(n) < dn && rpm(n - 1) < s.red * 0.9) n--;
    if (n !== this.autoGear) {
      this.autoGear = n;
      this.shiftHold = 0.7;
      this.shiftT = 0.1;
    }
  }
}
