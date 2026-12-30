// The rules. One copy runs in the host's browser (or in Node for tests) and is the only thing allowed to change
// money, ownership, jobs and time. Everyone, the host included, talks to it through act().
import { clamp, qYaw, rng, round } from '../core/math.js';
import { CARS, PARTS } from '../data/cars.js';
import * as D from '../data/items.js';
import { PLACES, PLOT } from '../world/layout.js';
import { Jobs } from './jobs.js';

export const MAX_PLAYERS = 8,
  SAVE_VERSION = 1,
  POCKETS = 8;
const COLS = ['meta', 'players', 'houses', 'cars', 'items', 'furn', 'jobs', 'trees'];
const DAY_RATE = 0.6; // game minutes per real second: a day lasts 40 minutes

export class Host {
  /** env: places taken from the world draft. out(pid|null, msg): deliver to one player or everyone. */
  constructor({ env, state = null, out, version = 'dev', dbg = false }) {
    this.env = env;
    this.out = out;
    this.version = version;
    this.dbg = dbg;
    this.dirty = new Map();
    this.sent = {};
    this.R = rng((Math.random() * 1e9) | 0);
    this.acc = 0;
    this.S = state ? this.upgrade(state) : this.fresh();
    for (const c of COLS) this.sent[c] = {};
    this.jobs = new Jobs(this);
    if (!state) this.stock();
    this.jobs.fill(true);
    for (const p of Object.values(this.S.players)) {
      p.on = false;
      p.rd = false;
      p.car = 0;
      p.zz = 0;
    }
    for (const c of Object.values(this.S.cars)) {
      c.seats = c.seats.map(() => '');
      c.sim = '';
      c.en = 0;
      c.test = null;
    }
    for (const i of Object.values(this.S.items))
      if (i.l === 'h') {
        const p = this.S.players[i.by],
          a = p?._pos ?? [0, 30, 0];
        Object.assign(i, { l: 'w', p: [a[0], a[1] + 0.5, a[2]], q: [0, 0, 0, 1], by: '', sim: '' });
        if (p) p.hold = 0;
      }
    for (const c of COLS) for (const id in this.S[c]) this.touch(c, id);
  }
  fresh() {
    const S = {
      meta: { m: { t: 8.5 * 60, day: 1, rain: 0, nid: 10, phase: 'lobby', now: 0, host: '', deliv: [] } },
      players: {},
      houses: {},
      cars: {},
      items: {},
      furn: {},
      jobs: {},
      trees: {},
    };
    for (let i = 0; i < 8; i++) S.houses[i] = { o: '', perm: {}, li: 1, dr: 0 };
    this.env.chop.forEach((t, i) => (S.trees[i] = { st: 0, hp: 1, dir: 0, seg: 0, who: {} }));
    return S;
  }
  upgrade(s) {
    s = JSON.parse(JSON.stringify(s));
    for (const c of COLS) s[c] ??= {};
    this.env.chop.forEach((t, i) => (s.trees[i] ??= { st: 0, hp: 1, dir: 0, seg: 0, who: {} }));
    s.meta.m.phase = 'lobby';
    s.meta.m.deliv ??= [];
    return s;
  }
  export() {
    return {
      save: SAVE_VERSION,
      version: this.version,
      savedAt: Date.now(),
      state: JSON.parse(JSON.stringify(this.S)),
    };
  }
  static check(o) {
    if (!o || o.save !== SAVE_VERSION || !o.state?.meta?.m || !o.state.players)
      throw new Error('This file is not a Potholm save.');
    return o.state;
  }

  get m() {
    return this.S.meta.m;
  }
  id() {
    return this.S.meta.m.nid++;
  }
  touch(c, id) {
    let s = this.dirty.get(c);
    if (!s) this.dirty.set(c, (s = new Set()));
    s.add(String(id));
  }
  ev(t, d = {}, to = null) {
    this.out(to, { k: 'ev', t, ...d });
  }
  slip(pid, lines, total) {
    this.ev('slip', { lines, total }, pid);
  }
  add(c, o) {
    const id = this.id();
    this.S[c][id] = o;
    this.touch(c, id);
    return id;
  }
  del(c, id) {
    delete this.S[c][id];
    this.touch(c, id);
  }
  money(pid, amt, why) {
    const p = this.S.players[pid];
    if (!p) return;
    p.m = round(p.m + amt, 1);
    if (amt > 0) p.earned = round((p.earned || 0) + amt, 1);
    this.touch('players', pid);
    if (why) this.ev('money', { amt: round(amt, 1), why }, pid);
  }
  pay(pid, amt) {
    const p = this.S.players[pid];
    if (p.m + 1e-6 < amt) throw `You need ${round(amt, 1)} mk, you have ${p.m} mk.`;
    p.m = round(p.m - amt, 1);
    this.touch('players', pid);
  }

  // ---- who is here
  join(pid, info) {
    const S = this.S;
    let p = S.players[pid];
    if (p?.on) return { err: 'dup' };
    const online = Object.values(S.players).filter((q) => q.on).length;
    if (online >= MAX_PLAYERS) return { err: 'full' };
    if (!p) {
      p = S.players[pid] = { n: 'Player', c: 0, m: D.START_MONEY, h: -1, hold: 0, car: 0, seat: 0, _pos: null };
    }
    if (p._key && info.key !== p._key) return { err: 'key' };
    p._key = info.key ?? p._key;
    const slots = new Set(
      Object.values(S.players)
        .filter((q) => q.on)
        .map((q) => q.sl),
    );
    p.sl = 0;
    while (slots.has(p.sl)) p.sl++;
    p.n = String(info.name || p.n).slice(0, 16);
    p.c = info.color ?? p.c;
    p.on = true;
    p.rd = false;
    p.zz = 0;
    if (!this.m.host) {
      this.m.host = pid;
      this.touch('meta', 'm');
    }
    if (p.h < 0) {
      const taken = Object.values(S.players)
        .filter((q) => q !== p)
        .map((q) => q.h);
      for (let i = 0; i < 8; i++)
        if (!taken.includes(i)) {
          this.assign(pid, i);
          break;
        }
    }
    this.touch('players', pid);
    this.ev('note', { m: `${p.n} is here.` });
    return { ok: true };
  }
  leave(pid) {
    const S = this.S,
      p = S.players[pid];
    if (!p?.on) return;
    this.exitCar(pid);
    if (p.hold) this.release(pid);
    p.on = false;
    p.rd = false;
    p.zz = 0;
    this.touch('players', pid);
    for (const c in S.cars)
      if (S.cars[c].sim === pid) {
        S.cars[c].sim = '';
        S.cars[c].en = 0;
        this.touch('cars', c);
      }
    for (const i in S.items)
      if (S.items[i].sim === pid) {
        S.items[i].sim = '';
        this.touch('items', i);
      }
    this.jobs.left(pid);
    this.ev('note', { m: `${p.n} left. Their house stays theirs.` });
  }
  assign(pid, h) {
    // give a house (lobby choice, or first free one)
    const S = this.S,
      p = S.players[pid],
      H = S.houses[h];
    if (!H || (H.o && H.o !== pid)) throw 'Somebody already lives there.';
    if (p.h === h) return;
    if (p.h >= 0) {
      if (Object.values(S.furn).some((f) => f.h === p.h) && this.m.phase === 'play')
        throw 'Your furniture is already unpacked. Stay a while.';
      const old = p.h;
      S.houses[old].o = '';
      S.houses[old].perm = {};
      this.touch('houses', old);
      for (const f in S.furn) if (S.furn[f].h === old) this.del('furn', f);
      for (const c in S.cars) if (S.cars[c].o === pid && S.cars[c].gift) this.del('cars', c);
    }
    p.h = h;
    H.o = pid;
    this.touch('houses', h);
    this.touch('players', pid);
    const P = this.env.plots[h];
    this.add('furn', { d: 'mattress', h, p: [-7.55, 0.36, 4.7], r: 0, on: 0 });
    this.add('furn', { d: 'tablelamp', h, p: [-6.3, 0.36, 3.9], r: 0, on: 0 });
    this.add('furn', { d: 'stool', h, p: [-5.6, 0.36, 9.6], r: 0, on: 0 });
    const s = P.carSpot;
    this.add(
      'cars',
      this.car('sputta', {
        o: pid,
        c: CARS.sputta.colors[h % 5],
        rusty: 1,
        gift: 1,
        p: [s.x, s.y + 0.05, s.z],
        yaw: s.yaw,
        wear: { battery: 0.42, oil: 0.3, coolant: 0.45, plugs: 0.28, belt: 0.5 },
        fuel: 11,
        dirt: 0.6,
        dmg: [0.25, 0.1, 0.12, 0.3],
      }),
    );
  }
  car(model, o = {}) {
    const q = qYaw(o.yaw ?? 0);
    return {
      m: model,
      o: o.o ?? '',
      c: o.c ?? CARS[model].colors[0],
      ru: o.rusty ? 1 : 0,
      gift: o.gift ? 1 : 0,
      p: o.p,
      q: [0, q.y, 0, q.w],
      seats: Array(CARS[model].seats).fill(''),
      dm: 0,
      li: 0,
      hb: 1,
      fuel: o.fuel ?? CARS[model].tank * 0.6,
      w: { battery: 1, oil: 1, coolant: 1, plugs: 1, belt: 1, ...o.wear },
      dirt: o.dirt ?? 0,
      dmg: o.dmg ?? [0, 0, 0, 0],
      sale: o.sale ?? null,
      lend: {},
      taxi: 0,
      sim: '',
      odo: o.odo ?? 0,
      test: null,
    };
  }
  stock() {
    const E = this.env;
    E.slots.new.forEach((s, i) =>
      this.add(
        'cars',
        this.car(s.model, {
          c: CARS[s.model].colors[i % 5],
          p: [s.x, s.y + 0.03, s.z],
          yaw: s.yaw,
          sale: { lot: 'new', slot: i, price: CARS[s.model].price },
          fuel: 14,
        }),
      ),
    );
    E.slots.used.forEach((_, i) => this.stockUsed(i));
  }
  stockUsed(i) {
    const s = this.env.slots.used[i],
      R = this.R,
      model = ['bergman', 'harrow', 'dobbin', 'sputta', 'merle', 'aurelin'][i === 3 ? R.int(0, 5) : i],
      cond = R.range(0.25, 0.62),
      v = () => clamp(cond + R.range(-0.22, 0.25), 0.05, 1),
      price = Math.round((CARS[model].price * (0.3 + cond * 0.42)) / 10) * 10;
    this.add(
      'cars',
      this.car(model, {
        c: R.pick(CARS[model].colors),
        rusty: cond < 0.45,
        p: [s.x, s.y + 0.03, s.z],
        yaw: s.yaw,
        wear: { battery: v(), oil: v(), coolant: v(), plugs: v(), belt: v() },
        dirt: R.range(0.2, 0.7),
        dmg: [R() * (0.7 - cond), R() * (0.7 - cond), R() * 0.35, R() * 0.35],
        sale: { lot: 'used', slot: i, price },
        fuel: R.range(4, 9),
        odo: Math.round(R.range(60, 210)) * 1000,
      }),
    );
  }

  // ---- requests
  act(pid, n, a = {}) {
    const p = this.S.players[pid];
    if (!p?.on) return { ok: false, msg: 'Not in this party.' };
    const f = A[n] ?? this.jobs.A[n];
    if (!f) return { ok: false, msg: 'Unknown action.' };
    try {
      const r = f.call(this, pid, p, a);
      return { ok: true, ...(typeof r === 'string' ? { msg: r } : r) };
    } catch (e) {
      if (typeof e === 'string') return { ok: false, msg: e };
      console.error('act', n, e);
      return { ok: false, msg: 'That did not work.' };
    }
  }
  item(i) {
    const it = this.S.items[i];
    if (!it) throw 'It is gone.';
    return it;
  }
  getCar(c) {
    const o = this.S.cars[c];
    if (!o) throw 'That car is gone.';
    return o;
  }
  mayCar(pid, o) {
    return o.o === pid || o.lend[pid] || (o.test && o.test.pid === pid);
  }
  mayHouse(pid, h) {
    const H = this.S.houses[h];
    return H && (H.o === pid || H.perm[pid]);
  }
  newItem(d, o = {}) {
    return this.add('items', { d, l: 'w', p: o.p ?? [0, 0, 0], q: o.q ?? [0, 0, 0, 1], by: '', sim: '', ...o });
  }
  give(pid, d, o = {}) {
    const p = this.S.players[pid];
    const i = this.newItem(d, { ...o, l: 'h', by: pid });
    if (p.hold) {
      const at = p._pos ?? [0, 0, 0];
      Object.assign(this.S.items[i], { l: 'w', by: '', p: [at[0], at[1] + 0.4, at[2]], sim: pid });
    } else {
      p.hold = i;
      this.touch('players', pid);
    }
    return i;
  }
  release(pid) {
    const p = this.S.players[pid],
      it = this.S.items[p.hold];
    if (it) {
      const a = p._pos ?? [0, 0, 0];
      Object.assign(it, { l: 'w', by: '', p: [a[0], a[1] + 0.6, a[2]], q: [0, 0, 0, 1], sim: '' });
      this.touch('items', p.hold);
    }
    p.hold = 0;
    this.touch('players', pid);
  }
  exitCar(pid) {
    const p = this.S.players[pid];
    if (!p.car) return;
    const o = this.S.cars[p.car];
    if (o) {
      o.seats = o.seats.map((x) => (x === pid ? '' : x));
      this.touch('cars', p.car);
    }
    p.car = 0;
    p.seat = 0;
    this.touch('players', pid);
  }
  setPos(pid, pos) {
    const p = this.S.players[pid];
    if (p) p._pos = pos;
  }
  put(spot, spread = 0.6) {
    return [
      spot.x + (this.R() - 0.5) * spread * 2,
      spot.y + 0.5 + this.R() * 0.5,
      spot.z + (this.R() - 0.5) * spread * 2,
    ];
  }

  // ---- clock
  tick(dt) {
    const m = this.m;
    m.now += dt;
    this.acc += dt;
    if (m.phase === 'play') {
      m.t += dt * DAY_RATE;
      if (m.t >= 1440) {
        m.t -= 1440;
        m.day++;
        this.newDay();
      }
      this.weather(dt);
    }
    if (this.acc > 1) {
      this.acc = 0;
      this.touch('meta', 'm');
      this.slow();
    }
  }
  weather(dt) {
    const m = this.m;
    this.rainT = (this.rainT ?? 200) - dt;
    if (this.rainT <= 0) {
      const wet = (this.rainGoal ?? 0) > 0;
      this.rainGoal = wet ? 0 : this.R() < 0.75 ? this.R.range(0.45, 1) : 0;
      this.rainT = wet ? this.R.range(260, 620) : this.R.range(90, 240);
    }
    const g = this.rainGoal ?? 0;
    m.rain = round(clamp(m.rain + clamp(g - m.rain, -dt / 25, dt / 25), 0, 1), 3);
  }
  newDay() {
    const have = new Set(
      Object.values(this.S.cars)
        .filter((c) => c.sale?.lot === 'used')
        .map((c) => c.sale.slot),
    );
    this.env.slots.used.forEach((_, i) => {
      if (!have.has(i)) this.stockUsed(i);
    });
  }
  slow() {
    const m = this.m,
      S = this.S;
    if (m.deliv.length) {
      m.deliv = m.deliv.filter((d) => {
        if (d.at > m.now) return true;
        const spot = this.env.plots[d.h].drop;
        this.newItem(d.d, { v: d.v, p: this.put(spot, 1.2) });
        this.ev('note', { m: `Delivery: ${D.itemName(d)} is on your drive.` }, d.pid);
        return false;
      });
    }
    for (const c in S.cars) {
      const o = S.cars[c];
      if (o.test && (m.now > o.test.until || !S.players[o.test.pid]?.on))
        this.endTest(c, 'Test drive over. The car went back to the lot.');
      if (m.rain > 0.3 && o.dirt > 0.02 && !o.sale) {
        o.dirt = round(o.dirt - 0.002 * m.rain, 3);
        this.touch('cars', c);
      }
    }
    this.jobs.slow();
    const on = Object.values(S.players).filter((p) => p.on);
    if (on.length && on.every((p) => p.zz)) {
      if (m.t > 420) {
        m.day++;
        this.newDay();
      }
      m.t = 420;
      m.rain = 0;
      this.rainGoal = 0;
      this.rainT = 400;
      for (const pid in S.players)
        if (S.players[pid].zz) {
          S.players[pid].zz = 0;
          this.touch('players', pid);
        }
      this.ev('morning', { m: `Morning, day ${m.day}.` });
    }
  }
  endTest(c, msg) {
    const o = this.S.cars[c],
      s = this.env.slots[o.sale.lot][o.sale.slot],
      pid = o.test.pid,
      q = qYaw(s.yaw);
    o.seats.forEach((x) => x && this.exitCar(x));
    Object.assign(o, {
      test: null,
      p: [s.x, s.y + 0.05, s.z],
      q: [0, q.y, 0, q.w],
      sim: '',
      en: 0,
      dm: 0,
      li: 0,
      hb: 1,
      tp: (o.tp || 0) + 1,
    });
    this.touch('cars', c);
    this.ev('note', { m: msg }, pid);
  }

  // ---- replication: only fields that changed since the last send
  flush() {
    if (!this.dirty.size) return;
    const c = {};
    let any = false;
    for (const [col, ids] of this.dirty)
      for (const id of ids) {
        const o = this.S[col][id];
        if (!o) {
          if (this.sent[col][id]) {
            delete this.sent[col][id];
            (c[col] ??= {})[id] = null;
            any = true;
          }
          continue;
        }
        const prev = (this.sent[col][id] ??= {});
        let d = null;
        for (const k in o) {
          if (k[0] === '_') continue;
          const j = JSON.stringify(o[k]);
          if (prev[k] !== j) {
            prev[k] = j;
            (d ??= {})[k] = o[k];
          }
        }
        if (d) {
          (c[col] ??= {})[id] = d;
          any = true;
        }
      }
    this.dirty.clear();
    if (any) this.out(null, { k: 'patch', c });
  }
  snapshot() {
    const o = {};
    for (const c of COLS) {
      o[c] = {};
      for (const id in this.S[c]) {
        const e = this.S[c][id],
          q = {};
        for (const k in e) if (k[0] !== '_') q[k] = e[k];
        o[c][id] = q;
      }
    }
    return JSON.parse(JSON.stringify(o));
  }
}

/** Every request a player can make, apart from the ones in jobs.js. `this` is the Host. Throwing a string refuses politely. */
const A = {
  profile(pid, p, a) {
    if (a.n) p.n = String(a.n).slice(0, 16);
    if (a.c !== undefined) p.c = clamp(a.c | 0, 0, 11);
    if (a.rd !== undefined) p.rd = !!a.rd;
    this.touch('players', pid);
  },
  house(pid, p, a) {
    this.assign(pid, a.h | 0);
  },
  start(pid) {
    if (pid !== this.m.host) throw 'Only the host can start.';
    this.m.phase = 'play';
    this.touch('meta', 'm');
    this.ev('start', {});
  },
  chat(pid, p, a) {
    const m = String(a.m ?? '')
      .slice(0, 160)
      .trim();
    if (m) this.ev('chat', { n: p.n, c: p.c, m, pid });
  },
  give(pid, p, a) {
    const q = this.S.players[a.to],
      amt = Math.floor(+a.amt || 0);
    if (!q?.on || a.to === pid) throw 'They are not here.';
    if (amt < 1) throw 'How much?';
    this.pay(pid, amt);
    this.money(a.to, amt, `from ${p.n}`);
    return `You gave ${q.n} ${amt} mk.`;
  },
  // ---- things
  take(pid, p, a) {
    const it = this.item(a.i);
    if (p.hold) throw 'Your hands are full.';
    if (it.l === 'h' || it.l === 'i') throw 'Someone else has it.';
    Object.assign(it, { l: 'h', by: pid, sim: '', car: 0 });
    p.hold = +a.i;
    if (it.who) it.who[pid] = 1;
    this.jobs.touched(pid, it);
    this.touch('items', a.i);
    this.touch('players', pid);
  },
  drop(pid, p, a) {
    if (p.hold !== +a.i) throw 'You are not holding that.';
    const it = this.item(a.i);
    Object.assign(it, { l: 'w', by: '', p: a.p.map((v) => round(v, 3)), q: a.q.map((v) => round(v, 4)), sim: pid });
    p.hold = 0;
    this.touch('items', a.i);
    this.touch('players', pid);
    this.jobs.dropped(pid, +a.i, it);
  },
  stow(pid, p, a) {
    if (p.hold !== +a.i) throw 'You are not holding that.';
    const it = this.item(a.i);
    this.getCar(a.car);
    Object.assign(it, {
      l: 'c',
      by: '',
      car: +a.car,
      p: a.p.map((v) => round(v, 3)),
      q: a.q.map((v) => round(v, 4)),
      sim: '',
    });
    p.hold = 0;
    this.touch('items', a.i);
    this.touch('players', pid);
  },
  spill(pid, p, a) {
    const it = this.item(a.i);
    if (it.l !== 'c') return;
    Object.assign(it, { l: 'w', car: 0, p: a.p, q: a.q, sim: pid });
    this.touch('items', a.i);
  },
  rest(pid, p, a) {
    for (const [i, pos, q] of a.l) {
      const it = this.S.items[i];
      if (it && it.l === 'w' && it.sim === pid) {
        it.p = pos;
        it.q = q;
        this.touch('items', i);
        this.jobs.dropped(pid, +i, it);
      }
    }
  },
  claimItem(pid, p, a) {
    const it = this.item(a.i);
    if (it.l === 'w' && it.sim !== pid) {
      it.sim = pid;
      this.touch('items', a.i);
    }
  },
  pocket(pid, p, a) {
    const it = this.item(p.hold || -1);
    if (!D.ITEMS[it.d]?.pocket) throw 'That does not fit in a pocket.';
    if (Object.values(this.S.items).filter((q) => q.l === 'i' && q.by === pid).length >= POCKETS)
      throw 'Your pockets are full.';
    it.l = 'i';
    it.by = pid;
    this.touch('items', p.hold);
    p.hold = 0;
    this.touch('players', pid);
  },
  draw(pid, p, a) {
    const it = this.item(a.i);
    if (it.l !== 'i' || it.by !== pid) throw 'Not in your pockets.';
    if (p.hold) {
      const h = this.item(p.hold);
      if (!D.ITEMS[h.d]?.pocket) throw 'Put that down first.';
      h.l = 'i';
      h.by = pid;
      this.touch('items', p.hold);
    }
    it.l = 'h';
    p.hold = +a.i;
    this.touch('items', a.i);
    this.touch('players', pid);
  },
  handover(pid, p, a) {
    const it = this.item(a.i),
      q = this.S.players[a.to];
    if (p.hold !== +a.i) throw 'You are not holding that.';
    if (!q?.on || q.hold) throw 'Their hands are full.';
    it.by = a.to;
    if (it.who) it.who[a.to] = 1;
    q.hold = +a.i;
    p.hold = 0;
    this.touch('items', a.i);
    this.touch('players', pid);
    this.touch('players', a.to);
    this.ev('note', { m: `${p.n} handed you: ${D.itemName(it)}.` }, a.to);
  },
  // ---- shops
  buy(pid, p, a) {
    const k = a.k,
      def = D.ITEMS[k] ?? D.FURN[k];
    if (!def || def.shop !== a.shop) throw 'We do not sell that.';
    if (a.del && p.h < 0) throw 'Where should we deliver it?';
    const n = clamp(a.n | 0 || 1, 1, 10),
      fee = a.del ? Math.max(D.DELIVERY_MIN, Math.round(def.price * n * D.DELIVERY_FEE)) : 0,
      total = def.price * n + fee;
    this.pay(pid, total);
    const furn = !!D.FURN[k],
      lines = [[`${n > 1 ? n + ' x ' : ''}${def.n}`, def.price * n]];
    if (fee) lines.push(['Delivery', fee]);
    for (let i = 0; i < n; i++) {
      const o = furn ? { d: 'box', v: k } : { d: k, ...(k === 'jerrycan' ? { v: 5 } : def.part ? { v: 1 } : {}) };
      if (a.del) this.m.deliv.push({ ...o, h: p.h, pid, at: this.m.now + 40 + i * 2 });
      else this.newItem(o.d, { v: o.v, p: this.put(this.env.bays[a.shop], 0.7) });
    }
    this.touch('meta', 'm');
    this.slip(pid, lines, total);
    return a.del ? 'It will be on your drive in under a minute.' : 'It is waiting at the pick-up bay outside.';
  },
  resell(pid, p, a) {
    const it = this.item(p.hold || -1),
      k = it.d === 'box' ? it.v : it.d,
      def = D.ITEMS[k] ?? D.FURN[k];
    if (def.shop !== a.shop || !def.price) throw 'We do not take those here.';
    const v = Math.round(def.price * D.RESALE * (def.part ? (it.v ?? 1) : 1));
    this.del('items', p.hold);
    p.hold = 0;
    this.money(pid, v, `sold ${def.n}`);
    this.slip(pid, [[def.n, v]], v);
  },
  // ---- home
  place(pid, p, a) {
    const it = this.item(p.hold || -1);
    if (it.d !== 'box') throw 'Nothing to unpack.';
    const h = this.checkPlace(pid, a, it.v);
    this.del('items', p.hold);
    p.hold = 0;
    this.touch('players', pid);
    this.add('furn', { d: it.v, h, p: a.p.map((v) => round(v, 3)), r: round(a.r, 3), on: 0 });
    this.ev('sfx', { s: 'place', h });
  },
  move(pid, p, a) {
    const f = this.S.furn[a.f];
    if (!f) throw 'It is gone.';
    if (!this.mayHouse(pid, f.h)) throw 'Not your house.';
    const h = this.checkPlace(pid, a, f.d);
    Object.assign(f, { h, p: a.p.map((v) => round(v, 3)), r: round(a.r, 3) });
    this.touch('furn', a.f);
    this.ev('sfx', { s: 'place', h });
  },
  pack(pid, p, a) {
    const f = this.S.furn[a.f];
    if (!f) throw 'It is gone.';
    if (!this.mayHouse(pid, f.h)) throw 'Not your house.';
    if (p.hold) throw 'Your hands are full.';
    this.del('furn', a.f);
    this.give(pid, 'box', { v: f.d });
  },
  sellfurn(pid, p, a) {
    const f = this.S.furn[a.f];
    if (!f) throw 'It is gone.';
    if (this.S.houses[f.h].o !== pid) throw 'Only the owner can sell things.';
    const v = Math.round(D.FURN[f.d].price * D.RESALE);
    this.del('furn', a.f);
    this.money(pid, v, `sold ${D.FURN[f.d].n}`);
  },
  use(pid, p, a) {
    const f = this.S.furn[a.f];
    if (!f) return;
    const k = D.FURN[f.d].f;
    if (k === 'bed') {
      p.zz = p.zz ? 0 : 1;
      this.touch('players', pid);
      const w = Object.values(this.S.players).filter((q) => q.on && !q.zz).length;
      return p.zz && w ? `Zzz. Waiting for ${w} more to go to bed.` : undefined;
    }
    if (k === 'bbq' && f.on && p.hold && D.ITEMS[this.item(p.hold).d].fish) {
      const it = this.item(p.hold);
      if (it.gr) throw 'It is done. More would be cremation.';
      if (it.d === 'fish_boot') throw 'You grill the boot. It does not help.';
      it.gr = 1;
      this.touch('items', p.hold);
      this.ev('sfx', { s: 'sizzle' }, pid);
      return 'Grilled. The station pays more for that.';
    }
    if (['lamp', 'tv', 'radio', 'fire', 'bbq', 'fridge'].includes(k)) {
      f.on = k === 'radio' ? (f.on + 1) % 4 : f.on ? 0 : 1;
      this.touch('furn', a.f);
      if (k === 'fridge' && f.on)
        return this.R.pick([
          'Half a sausage and a car battery. Why.',
          'Cheese, mustard, and a fish with a name tag.',
          'One egg. It looks back at you.',
          'Four jars of pickles. No other food.',
          'The light works. That is about it.',
        ]);
    }
  },
  perm(pid, p, a) {
    if (p.h < 0) return;
    const H = this.S.houses[p.h];
    if (a.on) H.perm[a.to] = 1;
    else delete H.perm[a.to];
    this.touch('houses', p.h);
    this.ev(
      'note',
      { m: a.on ? `${p.n} lets you decorate their house.` : `${p.n} took back the decorating key.` },
      a.to,
    );
  },
  door(pid, p, a) {
    const H = this.S.houses[a.h];
    if (!H) return;
    H.dr ^= 1 << (a.b | 0);
    this.touch('houses', a.h);
  },
  hlight(pid, p, a) {
    const H = this.S.houses[a.h];
    if (!H) return;
    H.li = H.li ? 0 : 1;
    this.touch('houses', a.h);
  },
  // ---- cars
  enter(pid, p, a) {
    const o = this.getCar(a.c),
      s = a.s | 0;
    if (p.car) this.exitCar(pid);
    if (s >= o.seats.length || o.seats[s]) throw 'That seat is taken.';
    o.seats[s] = pid;
    p.car = +a.c;
    p.seat = s;
    if (s === 0) {
      o.sim = pid;
    }
    this.touch('cars', a.c);
    this.touch('players', pid);
  },
  exit(pid, p) {
    const c = p.car;
    this.exitCar(pid);
    const o = this.S.cars[c];
    if (o?.test?.pid === pid && !o.seats[0]) {
      const s = this.env.slots[o.sale.lot][o.sale.slot];
      if (Math.hypot(o.p[0] - s.x, o.p[2] - s.z) < 40) this.endTest(c, 'Thanks for bringing it back. Interested?');
    }
  },
  carstat(pid, p, a) {
    const o = this.S.cars[a.c];
    if (!o || (o.sim !== pid && o.sim)) return;
    for (const k of ['p', 'q', 'fuel', 'dirt', 'dmg', 'odo', 'hb', 'li', 'en']) if (a[k] !== undefined) o[k] = a[k];
    if (a.w)
      for (const k in PARTS)
        if (o.w[k] >= 0 && a.w[k] !== undefined) o.w[k] = clamp(round(Math.min(o.w[k], a.w[k]), 4), 0, 1);
    this.touch('cars', a.c);
  },
  carclaim(pid, p, a) {
    const o = this.S.cars[a.c];
    if (o && !o.seats[0] && o.sim !== pid) {
      o.sim = pid;
      this.touch('cars', a.c);
    }
  },
  cardoor(pid, p, a) {
    const o = this.getCar(a.c);
    o.dm ^= 1 << (a.b | 0);
    this.touch('cars', a.c);
  },
  carlight(pid, p, a) {
    const o = this.getCar(a.c);
    o.li = o.li ? 0 : 1;
    this.touch('cars', a.c);
  },
  cartune(pid, p, a) {
    const o = this.getCar(a.c);
    o.rad = ((o.rad || 0) + 1) % 4;
    this.touch('cars', a.c);
  },
  lend(pid, p, a) {
    const o = this.getCar(a.c);
    if (o.o !== pid) throw 'Not your car to lend.';
    const q = this.S.players[a.to];
    if (a.on) o.lend[a.to] = 1;
    else delete o.lend[a.to];
    this.touch('cars', a.c);
    this.ev(
      'note',
      { m: a.on ? `${p.n} lent you the ${CARS[o.m].name}.` : `${p.n} wants the ${CARS[o.m].name} back.` },
      a.to,
    );
    return a.on ? `${q.n} can drive it now.` : `${q.n} can no longer drive it.`;
  },
  handcar(pid, p, a) {
    const o = this.getCar(a.c),
      q = this.S.players[a.to];
    if (o.o !== pid || o.sale) throw 'Not your car.';
    if (!q) throw 'They are not here.';
    o.o = a.to;
    o.lend = {};
    o.gift = 0;
    this.touch('cars', a.c);
    this.ev('note', { m: `${p.n} gave you the ${CARS[o.m].name}. For keeps.` }, a.to);
    return `The ${CARS[o.m].name} belongs to ${q.n} now.`;
  },
  recover(pid, p, a) {
    const o = this.getCar(a.c);
    if (!this.mayCar(pid, o)) throw 'Not your car.';
    if (a.home) {
      if (o.sale) throw 'Bring it back yourself.';
      if (p.h < 0) throw 'You have no home yet.';
      this.pay(pid, D.SERVICE.towHome);
      const s = this.env.plots[p.h].carSpot,
        q = qYaw(s.yaw);
      o.seats.forEach((x) => x && this.exitCar(x));
      Object.assign(o, { p: [s.x, s.y + 0.2, s.z], q: [0, q.y, 0, q.w], sim: '', en: 0, tp: (o.tp || 0) + 1 });
      this.touch('cars', a.c);
      return 'The tow truck left it on your drive.';
    }
    Object.assign(o, { p: a.p, q: a.q, tp: (o.tp || 0) + 1 });
    this.touch('cars', a.c);
  },
  buycar(pid, p, a) {
    const o = this.getCar(a.c);
    if (!o.sale) throw 'Too late, somebody just bought it.';
    if (o.test && o.test.pid !== pid) throw 'Someone is out in it right now.';
    const price = o.sale.price;
    this.pay(pid, price);
    const name = CARS[o.m].name;
    if (o.sale.lot === 'new') {
      if (o.test) this.endTest(a.c, '');
      const b = this.env.bays.dealer,
        col = CARS[o.m].colors.includes(a.color) ? a.color : o.c,
        n = Object.values(this.S.cars).filter((c) => !c.sale && Math.hypot(c.p[0] - b.x, c.p[2] - b.z) < 9).length;
      const id = this.add(
        'cars',
        this.car(o.m, { o: pid, c: col, p: [b.x + n * 3.4, b.y + 0.1, b.z], yaw: 0, fuel: 20 }),
      );
      this.slip(pid, [[`${name}, new`, price]], price);
      return { msg: 'Congratulations. It is parked out front with a bow on it. We took the bow off.', car: id };
    }
    o.o = pid;
    o.sale = null;
    o.test = null;
    this.touch('cars', a.c);
    this.slip(pid, [[`${name}, as seen`, price]], price);
    return { msg: 'Sold as seen. Do not come back.', car: +a.c };
  },
  sellcar(pid, p, a) {
    const o = this.getCar(a.c);
    if (o.o !== pid || o.sale) throw 'Not your car to sell.';
    if (Object.values(this.S.cars).filter((c) => c.o === pid).length < 2)
      throw 'Keep one. How else would you get home?';
    const b = PLACES.used;
    if (Math.hypot(o.p[0] - b.x, o.p[2] - b.z) > 45) throw 'Bring it to the lot first.';
    const v = this.carValue(o);
    o.seats.forEach((x) => x && this.exitCar(x));
    for (const i in this.S.items)
      if (this.S.items[i].l === 'c' && this.S.items[i].car === +a.c) {
        Object.assign(this.S.items[i], { l: 'w', car: 0, p: this.put(this.env.bays.used, 1.5), sim: '' });
        this.touch('items', i);
      }
    this.del('cars', a.c);
    this.money(pid, v, `sold ${CARS[o.m].name}`);
    this.slip(pid, [[CARS[o.m].name, v]], v);
  },
  testdrive(pid, p, a) {
    const o = this.getCar(a.c);
    if (!o.sale) throw 'It is already sold.';
    if (o.test) throw 'Someone is already out in it.';
    if (Object.values(this.S.cars).some((c) => c.test?.pid === pid)) throw 'One car at a time.';
    o.test = { pid, until: this.m.now + D.TESTDRIVE };
    this.touch('cars', a.c);
    return `Three minutes. Bring it back in one piece.`;
  },
  partout(pid, p, a) {
    const o = this.getCar(a.c),
      v = o.w[a.k];
    if (!(a.k in PARTS) || v < 0) throw 'Nothing there.';
    if (o.sale) throw 'Buy it first.';
    if (p.hold && D.ITEMS[this.item(p.hold).d].tool !== 'spanner') throw 'Your hands are full.';
    const d = { battery: 'battery', plugs: 'plugs', belt: 'belt' }[a.k];
    if (!d) throw 'Top it up instead.';
    if (p.hold) {
      const h = this.item(p.hold);
      h.l = 'i';
      h.by = pid;
      this.touch('items', p.hold);
      p.hold = 0;
    }
    o.w[a.k] = -1;
    this.touch('cars', a.c);
    this.give(pid, d, { v });
  },
  partin(pid, p, a) {
    const o = this.getCar(a.c),
      it = this.item(p.hold || -1),
      k = D.ITEMS[it.d].part;
    if (!k) throw 'That is not a car part.';
    if (k === 'oil' || k === 'coolant') {
      o.w[k] = clamp(Math.max(0, o.w[k]) + 1, 0, 1);
      this.del('items', p.hold);
    } else {
      if (o.w[k] >= 0) throw 'Take the old one out first.';
      o.w[k] = it.v ?? 1;
      this.del('items', p.hold);
    }
    p.hold = 0;
    this.touch('players', pid);
    this.touch('cars', a.c);
    this.ev('sfx', { s: 'part', c: +a.c });
  },
  taxisign(pid, p, a) {
    const o = this.getCar(a.c),
      it = p.hold ? this.item(p.hold) : null;
    if (o.taxi) {
      if (p.hold) throw 'Your hands are full.';
      o.taxi = 0;
      this.give(pid, 'taxisign');
    } else {
      if (it?.d !== 'taxisign') throw 'You need a taxi sign.';
      if (!CARS[o.m].taxi) throw 'Nobody climbs into the back of that. Four doors or no deal.';
      if (!this.mayCar(pid, o) || o.sale) throw 'Not your car.';
      o.taxi = 1;
      this.del('items', p.hold);
      p.hold = 0;
      this.touch('players', pid);
    }
    this.touch('cars', a.c);
  },
  fuelup(pid, p, a) {
    const l = clamp(+a.l || 0, 0, 80);
    if (l < 0.05) return;
    if (a.can) {
      const it = this.item(a.can),
        n = Math.min(l, D.ITEMS.jerrycan.fuel - (it.v || 0));
      this.pay(pid, n * D.FUEL_PRICE);
      it.v = round((it.v || 0) + n, 2);
      this.touch('items', a.can);
      return;
    }
    const o = this.getCar(a.c),
      n = Math.min(l, CARS[o.m].tank - o.fuel);
    this.pay(pid, round(n * D.FUEL_PRICE, 1));
    o.fuel = round(o.fuel + n, 2);
    o.fv = (o.fv || 0) + 1;
    this.touch('cars', a.c);
    if (a.end)
      this.slip(
        pid,
        [[`${round(a.sum ?? n, 1)} l petrol`, round((a.sum ?? n) * D.FUEL_PRICE, 1)]],
        round((a.sum ?? n) * D.FUEL_PRICE, 1),
      );
  },
  pour(pid, p, a) {
    const o = this.getCar(a.c),
      it = this.item(p.hold || -1);
    if (it.d !== 'jerrycan') throw 'You need a jerrycan.';
    const n = Math.min(+a.l || 0, it.v || 0, CARS[o.m].tank - o.fuel);
    if (n <= 0) throw it.v ? 'The tank is full.' : 'The can is empty.';
    it.v = round(it.v - n, 2);
    o.fuel = round(o.fuel + n, 2);
    o.fv = (o.fv || 0) + 1;
    this.touch('items', p.hold);
    this.touch('cars', a.c);
  },
  scrub(pid, p, a) {
    const o = this.getCar(a.c);
    o.dirt = round(clamp(o.dirt - clamp(+a.v || 0, 0, 0.2), 0, 1), 3);
    this.touch('cars', a.c);
  },
  service(pid, p, a) {
    const o = this.getCar(a.c);
    if (!this.mayCar(pid, o) || o.sale) throw 'Bring a car that is yours.';
    const S = D.SERVICE;
    if (a.w === 'wash') {
      this.pay(pid, S.wash);
      o.dirt = 0;
      this.slip(pid, [['Wash', S.wash]], S.wash);
    } else if (a.w === 'paint') {
      if (!/^#[0-9a-f]{6}$/i.test(a.color)) throw 'Pick a colour.';
      this.pay(pid, S.paint);
      o.c = a.color;
      o.ru = 0;
      this.slip(pid, [['Respray', S.paint]], S.paint);
    } else if (a.w === 'repair') {
      const cost = this.repairCost(o);
      this.pay(pid, cost);
      o.dmg = [0, 0, 0, 0];
      for (const k in PARTS) o.w[k] = Math.max(o.w[k], 0.9);
      this.slip(pid, [['Full service and panel beating', cost]], cost);
    }
    this.touch('cars', a.c);
    this.ev('sfx', { s: 'garage', c: +a.c });
  },
  dbg(pid, p, a) {
    if (!this.dbg) throw 'Debug mode is off.';
    if (a.money) this.money(pid, a.money, 'debug');
    if (a.time !== undefined) {
      this.m.t = a.time * 60;
      this.touch('meta', 'm');
    }
    if (a.rain !== undefined) {
      this.m.rain = this.rainGoal = a.rain;
      this.rainT = 1e6;
      this.touch('meta', 'm');
    }
    if (a.car) return { car: this.add('cars', this.car(a.car, { o: pid, p: a.p, yaw: a.yaw, fuel: 40 })) };
    if (a.item) this.newItem(D.FURN[a.item] ? 'box' : a.item, { v: D.FURN[a.item] ? a.item : 1, p: a.p });
    if (a.wear !== undefined) {
      const o = this.S.cars[p.car];
      if (o) {
        for (const k in o.w) o.w[k] = a.wear;
        this.touch('cars', p.car);
      }
    }
  },
};
Host.prototype.carValue = function (o) {
  const w = Object.values(o.w).reduce((a, b) => a + Math.max(0, b), 0) / 5,
    d = o.dmg.reduce((a, b) => a + b, 0) / 4;
  return Math.round((CARS[o.m].price * (0.22 + 0.24 * w) * (1 - 0.45 * d)) / 5) * 5;
};
Host.prototype.repairCost = function (o) {
  const w = Object.values(o.w).reduce((a, b) => a + 1 - Math.max(0, b), 0) / 5,
    d = o.dmg.reduce((a, b) => a + b, 0) / 4;
  return Math.max(10, Math.round((D.SERVICE.repair * (0.55 * w + 0.6 * d) * (0.6 + CARS[o.m].price / 7000)) / 5) * 5);
};
Host.prototype.checkPlace = function (pid, a) {
  const h = a.h | 0;
  if (!this.mayHouse(pid, h)) throw 'You can only decorate a house you own or have the key to.';
  const [x, y, z] = a.p;
  if (Math.abs(x) > PLOT.w / 2 || Math.abs(z) > PLOT.d / 2 || y < -0.5 || y > 6) throw 'Keep it on the plot.';
  if (Object.values(this.S.furn).filter((f) => f.h === h).length >= 160) throw 'The house is full.';
  return h;
};
export { A as ACTIONS };
