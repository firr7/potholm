// Injected into the page by the browser tests: walk up to things, look at them, drive along roads, all through real inputs.
window.kit = (() => {
  const G = () => window.game,
    wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (f, ms = 15000, step = 60) => {
    const t = performance.now();
    while (performance.now() - t < ms) {
      const v = f();
      if (v) return v;
      await wait(step);
    }
    return null;
  };
  const face = (x, y, z) => {
    const g = G(),
      c = g.cam.position,
      dx = x - c.x,
      dy = y - c.y,
      dz = z - c.z;
    const m = g.me;
    if (m.car) return;
    m.yaw = Math.atan2(-dx, -dz);
    m.pitch = Math.atan2(dy, Math.hypot(dx, dz));
  };
  const stand = (x, z, y) => {
    const g = G(),
      f = Math.max(g.T.ground(x, z, {}).y, g.floorAt(x, (y ?? g.T.height(x, z)) + 2.2, z));
    g.me.spawn(x, f + 0.05, z);
  };
  const press = async (a, ms = 90) => {
    const i = G().input;
    i.hit.add(a);
    i.down.add(a);
    await wait(ms);
    i.down.delete(a);
    i.rel.add(a);
    await wait(40);
  };
  const hold = (a, on = true) => {
    const i = G().input;
    if (on) {
      if (!i.down.has(a)) i.hit.add(a);
      i.down.add(a);
    } else {
      i.down.delete(a);
      i.rel.add(a);
    }
  };
  const spot = (kind, f = () => true) => G().D.spots.find((s) => s.kind === kind && f(s));
  const at = async (p, d = 1.4, from = null) => {
    const a = from ?? Math.atan2(G().me.pos.x - p.x, G().me.pos.z - p.z);
    stand(p.x + Math.sin(a) * d, p.z + Math.cos(a) * d, p.y - 1);
    await wait(250);
    face(p.x, p.y, p.z);
    await wait(200);
    face(p.x, p.y, p.z);
    await wait(150);
    return document.querySelector('#prompt').textContent;
  };
  const drive = async (road, o = {}) => {
    const g = G(),
      c = g.me.car,
      v = c.v,
      r = g.T.roads.find((x) => x.id === road),
      dir = o.back ? -1 : 1;
    const near = () => {
      let b = 1e9,
        k = 0;
      for (let i = 0; i < r.n; i++) {
        const d = Math.hypot(r.x[i] - c.pos.x, r.z[i] - c.pos.z);
        if (d < b) {
          b = d;
          k = i;
        }
      }
      return k;
    };
    let i = near();
    const end = o.to ?? (dir > 0 ? r.n - 3 : 3),
      t0 = performance.now();
    let top = 0;
    while (performance.now() - t0 < (o.ms ?? 60000)) {
      i = near();
      if (dir > 0 ? i >= end : i <= end) break;
      const la = Math.max(0, Math.min(r.n - 1, i + dir * (3 + Math.round(c.speed * 0.4)))),
        q = c.quat,
        fx = -2 * (q.x * q.z + q.w * q.y),
        fz = -(1 - 2 * (q.x * q.x + q.y * q.y)),
        dx = r.x[la] - c.pos.x,
        dz = r.z[la] - c.pos.z,
        err = Math.atan2(fx * dz - fz * dx, fx * dx + fz * dz);
      hold('right', err > 0.05);
      hold('left', err < -0.05);
      let cv = 0;
      for (let k = 0; k < 14 + c.speed; k++) {
        const j = i + dir * k;
        if (j >= 0 && j < r.n) cv = Math.max(cv, Math.abs(r.cv[j]));
      }
      const lim = Math.min(o.v ?? 16, Math.sqrt(4 / Math.max(cv, 1e-4)));
      hold('fwd', c.speed < lim);
      hold('back', c.speed > lim + 2);
      if (v.s.gearbox !== 'auto') {
        if (v.gear < 1) g.shift(v, 1);
        else if (v.rpm > v.s.red * 0.86 && v.gear < v.s.gears.length) g.shift(v, 1);
        else if (v.gear > 1 && v.rpm < v.s.red * 0.34) g.shift(v, -1);
      }
      top = Math.max(top, c.speed);
      await wait(30);
    }
    for (const a of ['fwd', 'back', 'left', 'right']) hold(a, false);
    return { i, end, top: +(top * 3.6).toFixed(0), done: dir > 0 ? i >= end : i <= end };
  };
  const stop = async () => {
    hold('back');
    hold('jump');
    await until(() => G().me.car.speed < 0.3, 8000);
    hold('back', false);
    hold('jump', false);
    await wait(100);
  };
  const start = async () => {
    const v = G().me.car.v;
    if (!v.engine) {
      hold('ignition');
      await until(() => v.engine, 9000);
      hold('ignition', false);
    }
    return v.engine;
  };
  const getIn = async (c, bit = 0) => {
    const P = c.model.parts['door' + bit].handle,
      p = c.place(...P),
      o = c.place(P[0] * 2.2, P[1], P[2]);
    stand(o.x, o.z, c.pos.y);
    await wait(200);
    face(p.x, p.y, p.z);
    await wait(250);
    await press('enter');
    return !!(await until(() => G().me.car === c, 5000));
  };
  return {
    wait,
    until,
    face,
    stand,
    press,
    hold,
    spot,
    at,
    drive,
    stop,
    start,
    getIn,
    prompt: () => document.querySelector('#prompt').textContent,
    toasts: () => [...document.querySelectorAll('#toasts p')].map((p) => p.textContent).join(' / '),
    mycar: () => [...G().cars.values()].find((c) => c.o.o === app.ses.pid),
  };
})();
