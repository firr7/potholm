// Counts what the GPU is asked to do with eight players and their cars in view. Frame rate here is software rendering, so only
// draw calls, triangles and script time mean anything.
import fs from 'node:fs';
import { open } from '../tools/play.mjs';
const url = process.env.URL ?? 'http://127.0.0.1:5199/',
  kit = fs.readFileSync(new URL('./kit.js', import.meta.url), 'utf8');
const { b, p } = await open(url + '?debug&nolock', { w: 1920, h: 1080 });
for (const q of ['low', 'medium', 'high']) {
  await p.evaluate((q) => localStorage.setItem('potholm.settings', JSON.stringify({ quality: q, hints: false })), q);
  await p.reload();
  await p.waitForFunction(() => window.ready, null, { timeout: 90000 });
  await p.evaluate(kit);
  const r = await p.evaluate(async () => {
    app.solo(false);
    await kit.wait(1500);
    const H = app.ses.host;
    const bots = [];
    for (let i = 1; i < 8; i++) {
      H.join('bot' + i, { name: 'Bot ' + i, color: i });
      bots.push('bot' + i);
    }
    H.flush();
    await kit.wait(800);
    const S = app.ses.S;
    let k = 0;
    const place = (c, x, z) => {
      c.teleport({ x, y: game.T.ground(x, z, {}).y + 0.4, z }, c.quat.clone());
    };
    for (const c of game.cars.values())
      if (!c.o.sale) {
        place(c, -524 + (k % 2) * 8, -372 - (k >> 1) * 8);
        k++;
      }
    const { Clock } = {
      Clock: class {
        at(n, d) {
          return n - d;
        }
        see() {}
      },
    };
    bots.forEach((b) => app.ses.clocks.set(b, new Clock()));
    const tick = setInterval(() => {
      const now = performance.now();
      bots.forEach((b, i) => {
        const x = -522.5 + (i % 4) * 1.6,
          z = -362 - (i >> 2) * 3;
        game.onPose(b, {
          p: {
            sl: S.players[b].sl,
            t: now,
            x: x + Math.sin(now / 700 + i) * 0.6,
            y: game.T.ground(x, z, {}).y,
            z,
            yaw: now / 1500 + i,
            pitch: 0,
            anim: 1,
            tool: 0,
          },
          cars: [],
          items: [],
        });
      });
    }, 66);
    kit.stand(-520, -352);
    game.me.yaw = 0;
    game.me.pitch = -0.05;
    await kit.wait(6000);
    let js = 0,
      n = 0;
    const R = game.render.bind(game),
      F = game.frame.bind(game);
    let rt = 0;
    game.render = () => {
      const t = performance.now();
      R();
      rt += performance.now() - t;
    };
    game.frame = (t) => {
      const a = performance.now();
      F(t);
      js += performance.now() - a;
      n++;
    };
    await kit.wait(7000);
    clearInterval(tick);
    const st = game.stats,
      info = game.r.info;
    const day = { calls: st.calls, tris: st.tris };
    return {
      ...day,
      people: [...game.people.values()].filter((r) => r.body.g.visible).length,
      cars: [...game.cars.values()].filter((c) => c.g.visible && c.detail.visible).length,
      script: +((js - rt) / n).toFixed(2),
      submit: +(rt / n).toFixed(2),
      geo: info.memory.geometries,
      tex: info.memory.textures,
      prog: info.programs.length,
    };
  });
  await p.screenshot({ path: `shots/perf-${q}.png` });
  console.log(q.padEnd(7), JSON.stringify(r));
}
console.log('heap MB', await p.evaluate(() => Math.round(performance.memory.usedJSHeapSize / 1e6)));
await b.close();
process.exit(0);
