// Headless checks of the driving model on the real terrain. No browser needed.
import { Terrain } from '../src/world/terrain.js';
import { Physics, initRapier } from '../src/sim/physics.js';
import { Vehicle } from '../src/sim/vehicle.js';
import { CARS } from '../src/data/cars.js';
import { clamp, qYaw, qRot, yawOf } from '../src/core/math.js';
await initRapier();
const T = new Terrain();
let fails = 0;
const ok = (c, m) => {
  console.log((c ? '  ok   ' : '  FAIL ') + m);
  if (!c) fails++;
};
const flat = {
  ...{},
  ground: (x, z, o) => {
    o.y = 0;
    o.surf = flat.surf;
    o.road = null;
    return o;
  },
  rough: () => 0,
  height: () => 0,
  surf: 0,
};
const mk = (id, terr, x = 0, y = 0.3, z = 0, yaw = 0) => {
  const P = new Physics(null);
  P.terrain = terr;
  const v = new Vehicle(P, CARS[id], x, y, z, qYaw(yaw));
  v.engine = true;
  v.we = 100;
  v.temp = 86;
  v.fuel = 50;
  return { P, v };
};
const run = (P, v, t, f, wet) => {
  for (let i = 0; i < t * 60; i++) {
    f?.(i / 60);
    v.step(1 / 60, wet);
    P.step();
  }
};
const autoGears = (v) => {
  if (v.s.gearbox !== 'auto' && v.shiftT <= 0) {
    if (v.gear < 1) v.shift(1);
    else if (v.rpm > v.s.red * 0.94 && v.gear < v.s.gears.length) v.shift(1);
  }
};
for (const id of Object.keys(CARS)) {
  const { P, v } = mk(id, flat);
  run(P, v, 2);
  const rest = v.body.translation().y;
  const slip0 = Math.hypot(v.body.linvel().x, v.body.linvel().z);
  if (v.s.gearbox === 'auto') {
    v.gear = 'D';
  }
  let t60 = 0,
    t100 = 0,
    top = 0,
    spin = 0;
  v.in.throttle = 1;
  run(P, v, 55, (t) => {
    autoGears(v);
    const k = v.vLong * 3.6;
    if (!t60 && k > 60) t60 = t;
    if (!t100 && k > 100) t100 = t;
    top = Math.max(top, k);
    if (t < 3) spin = Math.max(spin, ...v.wheels.map((w) => w.sr || 0));
  });
  const z0 = v.body.translation().z,
    v0 = v.vLong;
  v.in.throttle = 0;
  v.in.brake = 1;
  let tb = 0;
  run(P, v, 9, (t) => {
    if (v.vLong > 0.2) tb = t;
  });
  const dist = Math.abs(v.body.translation().z - z0),
    dec = v0 / tb / 9.81;
  console.log(
    `${id.padEnd(8)} rest ${rest.toFixed(3)} 0-60 ${t60.toFixed(1)}s 0-100 ${t100.toFixed(1)}s top ${top.toFixed(0)}km/h spin ${spin.toFixed(2)} brake ${dist.toFixed(0)}m ${dec.toFixed(2)}g lastgear ${v.gearLabel}`,
  );
  ok(Math.abs(rest) < 0.05, `${id} rests at design height`);
  ok(slip0 < 0.01, `${id} stands still`);
  ok(top > 95 && t60 > 2 && t60 < 16, `${id} acceleration sane`);
  ok(dec > 0.55, `${id} brakes`);
  // steady corner + handbrake
  const c = mk(id, flat);
  run(c.P, c.v, 1);
  if (c.v.s.gearbox === 'auto') c.v.gear = 'D';
  let maxG = 0,
    minUp = 1;
  run(c.P, c.v, 14, (t) => {
    autoGears(c.v);
    if (c.v.gear > 2) c.v.gear = 2;
    const k = c.v.vLong * 3.6;
    c.v.in.throttle = k < 50 ? 1 : 0.2;
    c.v.in.steer = t > 7 ? 1 : 0;
    if (t > 9) maxG = Math.max(maxG, Math.abs(c.v.gLat));
    minUp = Math.min(minUp, qRot(c.v.body.rotation(), 0, 1, 0).y);
  });
  const yaw1 = yawOf(c.v.body.rotation());
  c.v.in.throttle = 0;
  c.v.in.hand = 1;
  c.v.in.steer = 1;
  let sl = 0;
  run(c.P, c.v, 1.3, () => {
    sl = Math.max(sl, Math.abs(c.v.wheels[2].ta || 0));
    minUp = Math.min(minUp, qRot(c.v.body.rotation(), 0, 1, 0).y);
  });
  console.log(
    `         corner ${maxG.toFixed(2)}g, handbrake rear slip ${(sl * 57).toFixed(0)}deg, min upright ${minUp.toFixed(2)}`,
  );
  ok(minUp > 0.85, `${id} does not roll on flat tarmac`);
  ok(maxG > 0.5, `${id} corners`);
}
{
  // hill hold on the climb with the handbrake
  const r = T.roads.find((r) => r.id === 'climb'),
    i = 120,
    yaw = Math.atan2(-r.tx[i], -r.tz[i]);
  const P = new Physics(T),
    v = new Vehicle(P, CARS.sputta, r.x[i], r.y[i] + 0.3, r.z[i], qYaw(yaw));
  v.in.hand = 1;
  run(P, v, 2);
  const a = { ...v.body.translation() };
  run(P, v, 8);
  const b = v.body.translation();
  const d = Math.hypot(a.x - b.x, a.z - b.z);
  ok(d < 0.03, `holds on a hill (${d.toFixed(3)} m in 8 s)`);
  v.remove();
  // robot driver round every road
  for (const [car, road, vmax] of [
    ['sputta', 'loop', 22],
    ['merle', 'loop', 36],
    ['merle', 'crooked', 22],
    ['aurelin', 'crooked', 18],
    ['bergman', 'climb', 15],
    ['sputta', 'climb', 14],
    ['harrow', 'timber', 18],
    ['sputta', 'quarry', 15],
    ['dobbin', 'loop', 22],
    ['sputta', 'loggers', 11],
    ['harrow', 'shore', 12],
    ['sputta', 'farm', 14],
    ['sputta', 'pier', 9],
  ]) {
    const r = T.roads.find((x) => x.id === road);
    let i = 4;
    const y0 = Math.atan2(-r.tx[i], -r.tz[i]);
    const c = new Vehicle(P, CARS[car], r.x[i], r.y[i] + 0.15, r.z[i], qYaw(y0));
    c.engine = true;
    c.we = 100;
    c.fuel = 50;
    c.temp = 86;
    if (c.s.gearbox === 'auto') c.gear = 'D';
    let t = 0,
      off = 0,
      air = 0,
      minUp = 1,
      hits = 0,
      top = 0;
    while (i < r.n - 8 && t < 700) {
      const p = c.body.translation();
      while (i < r.n - 6 && Math.hypot(r.x[i] - p.x, r.z[i] - p.z) > Math.hypot(r.x[i + 1] - p.x, r.z[i + 1] - p.z))
        i++;
      const la = Math.min(r.n - 1, i + 2 + Math.round(c.speed * 0.32)),
        q = c.body.rotation(),
        f = qRot(q, 0, 0, -1),
        dx = r.x[la] - p.x,
        dz = r.z[la] - p.z;
      const err = Math.atan2(f.x * dz - f.z * dx, f.x * dx + f.z * dz);
      let cv = 0;
      for (let k = i; k < Math.min(r.n, i + 6 + c.speed * 0.9); k++) cv = Math.max(cv, Math.abs(r.cv[k]));
      const mu = [0.75, 0.42, 0.36][r.surf],
        lim = Math.min(vmax, Math.sqrt((mu * 9.81) / Math.max(cv, 1e-4)));
      c.in.steer = clamp(err * 4, -1, 1);
      c.in.throttle = c.vLong < lim ? 1 : 0;
      c.in.brake = c.vLong > lim + 1.5 ? 0.7 : 0;
      autoGears(c);
      if (c.s.gearbox !== 'auto' && c.gear > 1 && c.rpm < c.s.red * 0.42) c.shift(-1);
      c.step(1 / 60);
      P.step();
      t += 1 / 60;
      const d = Math.hypot(r.x[i] - p.x, r.z[i] - p.z);
      if (d > r.hw + 0.5) off++;
      if (!c.grounded) air++;
      if (c.impact) {
        hits++;
        c.impact = null;
      }
      minUp = Math.min(minUp, qRot(q, 0, 1, 0).y);
      top = Math.max(top, c.vLong);
      if (minUp < 0.2) break;
    }
    const done = i >= r.n - 8;
    console.log(
      `${car} on ${road}: ${t.toFixed(0)}s, avg ${((r.total / t) * 3.6).toFixed(0)} km/h, top ${(top * 3.6).toFixed(0)}, off-road ${(off / 60).toFixed(1)}s, airborne ${(air / 60).toFixed(2)}s, impacts ${hits}, min upright ${minUp.toFixed(2)}`,
    );
    ok(done, `${car} finishes ${road}`);
    c.remove();
  }
}
{
  // character: wrong gear bogs, engine brakes, limiter holds, slides start and can be caught
  const beta = (v) => {
    const b = v.body,
      q = b.rotation(),
      l = b.linvel(),
      f = qRot(q, 0, 0, -1),
      r = qRot(q, 1, 0, 0);
    return (Math.atan2(l.x * r.x + l.z * r.z, Math.abs(l.x * f.x + l.z * f.z)) * 180) / Math.PI;
  };
  const at = (id, kmh, gear, surf = 0) => {
    const c = mk(id, {
      ...flat,
      surf,
      ground: (x, z, o) => {
        o.y = 0;
        o.surf = surf;
        o.road = null;
        return o;
      },
    });
    run(c.P, c.v, 1);
    const u = kmh / 3.6;
    c.v.body.setLinvel({ x: 0, y: 0, z: -u }, true);
    c.v.gear = gear;
    for (const w of c.v.wheels) w.w = u / w.R;
    c.v.we = Math.max(90, (u / c.v.s.r) * Math.abs(c.v.ratio));
    c.v.prevV = null;
    return c;
  };
  const pull = (g) => {
    const c = at('sputta', 28, g);
    c.v.in.throttle = 1;
    run(c.P, c.v, 2.5);
    return c.v.vLong * 3.6 - 28;
  };
  const a2 = pull(2),
    a4 = pull(4);
  console.log(`28 km/h, full throttle 2.5 s: 2nd gear +${a2.toFixed(1)}, 4th gear +${a4.toFixed(1)} km/h`);
  ok(a2 > a4 * 1.8, 'wrong gear bogs down');
  const coast = (g) => {
    const c = at('bergman', 60, g);
    run(c.P, c.v, 3);
    return 60 - c.v.vLong * 3.6;
  };
  const c2 = coast(2),
    c0 = coast(0);
  console.log(`3 s off the throttle at 60 km/h: 2nd gear -${c2.toFixed(1)}, neutral -${c0.toFixed(1)} km/h`);
  ok(c2 > c0 * 2, 'engine braking');
  {
    const c = at('merle', 50, 1);
    c.v.in.throttle = 1;
    let m = 0;
    run(c.P, c.v, 4, () => {
      m = Math.max(m, c.v.rpm);
    });
    console.log(`1st gear held flat out: ${m.toFixed(0)} rpm (red line ${c.v.s.red})`);
    ok(m < c.v.s.red * 1.09, 'rev limiter holds');
  }
  for (const [id, kmh, g, surf, name] of [
    ['merle', 55, 2, 0, 'tarmac'],
    ['bergman', 45, 2, 1, 'gravel'],
    ['sputta', 45, 2, 1, 'gravel'],
  ]) {
    const c = at(id, kmh, g, surf);
    let mx = 0;
    c.v.in.steer = 1;
    run(c.P, c.v, 0.35);
    c.v.in.hand = 1;
    run(c.P, c.v, 0.55, () => {
      mx = Math.max(mx, Math.abs(beta(c.v)));
    });
    c.v.in.hand = 0;
    c.v.in.steer = 0;
    c.v.in.throttle = id === 'merle' ? 0 : 0.4;
    let t = 0,
      st = null;
    run(c.P, c.v, 3.5, (q) => {
      const b = Math.abs(beta(c.v));
      mx = Math.max(mx, b);
      if (b < 6 && c.v.vLong > 2) st ??= q;
      else if (b > 10) st = null;
      t = b;
    });
    console.log(
      `${id} on ${name}: handbrake slide reaches ${mx.toFixed(0)} deg, straight again after ${st === null ? 'no' : st.toFixed(1)} s with hands off, ends ${(c.v.vLong * 3.6).toFixed(0)} km/h`,
    );
    ok(mx > 12, `${id} slides on the handbrake`);
    ok(st !== null && t < 15, `${id} slide can be caught`);
  }
  {
    const c = at('merle', 45, 2);
    let mx = 0;
    c.v.in.steer = 1;
    run(c.P, c.v, 1);
    c.v.in.throttle = 1;
    run(c.P, c.v, 2.5, () => {
      mx = Math.max(mx, Math.abs(beta(c.v)));
    });
    console.log(`merle, full throttle mid-corner: ${mx.toFixed(0)} deg of slide`);
    const w = at('merle', 45, 2);
    let mw = 0;
    w.v.in.steer = 1;
    run(w.P, w.v, 1, null, 1);
    w.v.in.throttle = 1;
    run(
      w.P,
      w.v,
      2.5,
      () => {
        mw = Math.max(mw, Math.abs(beta(w.v)));
      },
      1,
    );
    console.log(`same in the rain: ${mw.toFixed(0)} deg`);
    ok(mw > mx * 0.9, 'rain makes it looser');
  }
}
console.log(fails ? `${fails} FAILED` : 'all driving checks passed');
process.exit(fails ? 1 : 0);
