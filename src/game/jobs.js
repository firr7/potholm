// Job rules (host side). The physical part, swinging, pushing, reeling, driving, happens in the players' browsers;
// this file decides what counts and who gets paid.
import { clamp, round } from '../core/math.js';
import { ITEMS } from '../data/items.js';

export const CELL = 0.5; // lawn grid
export const lawnGrid = (l) => ({ nx: Math.round(l.w / CELL), nz: Math.round(l.d / CELL) });
export const bits = {
  make: (n) => '0'.repeat(Math.ceil(n / 4)),
  get: (s, i) => (parseInt(s[i >> 2], 16) >> (i & 3)) & 1,
  set: (s, list) => {
    const a = s.split('');
    for (const i of list) a[i >> 2] = (parseInt(a[i >> 2], 16) | (1 << (i & 3))).toString(16);
    return a.join('');
  },
  count: (s) => {
    let n = 0;
    for (const c of s) n += [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4][parseInt(c, 16)];
    return n;
  },
};
const SCRAP = Object.keys(ITEMS).filter((k) => ITEMS[k].scrap),
  SCRAP_W = {
    scrap_tyre: 5,
    scrap_pipe: 3,
    scrap_radiator: 4,
    scrap_washer: 2,
    scrap_engine: 1.4,
    scrap_barrel: 4,
    scrap_bike: 3,
  };
const PEOPLE = [
  'Mrs. Quill',
  'Mr. Tarn',
  'Old Berta',
  'The Postmaster',
  'Dentist Holm',
  'Aunt Vera',
  'Young Pim',
  'The Organist',
  'Mr. Ox',
  'Ida from the bakery',
];

export class Jobs {
  constructor(H) {
    this.H = H;
    this.R = H.R;
    this.A = {};
    for (const k in ACT)
      this.A[k] = function (...a) {
        return ACT[k].apply(this.jobs, a);
      };
  } // called with `this` = Host
  get J() {
    return this.H.S.jobs;
  }
  dist(a, b) {
    return Math.hypot(a.x - b.x, a.z - b.z);
  }
  addr(i) {
    const E = this.H.env;
    return i < E.address.length
      ? E.address[i]
      : { n: E.plots[i - 100].name, x: E.plots[i - 100].porch.x, z: E.plots[i - 100].porch.z };
  }
  fill(first) {
    // keep the board stocked
    const open = (t) => Object.values(this.J).filter((j) => j.t === t && j.st === 'open').length,
      R = this.R,
      E = this.H.env,
      depot = E.bays.depot;
    while (open('parcel') < 4) {
      const n = R.int(1, 3),
        to = [];
      while (to.length < n) {
        const i = R() < 0.3 ? 100 + R.int(0, 7) : R.int(0, E.address.length - 1);
        if (!to.includes(i)) to.push(i);
      }
      let d = 0,
        at = depot;
      for (const i of to) {
        const b = this.addr(i);
        d += this.dist(at, b);
        at = b;
      }
      this.H.add('jobs', {
        t: 'parcel',
        st: 'open',
        to,
        left: to.map(() => 1),
        pay: to.map((i) => Math.round(12 + this.dist(depot, this.addr(i)) * 0.026)),
        bonus: n > 1 ? n * 5 : 0,
        km: round((d * 1.35) / 1000, 1),
        who: {},
        from: R.pick(PEOPLE),
      });
    }
    while (open('mow') < 3) {
      const used = Object.values(this.J)
          .filter((j) => j.t === 'mow')
          .map((j) => j.lawn),
        free = E.lawns.filter((l) => !used.includes(l.id));
      if (!free.length) break;
      const l = R.pick(free),
        g = lawnGrid(l);
      this.H.add('jobs', {
        t: 'mow',
        st: 'open',
        lawn: l.id,
        n: l.name,
        pay: Math.round(26 + l.w * l.d * 0.24),
        cut: bits.make(g.nx * g.nz),
        tot: g.nx * g.nz,
        who: {},
        from: R.pick(PEOPLE),
      });
    }
    while (open('wood') < 2) {
      const n = R.int(4, 8),
        to = R() < 0.3 ? 100 + R.int(0, 7) : R.int(0, E.address.length - 1);
      this.H.add('jobs', {
        t: 'wood',
        st: 'open',
        to,
        n,
        got: 0,
        each: 14,
        bonus: n * 5,
        who: {},
        from: R.pick(PEOPLE),
      });
    }
    while (Object.values(this.J).filter((j) => j.t === 'taxi').length < 3) this.newFare();
    if (first) for (let i = 0; i < 14; i++) this.spawnScrap();
  }
  newFare() {
    const E = this.H.env,
      R = this.R,
      used = Object.values(this.J)
        .filter((j) => j.t === 'taxi')
        .map((j) => j.at);
    let a,
      b,
      k = 0;
    do {
      a = R.int(0, E.stops.length - 1);
      b = R.int(0, E.stops.length - 1);
    } while ((used.includes(a) || this.dist(E.stops[a], E.stops[b]) < 420) && k++ < 60);
    const d = this.dist(E.stops[a], E.stops[b]);
    this.H.add('jobs', {
      t: 'taxi',
      st: 'wait',
      at: a,
      to: b,
      pay: Math.round(20 + d * 0.05),
      who: {},
      seed: R.int(0, 999),
      from: R.pick(PEOPLE),
      mood: 1,
      car: 0,
    });
  }
  spawnScrap() {
    const E = this.H.env,
      S = this.H.S,
      R = this.R,
      free = E.dumps.filter(
        (d) => !Object.values(S.items).some((i) => i.l === 'w' && Math.hypot(i.p[0] - d.x, i.p[2] - d.z) < 6),
      );
    if (!free.length) return;
    const d = R.pick(free),
      n = R.int(1, 3);
    let W = 0;
    for (const k of SCRAP) W += SCRAP_W[k];
    for (let i = 0; i < n; i++) {
      let r = R() * W,
        k = SCRAP[0];
      for (const q of SCRAP) {
        r -= SCRAP_W[q];
        if (r <= 0) {
          k = q;
          break;
        }
      }
      const x = d.x + R.range(-1.6, 1.6),
        z = d.z + R.range(-1.6, 1.6),
        a = R() * 3.14;
      this.H.newItem(k, {
        p: [round(x), round(E.height(x, z) + 0.15), round(z)],
        q: [0, Math.sin(a), 0, Math.cos(a)],
        who: {},
      });
    }
  }
  slow() {
    // once a second
    const H = this.H,
      now = H.m.now;
    if ((this.n = (this.n ?? 0) + 1) % 5 === 0) this.fill();
    if (this.n % 45 === 0 && Object.values(H.S.items).filter((i) => ITEMS[i.d].scrap && i.l === 'w').length < 26)
      this.spawnScrap();
    for (const i in H.S.trees) {
      const t = H.S.trees[i];
      if (t.st === 2 && now > t.at) {
        Object.assign(t, { st: 0, hp: 1, seg: 0, who: {} });
        H.touch('trees', i);
      }
    }
    for (const i in this.J) {
      const j = this.J[i];
      if (j.st === 'done' && now > j.at) H.del('jobs', i);
      if (j.t === 'taxi' && j.st === 'ride' && !H.S.cars[j.car]) H.del('jobs', i);
    }
  }
  left() {} // jobs wait for their owner to come back
  join(pid, j, id) {
    if (j.who[pid] === undefined) {
      j.who[pid] = 0;
      this.H.touch('jobs', id);
    }
  }
  /** Pay a sum to everyone on the job: equally, or weighted by the work each one did. */
  split(j, amt, label, weighted) {
    const S = this.H.S,
      ids = Object.keys(j.who).filter((q) => S.players[q]),
      tot = weighted ? ids.reduce((a, q) => a + j.who[q], 0) || 1 : ids.length;
    for (const q of ids) {
      const v = round(amt * (weighted ? j.who[q] / tot : 1 / tot), 1);
      if (v <= 0) continue;
      this.H.money(q, v, label);
      this.H.slip(
        q,
        ids.length > 1
          ? [
              [label, amt],
              [`Split ${ids.length} ways`, -round(amt - v, 1)],
            ]
          : [[label, amt]],
        v,
      );
    }
  }
  touched(pid, it) {
    if (it.job && this.J[it.job]) this.join(pid, this.J[it.job], it.job);
  }
  dropped(pid, i, it) {
    // did it land where somebody wants it?
    const H = this.H;
    if (it.job && it.d.startsWith('parcel')) {
      const j = this.J[it.job];
      if (!j) return;
      const b = this.addr(j.to[it.k]);
      if (Math.hypot(it.p[0] - b.x, it.p[2] - b.z) > 2.6) return;
      H.del('items', i);
      j.left[it.k] = 0;
      const last = j.left.every((v) => !v);
      this.split(j, j.pay[it.k], `Parcel to ${b.n}`);
      if (last) {
        if (j.bonus) this.split(j, j.bonus, 'Whole round finished');
        H.del('jobs', it.job);
      } else H.touch('jobs', it.job);
      H.ev('sfx', { s: 'stamp', x: it.p[0], z: it.p[2] });
      return;
    }
    if (ITEMS[it.d].wood)
      for (const k in this.J) {
        const j = this.J[k];
        if (j.t !== 'wood' || j.st !== 'on') continue;
        const b = this.addr(j.to);
        if (Math.hypot(it.p[0] - b.x, it.p[2] - b.z) > 3.2) continue;
        this.join(pid, j, k);
        H.del('items', i);
        const n = it.d === 'log' ? 2 : 1;
        j.got += n;
        this.split(j, j.each * n * (it.d === 'log' ? 0.7 : 1), it.d === 'log' ? 'Log, unsplit' : 'Firewood');
        if (j.got >= j.n) {
          this.split(j, j.bonus, `Woodshed full at ${b.n}`);
          H.del('jobs', k);
        } else H.touch('jobs', k);
        H.ev('sfx', { s: 'wood', x: it.p[0], z: it.p[2] });
        return;
      }
  }
}
const ACT = {
  jobtake(pid, p, a) {
    const H = this.H,
      j = this.J[a.j];
    if (!j) throw 'Somebody took that one.';
    if (j.st === 'on') {
      this.join(pid, j, a.j);
      return 'You are on the job too. Pay is split.';
    }
    if (j.st !== 'open') throw 'Not available.';
    if (Object.values(this.J).filter((q) => q.st === 'on' && q.who[pid] !== undefined).length >= 4)
      throw 'Finish something first.';
    j.st = 'on';
    j.who = { [pid]: 0 };
    H.touch('jobs', a.j);
    if (j.t === 'parcel') {
      j.to.forEach((to, k) =>
        H.newItem(['parcel_s', 'parcel_m', 'parcel_l'][this.R.int(0, 2)], {
          job: +a.j,
          k,
          v: this.addr(to).n,
          who: {},
          p: H.put(H.env.bays.depot, 0.8),
        }),
      );
      return 'The parcels are at the pick-up bay outside.';
    }
    if (j.t === 'mow') return `Bring a mower to ${j.n}.`;
    return `Split wood at the Timber Yard, then drop it at ${this.addr(j.to).n}.`;
  },
  jobquit(pid, p, a) {
    const H = this.H,
      j = this.J[a.j];
    if (!j || j.st !== 'on') return;
    delete j.who[pid];
    if (!Object.keys(j.who).length) {
      for (const i in H.S.items)
        if (H.S.items[i].job === +a.j) {
          const it = H.S.items[i];
          if (it.l === 'h') {
            H.S.players[it.by].hold = 0;
            H.touch('players', it.by);
          }
          H.del('items', i);
        }
      if (j.t === 'mow') {
        j.st = 'open';
        H.touch('jobs', a.j);
      } else H.del('jobs', a.j);
    } else H.touch('jobs', a.j);
    return 'Job handed back.';
  },
  mow(pid, p, a) {
    const H = this.H,
      j = this.J[a.j];
    if (!j || j.t !== 'mow' || j.st !== 'on') return;
    const fresh = a.c.filter((i) => i >= 0 && i < j.tot && !bits.get(j.cut, i));
    if (!fresh.length) return;
    j.who[pid] = (j.who[pid] || 0) + fresh.length;
    j.cut = bits.set(j.cut, fresh);
    const done = bits.count(j.cut);
    if (done >= j.tot * 0.965) {
      this.split(j, j.pay, `Mowed ${j.n}`, true);
      j.st = 'done';
      j.at = H.m.now + 240;
      j.cut = 'f'.repeat(j.cut.length);
    }
    H.touch('jobs', a.j);
  },
  chop(pid, p, a) {
    const H = this.H,
      t = H.S.trees[a.t];
    if (!t) return;
    if (t.st === 0) {
      t.hp = round(t.hp - clamp(+a.v || 0, 0, 0.5), 3);
      t.who[pid] = 1;
      if (t.hp <= 0) {
        t.st = 1;
        t.hp = 1;
        t.dir = round(+a.dir || 0, 3);
        t.seg = 4;
        H.ev('sfx', { s: 'treefall', x: H.env.chop[a.t].x, z: H.env.chop[a.t].z });
      }
    } else if (t.st === 1) {
      t.hp = round(t.hp - clamp(+a.v || 0, 0, 1) * 2, 3);
      if (t.hp <= 0) {
        t.hp = 1;
        const e = H.env.chop[a.t],
          d = 1.2 + (4 - t.seg) * 1.5,
          x = e.x + Math.sin(t.dir) * d,
          z = e.z + Math.cos(t.dir) * d,
          q = t.dir / 2;
        H.newItem('log', {
          p: [round(x), round(H.env.height(x, z) + 0.35), round(z)],
          q: [0, round(Math.sin(q), 4), 0, round(Math.cos(q), 4)],
          sim: pid,
          who: { ...t.who, [pid]: 1 },
        });
        if (--t.seg <= 0) {
          t.st = 2;
          t.at = H.m.now + 300;
        }
      }
    }
    H.touch('trees', a.t);
  },
  splitlog(pid, p, a) {
    const H = this.H,
      it = H.item(a.i);
    if (it.d !== 'log' || it.l !== 'w') return;
    it.hp = round((it.hp ?? 1) - clamp(+a.v || 0, 0, 1) * 3, 3);
    if (it.hp > 0) {
      H.touch('items', a.i);
      return;
    }
    const [x, y, z] = it.p;
    H.del('items', a.i);
    for (const s of [-1, 1])
      H.newItem('firewood', {
        p: [round(x + s * 0.3), round(y + 0.2), round(z + s * 0.1)],
        q: [0, 0, 0, 1],
        sim: pid,
        who: { ...it.who, [pid]: 1 },
      });
    H.ev('sfx', { s: 'split', x, z });
  },
  sellzone(pid, p, a) {
    const H = this.H,
      z = H.env.areas[a.z],
      key = { scale: 'scrap', woodpile: 'wood' }[a.z];
    if (!z || !key) return;
    const lines = [],
      pay = {};
    let tot = 0;
    for (const i in H.S.items) {
      const it = H.S.items[i],
        d = ITEMS[it.d];
      if (it.l !== 'w' || !d[key] || Math.hypot(it.p[0] - z.x, it.p[2] - z.z) > z.r + 0.6) continue;
      const who = Object.keys(it.who ?? {}).filter((q) => H.S.players[q]);
      if (!who.length) who.push(pid);
      for (const q of who) pay[q] = (pay[q] || 0) + d.price / who.length;
      lines.push([d.n, d.price]);
      tot += d.price;
      H.del('items', i);
    }
    if (!tot) throw key === 'scrap' ? 'The scale is empty.' : 'There is no wood in the box.';
    for (const q in pay) {
      H.money(q, round(pay[q], 1), key === 'scrap' ? 'scrap' : 'wood');
      H.slip(q, lines.length > 7 ? [[`${lines.length} pieces`, tot]] : lines, round(pay[q], 1));
    }
  },
  caught(pid, p, a) {
    const H = this.H,
      d = ITEMS[a.d];
    if (!d?.fish) return;
    const kg = round(clamp(+a.kg || 0.1, d.fish[0] * 0.8, d.fish[1] * 1.3), 1);
    H.give(pid, a.d, { kg, who: { [pid]: 1 } });
    H.ev('note', { m: `${p.n} caught: ${d.n}, ${kg} kg.` });
  },
  sellfish(pid, p) {
    const H = this.H,
      lines = [];
    let tot = 0;
    const mine = p._pos;
    for (const i in H.S.items) {
      const it = H.S.items[i],
        d = ITEMS[it.d];
      if (!d.fish) continue;
      const near =
        it.l === 'h' ? it.by === pid : it.l === 'w' && mine && Math.hypot(it.p[0] - mine[0], it.p[2] - mine[2]) < 3.2;
      if (!near) continue;
      const v = round((d.price * it.kg + 3) * (it.gr ? 1.6 : 1), 1);
      lines.push([`${it.gr ? 'Grilled ' + d.n.toLowerCase() : d.n} ${it.kg} kg`, v]);
      tot += v;
      if (it.l === 'h') {
        p.hold = 0;
        H.touch('players', pid);
      }
      H.del('items', i);
    }
    if (!tot) throw 'Bring the fish to the freezer.';
    H.money(pid, round(tot, 1), 'fish');
    H.slip(pid, lines.slice(0, 8), round(tot, 1));
  },
  fare(pid, p, a) {
    const H = this.H,
      j = this.J[a.j],
      o = H.getCar(p.car);
    if (!j || j.t !== 'taxi') throw 'They found another ride.';
    if (!o.taxi) throw 'Your car needs a taxi sign.';
    if (j.st === 'wait') {
      if (Object.values(this.J).some((q) => q.t === 'taxi' && q.st === 'ride' && q.car === p.car))
        throw 'One fare at a time.';
      const s = o.seats.findIndex((x, i) => i >= 2 && !x);
      if (s < 0) throw 'The back seat is full.';
      j.st = 'ride';
      j.car = p.car;
      j.seat = s;
      j.who = { [pid]: 0 };
      j.t0 = H.m.now;
      o.seats[s] = '@' + a.j;
      H.touch('cars', p.car);
      H.touch('jobs', a.j);
      return `"${this.H.env.stopName(j.to)}, please. Gently."`;
    }
    if (j.st === 'ride' && j.car === p.car) {
      const b = H.env.stops[j.to],
        c = H.S.players[pid]._pos;
      if (c && Math.hypot(c[0] - b.x, c[2] - b.z) > 26) throw 'Not here!';
      const mood = clamp(+a.mood ?? 1, 0, 1);
      o.seats[j.seat] = '';
      H.touch('cars', p.car);
      const late = clamp((H.m.now - j.t0) / (j.pay * 2.6), 0, 2),
        tip = Math.round(j.pay * 0.45 * mood * (late < 1 ? 1 : 0.4));
      for (const q of o.seats) if (q && q[0] !== '@') j.who[q] ??= 0;
      this.split(j, j.pay, `Fare to ${H.env.stopName(j.to)}`);
      if (tip) this.split(j, tip, mood > 0.8 ? 'Tip: smooth ride' : 'Tip');
      H.del('jobs', a.j);
      return mood > 0.8 ? '"Lovely driving. Rare, that."' : mood > 0.4 ? '"Well. We got here."' : '"Never again."';
    }
  },
};
export { ACT as JOB_ACTIONS };
