// A full party: eight pages join one room over WebRTC (28 connections), everybody sees everybody, the ninth is refused.
import fs from 'node:fs';
import { open } from '../tools/play.mjs';
import { launch } from '../tools/browser.mjs';
import { relay } from './relay.mjs';
const base = process.env.URL ?? 'http://127.0.0.1:5199/',
  port = 7500 + Math.floor(Math.random() * 90),
  U = `${base}?debug&nolock&relay=ws://127.0.0.1:${port}`,
  kit = fs.readFileSync(new URL('./kit.js', import.meta.url), 'utf8');
relay(port);
let fails = 0;
const ok = (c, m) => {
  console.log((c ? '  ok   ' : '  FAIL ') + m);
  if (!c) fails++;
};
const browser = await launch(),
  all = [];
const player = async (name, color) => {
  const q = await open(U, { browser, name, w: 200, h: 112 });
  await q.p.evaluate(
    ([n, c]) => {
      localStorage.setItem('potholm.settings', JSON.stringify({ quality: 'low', hints: false, scale: 0.5 }));
      const me = JSON.parse(localStorage.getItem('potholm.me'));
      localStorage.setItem('potholm.me', JSON.stringify({ ...me, name: n, color: c }));
    },
    [name, color],
  );
  await q.p.reload();
  await q.p.waitForFunction(() => window.ready, null, { timeout: 180000 });
  await q.p.evaluate(kit);
  q.name = name;
  q.wait = (f, a, t = 90000) =>
    q.p.waitForFunction(f, a, { timeout: t, polling: 250 }).then(
      () => true,
      () => false,
    );
  return q;
};
const names = ['Anna', 'Bo', 'Cilla', 'Dag', 'Elin', 'Folke', 'Greta', 'Hugo'];
for (let i = 0; i < 8; i++) {
  const q = await player(names[i], i);
  all.push(q);
  if (!i) await q.p.evaluate(() => app.host(null));
  else {
    const code = await all[0].p.evaluate(() => app.ses.code),
      t = Date.now();
    await q.p.evaluate((c) => app.join(c), code);
    ok(
      await q.wait(() => app.state === 'lobby' || app.state === 'game'),
      `${names[i]} joins in ${((Date.now() - t) / 1000).toFixed(1)} s`,
    );
  }
}
const [A] = all;
await A.p.setViewportSize({ width: 1000, height: 562 });
await A.p.screenshot({ path: 'shots/crowd-lobby.png' });
const ninth = await player('Ines', 3);
await ninth.p.evaluate((c) => app.join(c), await A.p.evaluate(() => app.ses.code));
ok(await ninth.wait(() => /full/i.test(document.body.textContent)), 'the ninth is told that the party is full');
await ninth.p.close();
await A.p.evaluate(() => app.ses.do('start'));
for (const q of all) ok(await q.wait(() => app.state === 'game'), `${q.name} is in the world`);
const houses = await A.p.evaluate(() => new Set(Object.values(app.ses.S.players).map((p) => p.h)).size);
ok(houses === 8, 'eight different houses');
// everybody to the same spot, in a ring
for (const [i, q] of all.entries())
  await q.p.evaluate((i) => {
    const a = (i / 8) * Math.PI * 2;
    kit.stand(-520 + Math.sin(a) * 3.2, -400 + Math.cos(a) * 3.2);
    game.me.yaw = a;
  }, i);
for (const q of all)
  ok(
    await q.wait(() => {
      const r = [...game.people.values()];
      return r.length === 7 && r.every((x) => x.seen && Math.hypot(x.pos.x + 520, x.pos.z + 400) < 4.5);
    }),
    `${q.name} sees the seven others in the ring`,
  );
await A.p.waitForTimeout(1500);
await A.p.screenshot({ path: 'shots/crowd-ring.png' });
const kb = await A.p.evaluate(async () => {
  const sent = async () => {
    let n = 0;
    for (const c of Object.values(app.ses.net.room.getPeers()))
      (await c.connection.getStats()).forEach((r) => (n += r.type === 'transport' ? r.bytesSent : 0));
    return n;
  };
  const a = await sent(),
    t = performance.now();
  await kit.wait(6000);
  return [((await sent()) - a) / (performance.now() - t), app.ses.net.fast.size];
});
ok(kb[1] === 7, `the host has 7 direct connections and sends ${kb[0].toFixed(1)} kB/s in total`);
for (const q of all) ok(q.p.errs.length === 0, `${q.name}: no page errors ${q.p.errs.slice(0, 2).join(' | ')}`);
await browser.close();
console.log(fails ? `${fails} FAILED` : 'crowd checks passed');
process.exit(fails ? 1 : 0);
