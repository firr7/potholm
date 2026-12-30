// Three separate browser sessions in one party over real WebRTC, matched by a local relay.
import fs from 'node:fs';
import { open } from '../tools/play.mjs';
import { launch } from '../tools/browser.mjs';
import { relay } from './relay.mjs';
const base = process.env.URL ?? 'http://127.0.0.1:5199/',
  port = 7400 + Math.floor(Math.random() * 90),
  U = `${base}?debug&nolock&relay=ws://127.0.0.1:${port}`,
  kit = fs.readFileSync(new URL('./kit.js', import.meta.url), 'utf8');
relay(port);
fs.mkdirSync('shots', { recursive: true });
let fails = 0;
const ok = (c, m) => {
  console.log((c ? '  ok   ' : '  FAIL ') + m);
  if (!c) fails++;
  return c;
};
const browser = await launch();
const all = [];
const player = async (name, color) => {
  const q = await open(U, { browser, name, w: 420, h: 240 });
  await q.p.evaluate(
    ([n, c]) => {
      localStorage.setItem('potholm.settings', JSON.stringify({ quality: 'low', hints: false, scale: 0.5 }));
      const me = JSON.parse(localStorage.getItem('potholm.me'));
      me.name = n;
      me.color = c;
      localStorage.setItem('potholm.me', JSON.stringify(me));
    },
    [name, color],
  );
  await q.p.reload();
  await q.p.waitForFunction(() => window.ready, null, { timeout: 120000 });
  await q.p.evaluate(kit);
  q.name = name;
  q.e = (f, a) => q.p.evaluate(f, a);
  q.wait = (f, a, t = 30000) =>
    q.p.waitForFunction(f, a, { timeout: t, polling: 100 }).then(
      () => true,
      () => false,
    );
  all.push(q);
  return q;
};
const A = await player('Anna', 0),
  B = await player('Bo', 1);

console.log('- lobby');
await A.e(() => app.host(null));
const code = await A.e(() => app.ses.code);
let t = Date.now();
await B.e((c) => app.join(c), code);
ok(
  await B.wait(() => app.state === 'lobby', null, 60000),
  `Bo joins room ${code} in ${((Date.now() - t) / 1000).toFixed(1)} s`,
);
await B.e(() => {
  app.ses.act('house', { h: 3 });
  app.ses.act('profile', { rd: true });
});
ok(
  await A.wait(
    () =>
      /Bo/.test(document.body.textContent) &&
      /ready/.test(document.body.textContent) &&
      Object.values(app.ses.S.players).some((p) => p.h === 3),
  ),
  'host sees name, ready state and chosen house',
);
await A.p.screenshot({ path: 'shots/p-lobby.png' });
ok(await A.e(() => app.ui.invite().includes('?party=' + app.ses.code)), 'invite link carries the code');
await A.e(() => app.ses.do('start'));
ok(await B.wait(() => app.state === 'game'), 'host starts, both are in the world');
await A.wait(() => [...game.people.values()].some((r) => r.seen));
ok(await B.wait(() => [...game.people.values()].some((r) => r.seen)), 'they receive each other’s movement');

console.log('- late join');
const C = await player('Cilla', 2);
await C.e((c) => app.join(c), code);
ok(await C.wait(() => app.state === 'game', null, 60000), 'Cilla joins after the start and lands in the running game');
ok(await C.wait(() => game.people.size === 2), 'she sees both others');
ok(await C.e(() => app.ses.self.h >= 0 && kit.mycar()?.o.m === 'sputta'), 'she gets a house and a car');

console.log('- movement and doors');
await A.e(() => {
  game.me.spawn(-521, 25.3, -352);
});
ok(
  await B.wait(() => {
    const r = [...game.people.values()].find((r) => app.ses.S.players[r.pid].n === 'Anna');
    return Math.hypot(r.pos.x + 521, r.pos.z + 352) < 0.4;
  }),
  'position follows',
);
await B.e(() => {
  const c = kit.mycar();
  app.ses.act('cardoor', { c: c.id, b: 5 });
  app.ses.act('cardoor', { c: c.id, b: 4 });
  app.ses.act('carlight', { c: c.id });
});
ok(
  await C.wait(() => {
    const c = [...game.cars.values()].find((c) => app.ses.S.players[c.o.o]?.n === 'Bo');
    return c.o.dm === 48 && c.o.li === 1;
  }),
  'bonnet, boot and lights show for others',
);
await B.e(() => {
  const c = kit.mycar();
  app.ses.act('cardoor', { c: c.id, b: 5 });
  app.ses.act('cardoor', { c: c.id, b: 4 });
});

console.log('- driving with a passenger');
const bcar = await B.e(() => kit.mycar().id);
ok(await B.e(() => kit.getIn(kit.mycar(), 0)), 'Bo gets in');
ok(await A.e((id) => kit.getIn(game.cars.get(id), 1), bcar), 'Anna takes the passenger seat');
const hold = B.e(async () => {
  await kit.start();
  game.shift(game.me.car.v, 1);
  await kit.drive('lane', { back: 1, v: 8 });
  return kit.drive('loop', { v: 13, ms: 9000 });
});
const err = [];
for (let i = 0; i < 40; i++) {
  await new Promise((r) => setTimeout(r, 300));
  const [x, y] = await Promise.all([
    B.e((id) => {
      const c = game.cars.get(id);
      return [c.pos.x, c.pos.z, c.speed];
    }, bcar),
    C.e((id) => {
      const c = game.cars.get(id);
      return [c.pos.x, c.pos.z, c.speed];
    }, bcar),
  ]);
  if (x[2] > 3) err.push(Math.hypot(x[0] - y[0], x[1] - y[1]) / x[2]);
}
await hold;
const med = err.sort((a, b) => a - b)[err.length >> 1];
ok(
  err.length > 6 && med < 0.75,
  `others see the car about ${Math.round(med * 1000)} ms behind (median of ${err.length})`,
);
const inCar = await A.e((id) => {
  const c = game.cars.get(id);
  return [
    game.me.car === c,
    Math.hypot(game.me.pos.x - c.pos.x, game.me.pos.z - c.pos.z),
    c.o.seats.filter(Boolean).length,
  ];
}, bcar);
ok(inCar[0] && inCar[1] < 2 && inCar[2] === 2, 'the passenger rides along');
await A.p.screenshot({ path: 'shots/p-passenger.png' });
await B.e(() => kit.stop());
await B.e(() => kit.press('enter'));
await A.e(() => kit.press('enter'));
ok(await A.wait(() => !game.me.car), 'both get out');

console.log('- buying the same car at the same moment');
await A.e(() => app.ses.act('dbg', { money: 5000 }));
await B.e(() => app.ses.act('dbg', { money: 5000 }));
await C.e(() => app.ses.act('dbg', { money: 5000 }));
await A.e(() => kit.wait(500));
const used = await A.e(
  () =>
    +Object.entries(app.ses.S.cars)
      .filter(([, c]) => c.sale?.lot === 'used')
      .sort((a, b) => a[1].sale.price - b[1].sale.price)[0][0],
);
const res = await Promise.all([A, B, C].map((q) => q.e((id) => app.ses.act('buycar', { c: id }), used)));
ok(res.filter((r) => r.ok).length === 1, 'exactly one buyer wins: ' + res.map((r) => r.ok || r.msg).join(' | '));
await A.e(() => kit.wait(400));
const paid = await Promise.all([A, B, C].map((q) => q.e(() => app.ses.self.m)));
ok(paid.filter((m) => m < 5000).length === 1, 'only the winner paid: ' + paid.join(', '));
ok(
  (await Promise.all([A, B, C].map((q) => q.e((id) => app.ses.S.cars[id].o, used)))).every(
    (v, _, a) => v && v === a[0],
  ),
  'everyone agrees who owns it',
);

console.log('- items, furniture, permissions');
await B.e(async () => {
  game.me.spawn(-521, 25.4, -360);
  await kit.wait(200);
  await app.ses.act('dbg', { item: 'parcel_m', p: [-521, 26, -361] });
  await kit.wait(500);
  const u = [...game.items.values()].find((u) => u.o.d === 'parcel_m');
  await app.ses.act('take', { i: u.id });
});
ok(
  await C.wait(() => {
    const r = [...game.people.values()].find((r) => app.ses.S.players[r.pid].n === 'Bo');
    return r.hold && r.hold.o.d === 'parcel_m';
  }),
  'a carried parcel is visible in the other’s hands',
);
await B.e(async () => {
  game.me.pitch = 0.3;
  await kit.wait(100);
  await kit.press('alt');
  await kit.wait(2500);
});
const where = () =>
  Promise.all(
    [B, C].map((q) =>
      q.e(() => {
        const u = [...game.items.values()].find((u) => u.o.d === 'parcel_m');
        return [u.pos.x, u.pos.y, u.pos.z, u.mode ?? '', u.o.sim];
      }),
    ),
  );
let ip, gap;
for (let i = 0; i < 12; i++) {
  ip = await where();
  gap = Math.hypot(ip[0][0] - ip[1][0], ip[0][1] - ip[1][1], ip[0][2] - ip[1][2]);
  if (gap < 0.05) break;
  await B.e(() => kit.wait(500));
}
ok(gap < 0.05, `after a throw it lies in the same place for both (${(gap * 100).toFixed(1)} cm apart)`);
if (gap > 0.05) console.log(JSON.stringify(ip));
const no = await C.e(() =>
  app.ses.act('dbg', { item: 'gnome', p: [0, 0, 0] }).then(() => app.ses.act('place', { h: 3, p: [0, 0.1, 15], r: 0 })),
);
ok(!no.ok, 'cannot decorate without permission');
await B.e(() => {
  const c = Object.entries(app.ses.S.players).find(([, p]) => p.n === 'Cilla')[0];
  return app.ses.act('perm', { to: c, on: 1 });
});
const pl = await C.e(async () => {
  const u = [...game.items.values()].find((u) => u.o.v === 'gnome');
  await app.ses.act('take', { i: u.id });
  return app.ses.act('place', { h: 3, p: [-2, 0.02, 15], r: 0 });
});
ok(
  pl.ok && (await B.wait(() => Object.values(app.ses.S.furn).some((f) => f.d === 'gnome' && f.h === 3))),
  'with a key it works, and the owner sees the gnome',
);
await B.e(() => {
  const a = Object.entries(app.ses.S.players).find(([, p]) => p.n === 'Anna')[0];
  return app.ses.act('give', { to: a, amt: 25 });
});
ok(await A.wait((m) => Math.abs(app.ses.self.m - m) < 0.01, paid[0] + 25), 'money can be handed over');
await C.e(() => app.ses.act('chat', { m: 'nice gnome' }));
ok(await A.wait(() => /nice gnome/.test(document.querySelector('#chatlog').textContent)), 'chat arrives');

console.log('- lending and giving a car through the Party panel');
const click = (q, re) =>
  q.e(async (r) => {
    app.ui.people();
    const go = async (r) => {
      const rows = [...document.querySelectorAll('#screen .li')].find((x) => /Bo/.test(x.textContent)),
        b = [...rows.querySelectorAll('button')].find((x) => new RegExp(r).test(x.textContent));
      b?.click();
      const t = b?.textContent;
      await kit.wait(300);
      return t;
    };
    const t = await go(r);
    if (/Really/.test(t ?? '')) await go('^Really');
    app.ui.close();
    return t;
  }, re);
const acar = await A.e(() => kit.mycar().id);
await A.e(async () => {
  if (game.me.car) await kit.press('enter');
});
const tryKey = () =>
  B.e(async (id) => {
    if (game.me.held) await kit.press('drop');
    if (game.me.car) {
      await kit.press('enter');
      await kit.wait(600);
    }
    const c = game.cars.get(id);
    if (!(await kit.getIn(c, 0))) return 'door';
    await kit.wait(300);
    kit.hold('ignition');
    await kit.until(() => c.v.engine, 6000);
    kit.hold('ignition', false);
    return c.v.engine;
  }, acar);
const r0 = await tryKey();
await click(A, '^Lend the');
await B.wait((id) => app.ses.S.cars[id].lend[app.ses.pid], acar);
const r1 = await tryKey();
ok(r0 === false && r1 === true, `Bo can sit in Anna's car, but it starts only after she lends it (${r0}, ${r1})`);
await B.e(() => kit.press('enter'));
await B.e(() => kit.wait(2600));
const run = (q) => q.e((id) => [game.cars.get(id).flags & 1, app.ses.S.cars[id].en].join(), acar);
const rr = [await run(A), await run(B), await run(C)];
ok(
  rr.every((x) => x === '1,1'),
  `the engine he left running runs for everybody (${rr.join(' | ')})`,
);
await click(A, '^Give it away');
ok(
  await B.wait((id) => app.ses.S.cars[id].o === app.ses.pid, acar),
  'she gives it to him, after a second click to confirm',
);

console.log('- guest drops and comes back');
const before = await C.e(() => ({ m: app.ses.self.m, h: app.ses.self.h, pid: app.ses.pid }));
await C.p.reload();
ok(await A.wait((p) => !app.ses.S.players[p].on, before.pid, 40000), 'host notices the drop');
await C.p.waitForFunction(() => window.ready, null, { timeout: 120000 });
await C.e(kit);
await C.e((c) => app.join(c), code);
ok(await C.wait(() => app.state === 'game', null, 60000), 'she rejoins');
const after = await C.e(() => ({ m: app.ses.self.m, h: app.ses.self.h, car: !!kit.mycar() }));
ok(after.m === before.m && after.h === before.h && after.car, `with house ${after.h + 1}, ${after.m} mk and the car`);

console.log('- host tab in the background');
await A.e(() => {
  Object.defineProperty(document, 'hidden', { get: () => true, configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
});
const m1 = await B.e(() => app.ses.S.meta.m.t);
await B.e(() => kit.wait(+(new URLSearchParams(location.search).get('hide') ?? 15) * 1000));
const m2 = await B.e(() => app.ses.S.meta.m.t),
  act = await B.e(() => app.ses.act('dbg', { money: 1 }));
ok(m2 > m1 + 5 && act.ok, `world clock kept running (${(m2 - m1).toFixed(1)} game minutes) and requests are answered`);
await A.e(() => {
  delete document.hidden;
  document.dispatchEvent(new Event('visibilitychange'));
});

console.log('- different version');
const D = await player('Dov', 3);
await D.e((c) => {
  app.join(c);
  app.ses.version = 'old';
}, code);
ok(
  await D.wait(() => /different version/.test(document.body.textContent), null, 60000),
  'a player with another version is turned away with an explanation',
);
await D.c.close();
all.pop();

console.log('- host leaves');
await A.e(() => {
  app.ses.leave();
  app.menu();
});
for (const q of [B, C])
  ok(
    await q.wait(() => app.state === 'menu' && /host closed the party/.test(document.body.textContent), null, 30000),
    `${q.name} is back at the menu with a clear message`,
  );
await B.p.screenshot({ path: 'shots/p-ended.png' });
ok(
  await A.e(() => {
    const s = JSON.parse(localStorage.getItem('potholm.save.main'));
    return Object.keys(s.state.players).length === 3 && Object.values(s.state.furn).some((f) => f.d === 'gnome');
  }),
  'the world is saved in the host’s browser with all three players',
);
await A.e(() => app.host(JSON.parse(localStorage.getItem('potholm.save.main')).state));
const code2 = await A.e(() => app.ses.code);
await A.e(() => app.ses.do('start'));
await C.e((c) => app.join(c), code2);
ok(
  (await C.wait(() => app.state === 'game', null, 60000)) &&
    (await C.e((m) => app.ses.self.m === m.m && app.ses.self.h === m.h, before)),
  'next day: the host reopens the save and Cilla still owns her things',
);
for (const q of all) ok(q.p.errs.length === 0, `${q.name}: no page errors ${q.p.errs.slice(0, 2).join(' | ')}`);
await browser.close();
console.log(fails ? `${fails} FAILED` : 'party checks passed');
process.exit(fails ? 1 : 0);
