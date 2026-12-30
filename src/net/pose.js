// Binary format for the fast stream: who is where, plus every car and loose item this peer simulates.
const Q = 32767,
  buf = new ArrayBuffer(4096),
  dv = new DataView(buf);
let o = 0;
const f32 = (v) => {
    dv.setFloat32(o, v, true);
    o += 4;
  },
  i16 = (v) => {
    dv.setInt16(o, Math.max(-32768, Math.min(32767, Math.round(v))), true);
    o += 2;
  },
  u16 = (v) => {
    dv.setUint16(o, v, true);
    o += 2;
  },
  u8 = (v) => {
    dv.setUint8(o, Math.max(0, Math.min(255, Math.round(v))));
    o += 1;
  },
  i8 = (v) => {
    dv.setInt8(o, Math.max(-127, Math.min(127, Math.round(v))));
    o += 1;
  };
/** p: {sl,t,x,y,z,yaw,pitch,anim,car,vx,vz, tool} cars: [{id,p,q,v,av,steer,rpm,flags,thr,wh:[4],spin:[4]}] items: [{id,p,q}] */
export function encodePose(p, cars, items) {
  o = 0;
  u8(1);
  u8(p.sl);
  dv.setUint32(o, p.t >>> 0, true);
  o += 4;
  f32(p.x);
  f32(p.y);
  f32(p.z);
  i16(p.yaw * 5000);
  i16(p.pitch * 5000);
  u8(p.anim);
  u8(p.tool ?? 0);
  f32(p.ax ?? 0);
  f32(p.az ?? 0);
  u8(cars.length);
  for (const c of cars) {
    u16(c.id);
    f32(c.p.x);
    f32(c.p.y);
    f32(c.p.z);
    i16(c.q.x * Q);
    i16(c.q.y * Q);
    i16(c.q.z * Q);
    i16(c.q.w * Q);
    i16(c.v.x * 200);
    i16(c.v.y * 200);
    i16(c.v.z * 200);
    i16(c.av.x * 1000);
    i16(c.av.y * 1000);
    i16(c.av.z * 1000);
    i8(c.steer * 150);
    u8(c.rpm / 40);
    u8(c.flags);
    i8(c.load * 80);
    for (const w of c.wh) u8(w * 500);
    for (const s of c.spin) i16(s * 100);
    u8(c.slip * 50);
    i8(c.gear);
  }
  const n = Math.min(items.length, 60);
  u8(n);
  for (let i = 0; i < n; i++) {
    const c = items[i];
    u16(c.id);
    f32(c.p.x);
    f32(c.p.y);
    f32(c.p.z);
    i16(c.q.x * Q);
    i16(c.q.y * Q);
    i16(c.q.z * Q);
    i16(c.q.w * Q);
  }
  return new Uint8Array(buf.slice(0, o));
}
export function decodePose(u) {
  const d = new DataView(u.buffer, u.byteOffset, u.byteLength);
  let k = 0;
  const F = () => {
      const v = d.getFloat32(k, true);
      k += 4;
      return v;
    },
    I = () => {
      const v = d.getInt16(k, true);
      k += 2;
      return v;
    },
    U = () => {
      const v = d.getUint16(k, true);
      k += 2;
      return v;
    },
    B = () => d.getUint8(k++),
    S = () => d.getInt8(k++),
    V = () => ({ x: F(), y: F(), z: F() }),
    QQ = () => ({ x: I() / Q, y: I() / Q, z: I() / Q, w: I() / Q });
  if (B() !== 1) return null;
  const p = { sl: B(), t: d.getUint32(k, true) };
  k += 4;
  Object.assign(p, V(), { yaw: I() / 5000, pitch: I() / 5000, anim: B(), tool: B(), ax: F(), az: F() });
  const cars = [],
    items = [];
  for (let n = B(); n > 0; n--)
    cars.push({
      id: U(),
      p: V(),
      q: QQ(),
      v: { x: I() / 200, y: I() / 200, z: I() / 200 },
      av: { x: I() / 1000, y: I() / 1000, z: I() / 1000 },
      steer: S() / 150,
      rpm: B() * 40,
      flags: B(),
      load: S() / 80,
      wh: [B() / 500, B() / 500, B() / 500, B() / 500],
      spin: [I() / 100, I() / 100, I() / 100, I() / 100],
      slip: B() / 50,
      gear: S(),
    });
  for (let n = B(); n > 0; n--) items.push({ id: U(), p: V(), q: QQ() });
  return { p, cars, items };
}
/** Buffers samples from one sender and plays them back slightly in the past. */
export class Track {
  constructor() {
    this.s = [];
  }
  push(t, v) {
    const a = this.s;
    if (a.length && t <= a[a.length - 1].t) {
      if (a[a.length - 1].t - t > 3000) a.length = 0;
      else return;
    }
    a.push({ t, v });
    if (a.length > 30) a.shift();
  }
  /** Returns [older, newer, mix 0..1+] or null. Mix above 1 means extrapolating. */
  at(t) {
    const a = this.s;
    if (!a.length) return null;
    let i = a.length - 1;
    while (i > 0 && a[i].t > t) i--;
    const p = a[i],
      n = a[i + 1];
    if (!n) return [p.v, p.v, 0, Math.min(250, Math.max(0, t - p.t)) / 1000];
    return [p.v, n.v, Math.max(0, (t - p.t) / (n.t - p.t)), 0];
  }
}
/** Estimates the difference between a sender's clock and ours from the fastest packets. */
export class Clock {
  constructor() {
    this.off = null;
  }
  see(t, now) {
    const d = now - t;
    if (this.off === null || d < this.off || Math.abs(d - this.off) > 4000) this.off = d;
    else this.off += Math.min(0.4, (d - this.off) * 0.01);
  }
  at(now, delay) {
    return now - (this.off ?? 0) - delay;
  }
}
