// Rules test: joining, claiming, buying at the same moment, every job, pay splits, saving, rejoining.
import { draft } from './world-draft.mjs';
import { Host } from '../src/game/host.js';
import { bits, lawnGrid } from '../src/game/jobs.js';
import { CARS } from '../src/data/cars.js';
import * as D from '../src/data/items.js';
let fails = 0;
const ok = (c, m) => {
  console.log((c ? '  ok   ' : '  FAIL ') + m);
  if (!c) fails++;
};
const { D: W, env } = draft();
console.log(
  `trees ${W.planted.length}, choppable ${env.chop.length}, dumps ${env.dumps.length}, lawns ${env.lawns.length}, stops ${env.stops.length}`,
);
ok(env.chop.length === 14, 'timber yard has trees to fell');
ok(env.dumps.length >= 14, 'scrap spots exist');
for (const k of ['depot', 'hardware', 'furniture', 'garden', 'fuel', 'dealer', 'used']) ok(env.bays[k], 'bay ' + k);
const log = [],
  mirror = {};
const out = (pid, m) => {
  log.push([pid, m]);
  if (m.k === 'patch')
    for (const c in m.c)
      for (const id in m.c[c]) {
        mirror[c] ??= {};
        if (m.c[c][id] === null) delete mirror[c][id];
        else mirror[c][id] = { ...mirror[c][id], ...m.c[c][id] };
      }
};
let H = new Host({ env, out, dbg: true });
const S = () => H.S,
  A = (p, n, a) => H.act(p, n, a);
ok(H.join('a', { name: 'Ann', color: 1 }).ok && H.join('b', { name: 'Bo', color: 2 }).ok, 'two players join');
ok(H.join('a', {}).err === 'dup', 'same id twice is refused');
ok(S().players.a.h === 0 && S().players.b.h === 1, 'each gets a house');
ok(A('b', 'house', { h: 0 }).ok === false, 'cannot take an occupied house');
ok(A('b', 'house', { h: 5 }).ok && S().houses[1].o === '', 'can switch house in the lobby');
ok(Object.values(S().cars).filter((c) => c.o === 'b').length === 1, 'exactly one starter car after switching');
ok(A('b', 'start').ok === false && A('a', 'start').ok, 'only the host starts');
// same car, same moment
const used = Object.keys(S().cars).find((c) => S().cars[c].sale?.lot === 'used');
A('a', 'dbg', { money: 9000 });
A('b', 'dbg', { money: 9000 });
const m0 = S().players.b.m;
const r1 = A('a', 'buycar', { c: used }),
  r2 = A('b', 'buycar', { c: used });
ok(
  r1.ok && !r2.ok && S().players.b.m === m0 && S().cars[used].o === 'a',
  'used car sold once; loser keeps the money: ' + r2.msg,
);
const nw = Object.keys(S().cars).find((c) => S().cars[c].sale?.lot === 'new');
const r3 = A('b', 'buycar', { c: nw, color: CARS[S().cars[nw].m].colors[2] });
ok(
  r3.ok && S().cars[r3.car].c === CARS[S().cars[nw].m].colors[2] && S().cars[nw].sale,
  'new car in chosen colour, display stays',
);
// test drive ends by itself
const nw2 = Object.keys(S().cars).filter((c) => S().cars[c].sale?.lot === 'new')[1];
ok(A('b', 'testdrive', { c: nw2 }).ok, 'test drive starts');
A('b', 'enter', { c: nw2, s: 0 });
for (let i = 0; i < 200; i++) H.tick(1);
ok(!S().cars[nw2].test && !S().players.b.car, 'test drive ends and car returns');
// parcels with a split
const pj = Object.keys(S().jobs).find((j) => S().jobs[j].t === 'parcel');
A('a', 'jobtake', { j: pj });
A('b', 'jobtake', { j: pj });
const J = S().jobs[pj],
  pays = [...J.pay],
  parcels = Object.keys(S().items).filter((i) => S().items[i].job === +pj);
ok(parcels.length === J.to.length, 'parcels appear');
const ma = S().players.a.m,
  mb = S().players.b.m,
  tot = pays.reduce((a, b) => a + b, 0) + J.bonus;
for (const i of parcels) {
  const it = S().items[i],
    b = H.jobs.addr(J.to[it.k]);
  ok(A('a', 'take', { i }).ok, 'pick up parcel');
  ok(!A('b', 'take', { i }).ok, 'only one carrier');
  A('a', 'drop', { i, p: [b.x, 1, b.z], q: [0, 0, 0, 1] });
}
ok(
  !S().jobs[pj] && Math.abs(S().players.a.m - ma - tot / 2) < 0.6 && Math.abs(S().players.b.m - mb - tot / 2) < 0.6,
  `round paid and split: ${tot} mk`,
);
// mowing split by share
const mj = Object.keys(S().jobs).find((j) => S().jobs[j].t === 'mow');
A('a', 'jobtake', { j: mj });
A('b', 'jobtake', { j: mj });
const M = S().jobs[mj],
  g = lawnGrid(env.lawns.find((l) => l.id === M.lawn));
ok(M.tot === g.nx * g.nz, 'lawn grid matches');
const a1 = S().players.a.m,
  b1 = S().players.b.m;
for (let i = 0; i < M.tot; i += 20)
  A(i < M.tot * 0.75 ? 'a' : 'b', 'mow', { j: mj, c: Array.from({ length: 20 }, (_, k) => i + k) });
ok(M.st === 'done' && S().players.a.m - a1 > (S().players.b.m - b1) * 2, 'mowing pays by share');
ok(bits.count(bits.set(bits.make(9), [0, 3, 8])) === 3, 'bit grid');
// firewood
for (let i = 0; i < 12; i++) A('a', 'chop', { t: 0, v: 0.1, dir: 1 });
ok(S().trees[0].st === 1, 'tree falls');
for (let i = 0; i < 24; i++) A('a', 'chop', { t: 0, v: 0.25 });
ok(S().trees[0].st === 2, 'tree cut up');
const logs = Object.keys(S().items).filter((i) => S().items[i].d === 'log');
ok(logs.length === 4, 'four logs');
A('b', 'splitlog', { i: logs[0], v: 1 });
const fw = Object.keys(S().items).filter((i) => S().items[i].d === 'firewood');
ok(fw.length === 2, 'log splits in two');
const wj = Object.keys(S().jobs).find((j) => S().jobs[j].t === 'wood');
A('a', 'jobtake', { j: wj });
const ad = H.jobs.addr(S().jobs[wj].to),
  w0 = S().players.a.m;
A('a', 'take', { i: fw[0] });
A('a', 'drop', { i: fw[0], p: [ad.x, 1, ad.z], q: [0, 0, 0, 1] });
ok(S().players.a.m > w0 && !S().items[fw[0]], 'firewood delivery pays');
const zw = env.areas.woodpile;
A('a', 'take', { i: logs[1] });
A('a', 'drop', { i: logs[1], p: [zw.x, 1, zw.z], q: [0, 0, 0, 1] });
ok(A('b', 'sellzone', { z: 'woodpile' }).ok, 'timber yard buys logs');
// scrap, fish
const sc = Object.keys(S().items).find((i) => D.ITEMS[S().items[i].d].scrap),
  zs = env.areas.scale,
  s0 = S().players.b.m;
A('b', 'take', { i: sc });
A('b', 'drop', { i: sc, p: [zs.x, 1, zs.z], q: [0, 0, 0, 1] });
A('a', 'sellzone', { z: 'scale' });
ok(S().players.b.m > s0, 'scrap pays whoever carried it, not whoever pulled the lever');
A('b', 'caught', { d: 'fish_pike', kg: 5 });
const f0 = S().players.b.m;
ok(A('b', 'sellfish').ok && S().players.b.m > f0, 'fish sells');
// taxi
const tj = Object.keys(S().jobs).find((j) => S().jobs[j].t === 'taxi');
H.S.cars[used].m === 'bergman' || ((H.S.cars[used].m = 'bergman'), (H.S.cars[used].seats = ['', '', '', '', '']));
H.give('a', 'taxisign');
ok(A('a', 'taxisign', { c: used }).ok, 'sign goes on the roof');
A('a', 'enter', { c: used, s: 0 });
ok(A('a', 'fare', { j: tj }).ok, 'passenger gets in');
const st = env.stops[S().jobs[tj].to];
H.setPos('a', [st.x, 0, st.z, 0]);
const t0 = S().players.a.m;
ok(A('a', 'fare', { j: tj, mood: 1 }).ok && S().players.a.m > t0, 'fare paid');
A('a', 'exit');
// shopping, delivery, furnishing, permissions
const c0 = S().players.a.m;
ok(
  A('a', 'buy', { k: 'sofa', shop: 'furniture', del: true }).ok && S().players.a.m === c0 - 120 - 14,
  'delivery costs extra',
);
ok(!A('a', 'buy', { k: 'sofa', shop: 'garden' }).ok, 'wrong shop refuses');
for (let i = 0; i < 45; i++) H.tick(1);
const bx = Object.keys(S().items).find((i) => S().items[i].d === 'box');
ok(bx, 'box delivered');
A('a', 'take', { i: bx });
ok(!A('a', 'place', { h: 5, p: [0, 0.3, 0], r: 0 }).ok, 'cannot decorate somebody else’s house');
A('b', 'perm', { to: 'a', on: 1 });
ok(A('a', 'place', { h: 5, p: [0, 0.3, 0], r: 0 }).ok, 'can with permission');
ok(!A('a', 'sellfurn', { f: Object.keys(S().furn).find((f) => S().furn[f].d === 'sofa') }).ok, 'guests cannot sell it');
// parts
A('a', 'dbg', { item: 'spanner1', p: [0, 0, 0] });
const mycar = Object.keys(S().cars).find((c) => S().cars[c].gift && S().cars[c].o === 'a');
ok(A('a', 'partout', { c: mycar, k: 'battery' }).ok && S().cars[mycar].w.battery === -1, 'old battery out');
ok(A('a', 'partin', { c: mycar }).ok && S().cars[mycar].w.battery > 0, 'battery back in');
// broke player can still work, money transfer, save, rejoin
ok(!A('b', 'give', { to: 'a', amt: 1e7 }).ok && A('b', 'give', { to: 'a', amt: 10 }).ok, 'giving money is checked');
const bm = S().players.b.m,
  bh = S().players.b.h;
H.leave('b');
ok(!S().players.b.on, 'guest drops');
ok(
  H.join('b', { name: 'Bo' }).ok && S().players.b.m === bm && S().players.b.h === bh,
  'guest rejoins with house and money',
);
H.flush();
const strip = (o) => JSON.stringify(o, (k, v) => (k[0] === '_' ? undefined : v));
const sorted = (o) =>
  JSON.stringify(
    Object.fromEntries(
      Object.keys(o)
        .sort()
        .map((c) => [
          c,
          Object.fromEntries(
            Object.keys(o[c])
              .sort()
              .map((i) => [i, Object.fromEntries(Object.entries(JSON.parse(strip(o[c][i]))).sort())]),
          ),
        ]),
    ),
  );
ok(sorted(mirror) === sorted(S()), 'patches rebuild the exact state on a client');
const save = JSON.parse(JSON.stringify(H.export()));
const H2 = new Host({ env, out: () => {}, state: Host.check(save) });
ok(
  H2.S.players.a.m === S().players.a.m &&
    Object.keys(H2.S.furn).length === Object.keys(S().furn).length &&
    H2.join('b', { name: 'Bo' }).ok &&
    H2.S.players.b.h === bh,
  'save loads',
);
console.log('save size', (JSON.stringify(save).length / 1024).toFixed(1), 'KB');
// lending and giving away a car
{
  const c = Object.keys(S().cars).find((k) => S().cars[k].o === 'a' && !S().cars[k].sale);
  ok(
    !A('b', 'lend', { c, to: 'b', on: 1 }).ok && !A('b', 'handcar', { c, to: 'b' }).ok,
    'only the owner lends or gives',
  );
  ok(A('a', 'lend', { c, to: 'b', on: 1 }).ok && H.mayCar('b', S().cars[c]), 'a lent car opens for the friend');
  ok(A('a', 'lend', { c, to: 'b', on: 0 }).ok && !H.mayCar('b', S().cars[c]), 'and can be asked back');
  ok(A('a', 'handcar', { c, to: 'b' }).ok && S().cars[c].o === 'b', 'a car can be given away');
  A('b', 'handcar', { c, to: 'a' });
}
let bad = false;
try {
  Host.check({ hello: 1 });
} catch {
  bad = true;
}
ok(bad, 'junk files are refused');
for (let i = 2; i < 9; i++) H.join('p' + i, { name: 'P' + i });
ok(H.join('zz', {}).err === 'full', 'ninth player is refused');
console.log(fails ? `${fails} FAILED` : 'all rule checks passed');
process.exit(fails ? 1 : 0);
