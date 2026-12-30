// Plays the game alone in a real browser with real inputs: every job, shopping, loading, furnishing, parts, buying a car, saving.
import fs from 'node:fs';
import { open } from '../tools/play.mjs';
const url = process.env.URL ?? 'http://127.0.0.1:5199/',
  kit = fs.readFileSync(new URL('./kit.js', import.meta.url), 'utf8');
let fails = 0;
const ok = (c, m) => {
  console.log((c ? '  ok   ' : '  FAIL ') + m);
  if (!c) fails++;
  return c;
};
const { b, p } = await open(url + '?debug&nolock', { w: +(process.env.W ?? 480), h: +(process.env.H ?? 270) });
await p.evaluate(() => {
  localStorage.setItem('potholm.settings', JSON.stringify({ quality: 'low', hints: false }));
});
await p.reload();
await p.waitForFunction(() => window.ready);
await p.evaluate(kit);
const E = (f, a) => p.evaluate(f, a),
  shot = (n) => p.screenshot({ path: `shots/s-${n}.png` });
fs.mkdirSync('shots', { recursive: true });
const only = process.argv[2]?.split(',');
const part = async (n, f) => {
  if (only && !only.includes(n)) return;
  console.log('- ' + n);
  const t = Date.now();
  try {
    await f();
  } catch (e) {
    ok(false, `${n} threw: ${e.message.split('\n')[0]}`);
  }
  console.log(`  (${((Date.now() - t) / 1000).toFixed(1)} s)`);
};
await E(() => app.solo(false));
await E(() => kit.wait(1500));
ok(await E(() => game.playing && app.ses.self.h === 0), 'solo game starts with a house');

await part('car', async () => {
  const r = await E(async () => {
    const c = kit.mycar(),
      o = {};
    const h = c.model.parts.hood.handle,
      q = c.place(h[0], h[1], h[2] - 1.0);
    kit.stand(q.x, q.z, c.pos.y);
    await kit.wait(200);
    const p = c.place(...h);
    kit.face(p.x, p.y, p.z);
    await kit.wait(250);
    o.p1 = kit.prompt();
    await kit.press('use');
    await kit.until(() => c.o.dm & 16);
    await kit.wait(1500);
    o.hood = !!(c.o.dm & 16);
    const s = c.place(...c.model.slots.oil.p);
    kit.face(s.x, s.y, s.z);
    await kit.wait(300);
    o.p2 = kit.prompt();
    return o;
  });
  ok(/Open bonnet/.test(r.p1) && r.hood, 'bonnet opens by clicking it: ' + r.p1);
  ok(/Engine oil/.test(r.p2), 'engine bay shows part wear: ' + r.p2);
  await shot('engine');
  const d = await E(async () => {
    const c = kit.mycar();
    await app.ses.act('cardoor', { c: c.id, b: 4 });
    const ok1 = await kit.getIn(c);
    const st = await kit.start();
    game.shift(c.v, 1);
    const a = c.pos.clone();
    const lane = await kit.drive('lane', { back: 1, v: 8 });
    app.ses.act('cardoor', { c: c.id, b: 1 });
    await kit.wait(300);
    const h = c.hinges.find((x) => x.bit === 1),
      a0 = [];
    hold();
    async function hold() {
      kit.hold('fwd');
    }
    for (let i = 0; i < 12; i++) {
      a0.push(+h.a.toFixed(2));
      await kit.wait(120);
    }
    kit.hold('fwd', false);
    await kit.stop();
    await app.ses.act('cardoor', { c: c.id, b: 1 });
    return { ok1, st, moved: a.distanceTo(c.pos), lane, a0, open: Math.max(...a0) };
  });
  ok(d.ok1 && d.st, 'gets in through the door, engine starts');
  ok(d.moved > 20 && d.lane.done, `drives down the lane (${d.moved.toFixed(0)} m, ${d.lane.top} km/h)`);
  ok(d.open > 0.4 && new Set(d.a0).size > 3, 'an open door stays open and swings while driving: ' + d.a0.join(' '));
  await E(() => kit.press('enter'));
  ok(await E(() => kit.until(() => !game.me.car, 3000)), 'gets out');
});
await part('parcels', async () => {
  const r = await E(async () => {
    const o = {};
    o.board = await kit.at(kit.spot('jobs'), 2.2, 0);
    await kit.press('use');
    await kit.wait(200);
    o.panel = app.ui.panel?.id;
    const [id] = Object.entries(app.ses.S.jobs)
      .filter(([, j]) => j.t === 'parcel')
      .sort((a, b) => a[1].to.length - b[1].to.length)[0];
    const notes = [...document.querySelectorAll('.note')].find((n) => /One parcel|parcels/.test(n.textContent));
    notes.querySelector('.btn').click();
    await kit.wait(400);
    app.ui.close();
    await kit.wait(200);
    const j = Object.entries(app.ses.S.jobs).find(([, j]) => j.st === 'on');
    o.job = j[0];
    const it = [...game.items.values()].filter((u) => u.o.job === +j[0]);
    o.n = it.length;
    await kit.wait(1200);
    const u = it[0];
    o.pick = await kit.at({ x: u.pos.x, y: u.pos.y, z: u.pos.z }, 1.3);
    await kit.press('use');
    o.held = !!(await kit.until(() => game.me.heldId === u.id, 2500));
    const c = kit.mycar();
    const bay = game.env.bays.depot;
    c.teleport({ x: bay.x - 0.2, y: bay.y + 0.4, z: bay.z + 6 }, new game._q.constructor());
    await kit.wait(700);
    const tr = c.model.parts.trunk.handle,
      q = c.place(tr[0], tr[1], tr[2] + 1.15);
    kit.stand(q.x, q.z, c.pos.y);
    await kit.wait(150);
    let t = c.place(...tr);
    kit.face(t.x, t.y, t.z);
    await kit.wait(250);
    o.boot = kit.prompt();
    await app.ses.act('cardoor', { c: c.id, b: 5 });
    await kit.wait(1300);
    const C = c.model.cargo;
    t = c.place(0, C.y, C.cz + 0.1);
    kit.face(t.x, t.y, t.z);
    await kit.wait(300);
    o.load = kit.prompt();
    return o;
  });
  ok(/job board/.test(r.board) && r.panel === 'board', 'job board opens');
  ok(r.n > 0 && r.held, `parcel picked up by hand: ${r.pick}`);
  ok(/Load into the boot/.test(r.load), 'boot takes it: ' + r.load);
  await shot('load');
  const s = await E(async () => {
    const o = {};
    await kit.press('use');
    await kit.wait(500);
    const c = kit.mycar(),
      u = [...game.items.values()].find((x) => x.o.l === 'c' && x.o.car === c.id);
    o.in = !!u;
    o.kg = game.cargoOf(c.id);
    if (!u) return o;
    const p = u.m.getWorldPosition(new game._v.constructor());
    await kit.at(p, 1.6);
    kit.face(p.x, p.y, p.z);
    await kit.wait(200);
    o.out = kit.prompt();
    await kit.press('use');
    await kit.until(() => game.me.held, 2000);
    const j = app.ses.S.jobs[u.o.job],
      a = app.ui.addr(j.to[u.o.k]),
      m0 = app.ses.self.m;
    kit.stand(a.x + 1.2, a.z + 1.2, game.T.ground(a.x, a.z, {}).y);
    await kit.wait(200);
    kit.face(a.x, game.me.pos.y, a.z);
    await kit.wait(200);
    await kit.press('drop');
    await kit.until(() => app.ses.self.m > m0, 4000);
    o.gain = app.ses.self.m - m0;
    return o;
  });
  ok(s.in && s.kg > 0, `it rides in the boot and weighs the car down (${s.kg} kg)`);
  ok(s.gain > 0, `delivering pays ${s.gain} mk`);
  await shot('paid');
});
await part('tools', async () => {
  await E(() => app.ses.act('dbg', { money: 3000 }));
  const r = await E(async () => {
    const o = {};
    const s = kit.spot('buy', (s) => s.item === 'axe');
    o.tag = await kit.at(s, 1.5, 0);
    await kit.press('use');
    await kit.wait(250);
    o.panel = app.ui.panel?.id;
    document.querySelector('#screen .btn').click();
    await kit.wait(500);
    app.ui.close();
    const u = await kit.until(() => [...game.items.values()].find((x) => x.o.d === 'axe' && x.o.l === 'w'), 3000);
    await kit.wait(1300);
    o.pick = await kit.at(u.pos, 1.2);
    await kit.press('use');
    await kit.until(() => game.me.held?.d === 'axe', 2500);
    o.held = game.me.held?.d;
    await kit.press('up');
    await kit.until(() => !game.me.held, 2000);
    o.pocket = app.ui.pocketList().length;
    game.input.digit = 1;
    await kit.until(() => game.me.held?.d === 'axe', 2000);
    o.drawn = game.me.held?.d;
    return o;
  });
  ok(r.panel === 'tag' && r.held === 'axe', `buys from the shelf: ${r.tag}`);
  ok(r.pocket === 1 && r.drawn === 'axe', 'tool goes in a pocket and comes out with a number key');
});
await part('wood', async () => {
  if (!(await E(() => game.me.held?.d === 'axe'))) {
    await E(async () => {
      await app.ses.act('dbg', { item: 'axe', p: [game.me.pos.x, game.me.pos.y + 0.5, game.me.pos.z] });
      await kit.wait(600);
      const u = [...game.items.values()].find((x) => x.o.d === 'axe');
      await app.ses.act('take', { i: u.id });
      await kit.wait(300);
    });
  }
  const r = await E(async () => {
    const o = {};
    const t = game.trees.get(0);
    kit.stand(t.e.x + 1.4, t.e.z, t.e.y);
    await kit.wait(300);
    kit.face(t.e.x, t.e.y + 1.3, t.e.z);
    let n = 0;
    while (t.o.st === 0 && n++ < 12) {
      await kit.press('use', 120);
      await kit.wait(950);
    }
    o.swings = n;
    o.felled = t.o.st;
    await kit.until(() => t.fall >= 1, 9000);
    return o;
  });
  ok(r.felled === 1 && r.swings <= 6, `felling axe drops a birch in ${r.swings} swings`);
  await shot('felled');
  const s = await E(async () => {
    const o = {},
      t = game.trees.get(0);
    let n = 0;
    while (t.o.st === 1 && n++ < 24) {
      const d = 1.4 + (4 - t.o.seg) * 1.5,
        x = t.e.x + Math.sin(t.o.dir) * d,
        z = t.e.z + Math.cos(t.o.dir) * d;
      kit.stand(x + Math.cos(t.o.dir) * 1.5, z - Math.sin(t.o.dir) * 1.5, t.e.y);
      await kit.wait(120);
      kit.face(x, game.T.height(x, z) + 0.2, z);
      await kit.press('use', 120);
      await kit.wait(950);
    }
    o.cuts = n;
    await kit.wait(1200);
    let L = [...game.items.values()].filter((u) => u.o.d === 'log');
    o.logs = L.length;
    const u = L[0];
    n = 0;
    while (game.items.get(u.id) && n++ < 8) {
      kit.stand(u.pos.x + 1.3, u.pos.z, u.pos.y);
      await kit.wait(120);
      kit.face(u.pos.x, u.pos.y, u.pos.z);
      await kit.press('use', 120);
      await kit.wait(950);
    }
    await kit.until(() => [...game.items.values()].some((u) => u.o.d === 'firewood'), 2000);
    o.split = [...game.items.values()].filter((u) => u.o.d === 'firewood').length;
    return o;
  });
  ok(s.logs === 4, `trunk cut into ${s.logs} logs (${s.cuts} swings)`);
  ok(s.split >= 2 && s.split % 2 === 0, `a log splits into firewood (${s.split} pieces)`);
  await shot('wood');
});
await part('mow', async () => {
  const r = await E(async () => {
    const o = {};
    await app.ses.act('pocket');
    const j = Object.entries(app.ses.S.jobs).filter(([, j]) => j.t === 'mow')[0];
    await app.ses.act('jobtake', { j: +j[0] });
    const L = game.lawns.get(+j[0]),
      l = L.L;
    kit.stand(l.x, l.z + l.d / 2 - 1.2, l.y);
    await app.ses.act('dbg', { item: 'mower2', p: [l.x + 1, l.y + 0.6, l.z + l.d / 2 - 1] });
    await kit.wait(700);
    const u = [...game.items.values()].find((x) => x.o.d === 'mower2');
    await app.ses.act('take', { i: u.id });
    await kit.wait(400);
    game.me.yaw = 0;
    game.me.pitch = -0.35;
    await kit.press('use');
    await kit.wait(200);
    o.motor = game.me.tools.motor;
    kit.hold('fwd');
    await kit.wait(3500);
    kit.hold('fwd', false);
    await kit.wait(500);
    o.who = j[1].who[app.ses.pid] ?? app.ses.S.jobs[j[0]].who[app.ses.pid];
    o.tot = j[1].tot;
    o.name = l.name;
    return o;
  });
  ok(r.motor && r.who > 12, `petrol mower cuts ${r.who} of ${r.tot} squares at ${r.name}`);
  await shot('mow');
  await E(() => kit.press('drop'));
});
await part('fish', async () => {
  const r = await E(async () => {
    const o = {};
    if (game.me.held)
      await app.ses.act('drop', {
        i: game.me.heldId,
        p: [game.me.pos.x, game.me.pos.y, game.me.pos.z],
        q: [0, 0, 0, 1],
      });
    const P = game.env.areas.pier;
    kit.stand(P.x, P.z, P.y);
    await app.ses.act('dbg', { item: 'rod2', p: [P.x, P.y + 0.6, P.z] });
    await kit.wait(700);
    const u = [...game.items.values()].find((x) => x.o.d === 'rod2');
    await app.ses.act('take', { i: u.id });
    await kit.wait(300);
    const a = Math.atan2(-(-340 - P.x), -(250 - P.z));
    game.me.yaw = a;
    game.me.pitch = 0.05;
    kit.hold('use');
    await kit.wait(700);
    kit.hold('use', false);
    const T = game.me.tools;
    await kit.until(() => T.fishing?.s === 'wait', 5000);
    o.cast = T.fishing?.s;
    if (T.fishing) T.fishing.next = 0.5;
    await kit.until(() => T.fishing?.s === 'bite', 6000, 20);
    await kit.press('use', 60);
    o.bite = T.fishing?.s;
    if (T.fishing?.fish) {
      T.fishing.fish.kg = 0.8;
      T.fishing.fish.pull = 0.6;
    }
    const t0 = performance.now();
    while (T.fishing && performance.now() - t0 < 45000) {
      kit.hold('use', T.fishing.ten < 0.7);
      await kit.wait(40);
    }
    kit.hold('use', false);
    await kit.wait(700);
    const f = Object.values(app.ses.S.items).find((i) => i.d.startsWith('fish_'));
    o.fish = f && f.d + ' ' + f.kg;
    return o;
  });
  ok(r.cast === 'wait' && r.bite === 'fight', 'casts, waits, hooks');
  ok(r.fish, `lands a fish: ${r.fish}`);
  await shot('fish');
  const s = await E(async () => {
    const m = app.ses.self.m;
    if (!game.me.held?.d.startsWith('fish_')) return -1;
    await kit.at(kit.spot('sellfish'), 1.5, 0);
    await kit.wait(200);
    const t = kit.prompt();
    await kit.press('use');
    await kit.until(() => app.ses.self.m > m, 3000);
    return [t, app.ses.self.m - m];
  });
  ok(s[1] > 0, `fish sells for ${s[1].toFixed(1)} mk`);
});
await part('scrap', async () => {
  const s = await E(async () => {
    const m = app.ses.self.m,
      u = [...game.items.values()].find((x) => x.o.d.startsWith('scrap_') && x.o.l === 'w');
    await kit.at(u.pos, 1.5);
    await kit.press('use');
    await kit.until(() => game.me.heldId === u.id, 2500);
    const z = game.env.areas.scale;
    kit.stand(z.x, z.z + 1.6, z.y);
    await kit.wait(200);
    kit.face(z.x, z.y, z.z);
    await kit.wait(150);
    await kit.press('drop');
    await kit.wait(1500);
    const l = await kit.at(kit.spot('sellscrap'), 1.4, 0);
    await kit.press('use');
    await kit.until(() => app.ses.self.m > m, 3000);
    return [l, u.o.d, app.ses.self.m - m];
  });
  ok(s[2] > 0, `${s[1]} on the scale pays ${s[2]} mk`);
  await shot('scrap');
});
await part('fuel', async () => {
  const s = await E(async () => {
    const c = kit.mycar(),
      P = kit.spot('pump');
    c.v.fuel = 4;
    await app.ses.act('carstat', { c: c.id, fuel: 4 });
    c.teleport({ x: P.x - 2.2, y: P.y - 0.6, z: P.z }, new game._q.constructor());
    await kit.wait(800);
    const m = app.ses.self.m;
    await kit.at(P, 1.3, -1.2);
    await kit.press('use');
    await kit.wait(200);
    const noz = !!game.nozzle;
    const F = c.model.fuelCap,
      p = c.place(...F),
      o = c.place(F[0] + 1.0, F[1], F[2]);
    kit.stand(o.x, o.z, c.pos.y);
    await kit.wait(200);
    kit.face(p.x, p.y, p.z);
    await kit.wait(200);
    const t = kit.prompt();
    kit.hold('use');
    await kit.wait(3500);
    kit.hold('use', false);
    await kit.wait(200);
    await kit.at(P, 1.3, -1.2);
    await kit.press('use');
    await kit.wait(500);
    return { noz, t, fuel: c.o.fuel, paid: m - app.ses.self.m };
  });
  ok(s.noz && s.fuel > 7 && s.paid > 3, `pump nozzle fills the tank: ${s.fuel} l, ${s.paid.toFixed(1)} mk`);
  await shot('fuel');
});
await part('parts', async () => {
  const s = await E(async () => {
    const o = {},
      c = kit.mycar();
    if (game.me.held)
      await app.ses.act('drop', { i: game.me.heldId, p: [c.pos.x + 3, c.pos.y + 0.5, c.pos.z], q: [0, 0, 0, 1] });
    for (const d of ['spanner2', 'plugs']) {
      await app.ses.act('dbg', { item: d, p: [c.pos.x + 2, c.pos.y + 0.8, c.pos.z] });
      await kit.wait(400);
    }
    const sp = [...game.items.values()].find((u) => u.o.d === 'spanner2');
    await app.ses.act('take', { i: sp.id });
    await kit.wait(200);
    await app.ses.act('pocket');
    if (!(c.o.dm & 16)) await app.ses.act('cardoor', { c: c.id, b: 4 });
    await kit.wait(1500);
    const S = c.model.slots.plugs.p,
      q = c.place(S[0], S[1], -(c.spec.shape.f + 0.55));
    const look = async () => {
      kit.stand(q.x, q.z, c.pos.y);
      await kit.wait(200);
      const p = c.place(...S);
      kit.face(p.x, p.y, p.z);
      await kit.wait(250);
      return kit.prompt();
    };
    o.t1 = await look();
    for (let i = 0; i < 6 && c.o.w.plugs >= 0; i++) {
      await kit.press('use');
      await kit.wait(150);
    }
    o.out = c.o.w.plugs;
    await kit.wait(300);
    o.old = game.me.held?.d;
    await app.ses.act('drop', { i: game.me.heldId, p: [c.pos.x + 3, c.pos.y + 0.5, c.pos.z], q: [0, 0, 0, 1] });
    const nu = [...game.items.values()].find((u) => u.o.d === 'plugs' && u.o.v === 1);
    await kit.wait(200);
    await app.ses.act('take', { i: nu.id });
    await kit.wait(300);
    o.t2 = await look();
    await kit.press('use');
    await kit.wait(400);
    o.in = c.o.w.plugs;
    return o;
  });
  ok(/Undo bolts/.test(s.t1) && s.out === -1 && s.old === 'plugs', `old plugs come out: ${s.t1}`);
  ok(/Fit/.test(s.t2) && s.in === 1, 'new plugs go in');
  await shot('parts');
});
await part('home', async () => {
  const s = await E(async () => {
    const o = {},
      h = game.houses[0];
    if (game.me.held)
      await app.ses.act('drop', {
        i: game.me.heldId,
        p: [game.me.pos.x, game.me.pos.y + 0.5, game.me.pos.z],
        q: [0, 0, 0, 1],
      });
    const D = h.doors[0];
    kit.stand(D.x - Math.cos(h.P.yaw) * 0 + Math.sin(h.P.yaw) * 1.3, D.z + Math.cos(h.P.yaw) * 1.3, D.y - 1);
    await kit.wait(300);
    kit.face(D.x, D.y, D.z);
    await kit.wait(250);
    o.door = kit.prompt();
    await kit.press('use');
    await kit.wait(900);
    o.open = app.ses.S.houses[0].dr & 1;
    const w = h.worldOf([-4.5, 0.4, 9.5]);
    game.me.spawn(w.x, w.y, w.z);
    await app.ses.act('dbg', { item: 'sofa', p: [w.x, w.y + 0.8, w.z] });
    await kit.wait(600);
    const u = [...game.items.values()].find((x) => x.o.d === 'box' && x.o.v === 'sofa');
    await app.ses.act('take', { i: u.id });
    await kit.wait(300);
    const t = h.worldOf([-6.4, 0.36, 8.2]);
    kit.face(t.x, t.y, t.z);
    await kit.wait(400);
    o.ghost = game.me.ghost.visible;
    o.t = kit.prompt();
    return o;
  });
  ok(/Open door/.test(s.door) && s.open, 'front door opens');
  ok(s.ghost, 'ghost preview: ' + s.t);
  await shot('ghost');
  const r = await E(async () => {
    const o = {},
      h = game.houses[0];
    for (let i = 0; i < 8 && game.me.place?.bad; i++) {
      await kit.press('rotate');
      await kit.wait(100);
    }
    o.bad = game.me.place?.bad;
    await kit.press('use');
    await kit.wait(500);
    const f = Object.entries(app.ses.S.furn).find(([, f]) => f.d === 'sofa');
    o.placed = !!f;
    if (!f) return o;
    await kit.press('decorate');
    const w = h.worldOf(f[1].p);
    kit.face(w.x, w.y + 0.4, w.z);
    await kit.wait(300);
    o.edit = kit.prompt();
    await kit.press('use');
    await kit.wait(300);
    o.moving = game.me.moving;
    const was = [...f[1].p];
    const t = h.worldOf([-6.2, 0.36, 8.8]);
    kit.face(t.x, t.y, t.z);
    await kit.wait(300);
    await kit.press('use');
    await kit.wait(500);
    o.moved = Math.hypot(app.ses.S.furn[f[0]].p[0] - was[0], app.ses.S.furn[f[0]].p[2] - was[2]) > 0.05;
    const w2 = h.worldOf(app.ses.S.furn[f[0]].p);
    kit.face(w2.x, w2.y + 0.4, w2.z);
    await kit.wait(300);
    const m = app.ses.self.m;
    await kit.press('sell');
    await kit.wait(400);
    o.sold = app.ses.self.m - m;
    await kit.press('decorate');
    return o;
  });
  ok(r.placed, 'sofa placed' + (r.bad ? ': ' + r.bad : ''));
  ok(/move/.test(r.edit ?? '') && r.moving && r.moved, 'decorate mode moves it');
  ok(r.sold === 60, `sells for half (${r.sold} mk)`);
  await shot('home');
});
await part('dealer', async () => {
  const s = await E(async () => {
    const o = {};
    await app.ses.act('dbg', { money: 9000 });
    const u = [...game.cars.values()].find((c) => c.o.sale?.lot === 'new' && c.o.m === 'aurelin');
    const S = u.spec.shape,
      p = u.place(0, S.roof + 0.2, -(S.zWs + S.zRoofB) / 2),
      q = u.place(2.2, 0, 0);
    kit.stand(q.x, q.z, u.pos.y);
    await kit.wait(250);
    kit.face(p.x, p.y, p.z);
    await kit.wait(250);
    o.t = kit.prompt();
    await kit.press('use');
    await kit.wait(300);
    o.panel = app.ui.panel?.id;
    o.auto = /Automatic gearbox/.test(document.querySelector('#screen').textContent);
    document.querySelectorAll('.sw button')[3].click();
    await kit.wait(200);
    return o;
  });
  ok(s.panel === 'car' && s.auto, `price card states the gearbox: ${s.t}`);
  await shot('card');
  const r = await E(async () => {
    const o = {};
    const n = game.cars.size;
    document.querySelector('#screen .btn.red').click();
    await kit.until(() => game.cars.size > n, 3000);
    app.ui.close();
    await kit.wait(600);
    const c = [...game.cars.values()].find((c) => c.o.o === app.ses.pid && c.o.m === 'aurelin');
    o.col = c.o.c;
    o.in = await kit.getIn(c);
    await kit.start();
    game.shift(c.v, 1);
    game.shift(c.v, 1);
    game.shift(c.v, 1);
    o.gear = c.v.gear;
    const a = c.pos.clone();
    kit.hold('fwd');
    await kit.wait(2500);
    kit.hold('fwd', false);
    o.moved = a.distanceTo(c.pos);
    await kit.stop();
    return o;
  });
  ok(r.in && r.gear === 'D' && r.moved > 3, `bought in ${r.col}, drives off by itself in D (${r.moved.toFixed(0)} m)`);
  await shot('auto');
});
await part('testdrive', async () => {
  const r = await E(async () => {
    if (game.me.car) {
      await kit.press('enter');
      await kit.wait(600);
    }
    const u = [...game.cars.values()].find((c) => c.o.sale?.lot === 'new' && c.o.m === 'merle');
    const q = await app.ses.act('testdrive', { c: u.id });
    const i = await kit.getIn(u);
    await kit.start();
    game.shift(u.v, 1);
    const a = u.pos.clone();
    kit.hold('fwd');
    await kit.wait(2000);
    kit.hold('fwd', false);
    const mv = a.distanceTo(u.pos);
    await kit.stop();
    await kit.press('enter');
    await kit.wait(1500);
    const s = game.env.slots.new[u.o.sale.slot];
    return [q.ok, i, mv, Math.hypot(u.pos.x - s.x, u.pos.z - s.z)];
  });
  ok(r[0] && r[1] && r[2] > 2 && r[3] < 1.5, `test drive ${r[2].toFixed(0)} m, car returns to its bay`);
});
await part('garage', async () => {
  const r = await E(async () => {
    const c = kit.mycar(),
      s = kit.spot('garage'),
      y = s.bays[1];
    await app.ses.act('dbg', { money: 500 });
    c.o.dmg = [0.5, 0.2, 0.3, 0.3];
    await app.ses.act('carstat', { c: c.id, dmg: c.o.dmg, dirt: 0.8 });
    c.teleport({ x: y.x, y: y.y + 0.4, z: y.z }, new game._q.constructor());
    await kit.wait(700);
    const t = await kit.at(s, 1.7, 0);
    await kit.press('use');
    await kit.wait(300);
    const pn = app.ui.panel?.id;
    const sw = [...document.querySelectorAll('.sw button')];
    sw[4]?.click();
    await kit.wait(400);
    [...document.querySelectorAll('#screen .btn')].find((b) => /Fix everything/.test(b.textContent))?.click();
    await kit.wait(400);
    app.ui.close();
    return { t, pn, c: c.o.c, ru: c.o.ru, d: c.o.dmg.join() };
  });
  ok(r.pn === 'garage' && r.ru === 0 && r.d === '0,0,0,0', `garage respray (${r.c}) and repair`);
  await shot('garage');
});
await part('taxi', async () => {
  const r = await E(async () => {
    const o = {};
    if (game.me.held) await kit.press('drop');
    let c = [...game.cars.values()].find((c) => c.o.o === app.ses.pid && c.spec.taxi);
    if (!c) {
      await app.ses.act('dbg', {
        car: 'bergman',
        p: [game.me.pos.x + 5, game.me.pos.y + 0.5, game.me.pos.z + 20],
        yaw: 0,
      });
      await kit.wait(500);
      c = [...game.cars.values()].find((c) => c.o.o === app.ses.pid && c.spec.taxi);
    }
    await app.ses.act('dbg', { item: 'taxisign', p: [game.me.pos.x, game.me.pos.y + 1, game.me.pos.z] });
    await kit.wait(500);
    const u = [...game.items.values()].find((x) => x.o.d === 'taxisign');
    await app.ses.act('take', { i: u.id });
    await kit.wait(200);
    o.sign = (await app.ses.act('taxisign', { c: c.id })).ok;
    const [id, j] = Object.entries(app.ses.S.jobs).find(([, j]) => j.t === 'taxi' && j.st === 'wait');
    const s = game.env.stops[j.at],
      y = game.T.ground(s.x, s.z, {}).y;
    c.teleport({ x: s.x + 5, y: y + 0.8, z: s.z }, new game._q.constructor());
    await kit.wait(900);
    await kit.getIn(c);
    await kit.wait(700);
    o.hint = kit.prompt();
    await kit.press('use');
    await kit.until(() => app.ses.S.jobs[id]?.st === 'ride', 3000);
    o.ride = app.ses.S.jobs[id]?.st;
    o.seat = c.o.seats.join();
    await kit.wait(800);
    return { ...o, id };
  });
  ok(r.sign && r.ride === 'ride' && /@/.test(r.seat), `passenger boards: ${r.hint}`);
  await shot('taxi');
  const q = await E(async (id) => {
    const j = app.ses.S.jobs[id],
      c = game.me.car,
      s = game.env.stops[j.to],
      m = app.ses.self.m;
    c.teleport({ x: s.x + 4, y: game.T.ground(s.x + 4, s.z, {}).y + 0.8, z: s.z }, new game._q.constructor());
    await kit.wait(1200);
    const h = kit.prompt();
    await kit.press('use');
    await kit.until(() => app.ses.self.m > m, 3000);
    return [h, app.ses.self.m - m];
  }, r.id);
  ok(q[1] > 0, `${q[0]}: ${q[1]} mk with tip`);
  await E(async () => {
    await kit.press('enter');
    await kit.wait(800);
  });
});
await part('walking', async () => {
  const r = await E(async () => {
    if (game.me.held) await kit.press('drop');
    const st = game.me.step.bind(game.me),
      out = {};
    let V = [];
    game.me.step = (dt, i) => {
      const q = game.me.pos.clone();
      st(dt, i);
      V.push([Math.hypot(game.me.pos.x - q.x, game.me.pos.z - q.z) / dt, Math.hypot(game.me.vel.x, game.me.vel.z)]);
    };
    for (const [n, x, z, yaw] of [
      ['lane', -520, -360, 0],
      ['hardware', 474, 306, 0],
      ['furniture', 386, 330, Math.PI],
      ['depot', 386, 306, 0],
    ]) {
      kit.stand(x, z);
      game.me.yaw = yaw;
      await kit.wait(800);
      V = [];
      kit.hold('fwd');
      await kit.wait(2200);
      kit.hold('fwd', false);
      out[n] = V.filter((q, i) => i > 20 && q[1] > 3 && q[0] < q[1] * 0.3).length;
    }
    delete game.me.step;
    return out;
  });
  ok(
    Object.values(r).every((n) => n === 0),
    `no frozen steps while walking, inside or out: ${JSON.stringify(r)}`,
  );
});
await part('engine', async () => {
  const r = await E(async () => {
    const o = {},
      c = kit.mycar(),
      S = () => app.ses.S.cars[c.id];
    if (game.me.held) await kit.press('drop');
    await kit.getIn(c);
    while (!c.v.engine) await kit.start();
    await kit.wait(400);
    await kit.press('enter');
    await kit.until(() => !game.me.car, 4000);
    await kit.until(() => c.mode === 'sleep', 8000);
    await kit.wait(500);
    o.left = [c.v.engine, c.flags & 1, S().en, c.rpm, c.mode];
    const f = c.v.fuel,
      p = c.pos.clone();
    await kit.wait(3000);
    o.drank = f - c.v.fuel;
    o.crept = p.distanceTo(c.pos);
    await kit.getIn(c);
    await kit.wait(500);
    o.back = c.v.engine;
    await kit.press('ignition');
    await kit.wait(400);
    o.off = c.v.engine;
    await kit.press('enter');
    await kit.wait(900);
    o.stays = [c.v.engine, S().en];
    return o;
  });
  ok(r.left[0] && r.left[1] && r.left[2] === 1 && r.left[3] > 500, `engine keeps running when you get out (${r.left})`);
  ok(r.drank > 0 && r.crept < 0.05, `it idles on fuel and stays put (${r.crept.toFixed(3)} m)`);
  ok(r.back && !r.off && !r.stays[0] && !r.stays[1], 'still running on return, tap I stops it, and it stays off');
});
await part('extras', async () => {
  // things the other parts do not touch: power tools, functional furniture, the jerrycan
  const r = await E(async () => {
    const o = {},
      take = async (d) => {
        if (game.me.held) await kit.press('drop');
        await app.ses.act('dbg', { item: d, p: [game.me.pos.x, game.me.pos.y + 0.8, game.me.pos.z] });
        await kit.wait(600);
        const u = [...game.items.values()].filter((x) => x.o.d === d).pop();
        await app.ses.act('take', { i: u.id });
        await kit.wait(300);
      };
    // chainsaw
    const t = game.trees.get(3);
    kit.stand(t.e.x + 1.4, t.e.z, t.e.y);
    await take('chainsaw');
    kit.stand(t.e.x + 1.4, t.e.z, t.e.y);
    await kit.wait(300);
    kit.face(t.e.x, t.e.y + 1.3, t.e.z);
    const t0 = performance.now();
    kit.hold('use');
    await kit.until(() => t.o.st === 1, 15000);
    o.saw = (performance.now() - t0) / 1000;
    o.sawn = t.o.st;
    kit.hold('use', false);
    // self-drive mower: pulls by itself, no walking keys
    const j = Object.entries(app.ses.S.jobs).find(([, q]) => q.t === 'mow' && q.st !== 'done');
    const L = game.lawns.get(+j[0]).L;
    await app.ses.act('jobtake', { j: +j[0] });
    kit.stand(L.x + 2, L.z + L.d / 2 - 1.2, L.y);
    await take('mower3');
    game.me.yaw = 0;
    game.me.pitch = -0.3;
    const z0 = game.me.pos.z;
    await kit.press('use');
    await kit.wait(3000);
    o.self = z0 - game.me.pos.z;
    o.cut = app.ses.S.jobs[j[0]].who[app.ses.pid] ?? 0;
    await kit.press('use');
    await kit.press('drop');
    return o;
  });
  ok(r.sawn === 1 && r.saw < 9, `chainsaw fells a tree in ${r.saw.toFixed(1)} s`);
  ok(r.self > 2 && r.cut > 10, `self-drive mower pulls ${r.self.toFixed(1)} m by itself and cuts ${r.cut} squares`);
  const f = await E(async () => {
    const o = {},
      h = game.houses[0],
      H = app.ses.host;
    const put = (d, p, r = 0) => {
      const id = H.id();
      H.S.furn[id] = { d, h: 0, p, r, on: 0 };
      H.touch('furn', id);
      return id;
    };
    const id = {
      bed: put('bed', [-7.4, 0.362, 9.6]),
      fridge: put('fridge', [-4, 0.362, 9.9], Math.PI),
      radio: put('radio', [-5.6, 0.362, 9.9], Math.PI),
      bbq: put('bbq', [-8, 0, -5]),
    };
    await kit.wait(700);
    o.kinds = Object.keys(id)
      .filter((k) => !app.ses.S.furn[id[k]])
      .join();
    const use = async (k, dx, dz, dy) => {
      const q = app.ses.S.furn[id[k]].p,
        w = h.worldOf([q[0] + dx, q[1] + 0.05, q[2] + dz]),
        a = h.worldOf([q[0], q[1] + dy, q[2]]);
      game.me.spawn(w.x, w.y, w.z);
      await kit.wait(300);
      kit.face(a.x, a.y, a.z);
      await kit.wait(300);
      const p = kit.prompt();
      await kit.press('use');
      await kit.wait(500);
      return p;
    };
    o.fridge = await use('fridge', 0, -1.2, 0.9);
    o.fridgeOn = app.ses.S.furn[id.fridge].on;
    o.say = kit.toasts();
    o.radio = await use('radio', 0, -1.2, 0.2);
    o.radioOn = app.ses.S.furn[id.radio].on;
    // fish on the grill
    o.bbq = await use('bbq', 0, -1.4, 0.7);
    await app.ses.act('dbg', { item: 'fish_perch', p: [game.me.pos.x, game.me.pos.y + 0.8, game.me.pos.z] });
    await kit.wait(500);
    const u = [...game.items.values()].filter((x) => x.o.d === 'fish_perch' && !x.o.gr).pop();
    await app.ses.act('take', { i: u.id });
    await kit.wait(300);
    o.grill = await use('bbq', 0, -1.4, 0.7);
    o.gr = app.ses.S.items[u.id]?.gr;
    await kit.press('drop');
    // sleep until morning
    await app.ses.act('dbg', { time: 22.5 });
    const day = app.ses.S.meta.m.day;
    o.bed = await use('bed', 1.4, 0, 0.4);
    await kit.until(() => app.ses.S.meta.m.day > day, 5000);
    o.day = app.ses.S.meta.m.day - day;
    o.t = app.ses.S.meta.m.t / 60;
    return o;
  });
  ok(f.fridgeOn === 1 && /edible/.test(f.fridge), `fridge opens: ${f.say.slice(-60)}`);
  ok(f.radioOn === 1, `radio: ${f.radio}`);
  ok(f.gr === 1, `barbecue: "${f.bbq}", then "${f.grill}"`);
  ok(f.day === 1 && f.t >= 7 && f.t < 7.3, `sleeping skips to the morning of the next day: "${f.bed}"`);
  const c = await E(async () => {
    const o = {},
      s = kit.spot('pump');
    await app.ses.act('dbg', { money: 100 });
    kit.stand(s.x, s.z + 1.6, s.y);
    await app.ses.act('dbg', { item: 'jerrycan', p: [game.me.pos.x, game.me.pos.y + 0.8, game.me.pos.z] });
    await kit.wait(500);
    const u = [...game.items.values()].filter((x) => x.o.d === 'jerrycan').pop();
    await app.ses.act('take', { i: u.id });
    await kit.wait(200);
    const v0 = u.o.v || 0;
    o.p = await kit.at(s, 1.3, -1.2);
    const m = app.ses.self.m;
    kit.hold('use');
    await kit.wait(3500);
    kit.hold('use', false);
    await kit.wait(300);
    o.got = app.ses.S.items[u.id].v - v0;
    o.paid = m - app.ses.self.m;
    const k = kit.mycar();
    k.teleport({ x: s.x + 9, y: game.T.height(s.x + 9, s.z + 9) + 0.8, z: s.z + 9 }, new game._q.constructor());
    await kit.wait(900);
    await app.ses.act('carstat', { c: k.id, fuel: 5 });
    k.o.fuel = 5;
    const q = k.model.fuelCap,
      cap = k.place(...(Array.isArray(q) ? q : [q.x, q.y, q.z])),
      out = k.place((q.x ?? q[0]) * 2.2, 0, q.z ?? q[2]);
    kit.stand(out.x, out.z, k.pos.y);
    await kit.wait(250);
    kit.face(cap.x, cap.y, cap.z);
    await kit.wait(250);
    o.p2 = kit.prompt();
    const f0 = app.ses.S.cars[k.id].fuel;
    kit.hold('use');
    await kit.wait(2500);
    kit.hold('use', false);
    await kit.wait(300);
    o.poured = app.ses.S.cars[k.id].fuel - f0;
    o.why = [
      f0,
      app.ses.S.cars[k.id].fuel,
      k.id,
      k.o.m,
      game.me.held?.d,
      game.me.held?.v,
      !!game.nozzle,
      kit.toasts(),
    ].join(' | ');
    await kit.press('drop');
    return o;
  });
  ok(c.got > 2 && c.paid > 0, `jerrycan fills (${c.got.toFixed(1)} l for ${c.paid.toFixed(1)} mk): ${c.p}`);
  ok(c.poured > 1, `and empties into the car (${c.poured.toFixed(1)} l): ${c.p2} ${c.poured > 1 ? '' : c.why}`);
});
await part('settings', async () => {
  const pg = await E(() => {
    app.ses.save();
    return app.ses.S.meta.m.day;
  });
  await p.keyboard.press('Escape');
  const vis = (t) => p.locator('#screen button', { hasText: new RegExp(`^${t}$`) }).first();
  await vis('Controls').click();
  const row = p.locator('#screen tr', { hasText: 'Shift up' }).first();
  await row.locator('button').click();
  await p.keyboard.press('KeyU');
  ok(/U/.test(await row.locator('button').textContent()), 'key rebinding: Shift up is now U');
  ok(await E(() => JSON.parse(localStorage.getItem('potholm.settings')).keys.up === 'KeyU'), 'and it is stored');
  await vis('Defaults').click();
  await vis('Done').click();
  await vis('Settings').click();
  const [dl] = await Promise.all([p.waitForEvent('download'), vis('Export to file').click()]);
  const file = 'shots/' + dl.suggestedFilename();
  await dl.saveAs(file);
  const j = JSON.parse(fs.readFileSync(file, 'utf8'));
  ok(
    j.state.meta.m.day === pg && Object.keys(j.state.cars).length > 3,
    `export writes ${dl.suggestedFilename()} (${(fs.statSync(file).size / 1024).toFixed(0)} kB)`,
  );
  // import into the menu of a fresh browser profile
  await E(() => localStorage.removeItem('potholm.save.main'));
  await p.reload();
  await p.waitForFunction(() => window.ready);
  await p.evaluate(kit);
  await vis('Settings').click();
  await p.locator('#screen input[type=file]').setInputFiles(file);
  await p.waitForTimeout(500);
  await E(() => app.solo(true));
  await E(() => kit.wait(1500));
  ok((await E(() => app.ses.S.meta.m.day)) === pg, 'import brings the world back');
});
await part('save', async () => {
  const a = await E(() => {
    app.ses.save();
    const S = app.ses.S;
    return {
      m: app.ses.self.m,
      cars: Object.values(S.cars).filter((c) => c.o === app.ses.pid).length,
      items: Object.keys(S.items).length,
      furn: Object.keys(S.furn).length,
      x: game.me.pos.x,
      day: S.meta.m.day,
    };
  });
  await p.reload();
  await p.waitForFunction(() => window.ready);
  await p.evaluate(kit);
  ok(await E(() => /Carry on alone/.test(document.body.textContent)), 'menu offers the saved world');
  await E(() => app.solo(true));
  await E(() => kit.wait(1500));
  const c = await E(() => {
    const S = app.ses.S;
    return {
      m: app.ses.self.m,
      cars: Object.values(S.cars).filter((c) => c.o === app.ses.pid).length,
      items: Object.keys(S.items).length,
      furn: Object.keys(S.furn).length,
      x: game.me.pos.x,
      day: S.meta.m.day,
    };
  });
  ok(
    a.m === c.m && a.cars === c.cars && a.furn === c.furn && Math.abs(a.x - c.x) < 2,
    `reload keeps everything: ${JSON.stringify(c)}`,
  );
});
ok(p.errs.length === 0, `no page errors (${p.errs.slice(0, 3).join(' | ')})`);
console.log(await E(() => JSON.stringify(game.stats)));
await b.close();
console.log(fails ? `${fails} FAILED` : 'solo checks passed');
process.exit(fails ? 1 : 0);
