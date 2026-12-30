// The production build under a repository sub-path: size, load time, install files, offline solo, and the update prompt.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import { launch } from '../tools/browser.mjs';
import { serve } from './serve.mjs';
let fails = 0;
const ok = (c, m) => {
  console.log((c ? '  ok   ' : '  FAIL ') + m);
  if (!c) fails++;
};
const build = (id) => execSync('npx vite build', { env: { ...process.env, BUILD_ID: id }, stdio: 'pipe' });
build('first01');
fs.rmSync('dist-old', { recursive: true, force: true });
fs.cpSync('dist', 'dist-old', { recursive: true });
const s = await serve('dist-old', 4181);
const b = await launch();
const c = await b.newContext({ viewport: { width: 640, height: 360 } });
const p = await c.newPage(),
  errs = [];
p.on('pageerror', (e) => errs.push(e.message));
p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
await p.goto(s.url);
await p.waitForFunction(() => window.ready, null, { timeout: 90000 });
const first = s.bytes;
const cold = await p.evaluate(() => performance.now());
ok(s.log.length === 0, `everything loads under /potholm/ ${s.log.join()}`);
ok(first < 10e6, `first download ${(first / 1e6).toFixed(2)} MB compressed`);
console.log(`       menu ready ${(cold / 1000).toFixed(1)} s after opening (software rendering, 2 cores)`);
ok(/first01/.test(await p.textContent('#screen')), 'version is shown');
await p.screenshot({ path: 'shots/w-menu.png' });
const man = await p.evaluate(async () => {
  const l = document.querySelector('link[rel=manifest]').href,
    m = await (await fetch(l)).json();
  const ic = await Promise.all(m.icons.map(async (i) => (await fetch(new URL(i.src, l))).ok));
  return { ...m, ic };
});
ok(
  man.ic.every(Boolean) && man.icons.some((i) => i.purpose === 'maskable') && man.start_url === './',
  'manifest and icons resolve',
);
ok(await p.evaluate(() => navigator.serviceWorker.ready.then((r) => !!r.active)), 'service worker is active');
await p.waitForTimeout(800);
await c.setOffline(true);
await p.reload();
ok(
  await p
    .waitForFunction(() => window.ready, null, { timeout: 90000 })
    .then(
      () => true,
      () => false,
    ),
  'reloads with the network off',
);
await p.evaluate(() => [...document.querySelectorAll('.board')].find((x) => /Play solo/.test(x.textContent)).click());
ok(
  await p
    .waitForFunction(
      () => !document.querySelector('#hud').hidden && /mk/.test(document.querySelector('#purse').textContent),
      null,
      { timeout: 20000 },
    )
    .then(
      () => true,
      () => false,
    ),
  'solo starts offline',
);
await p.waitForTimeout(1500);
await p.screenshot({ path: 'shots/w-offline.png' });
await c.setOffline(false);
build('second2');
s.dir = 'dist';
await p.goto(s.url);
await p.waitForFunction(() => window.ready, null, { timeout: 90000 });
ok(
  await p
    .waitForFunction(() => !document.querySelector('#update').hidden, null, { timeout: 40000 })
    .then(
      () => true,
      () => false,
    ),
  'a new build shows the update prompt',
);
ok(/first01/.test(await p.textContent('#screen')), 'and the old version keeps running until accepted');
await p.screenshot({ path: 'shots/w-update.png' });
await p.click('#update .btn');
await p.waitForTimeout(1500);
await p.waitForFunction(() => window.ready, null, { timeout: 90000 });
ok(/second2/.test(await p.textContent('#screen')), 'accepting it loads the new version');
ok(/Carry on alone/.test(await p.textContent('#screen')), 'the saved world survives the update');
await p.goto(s.url + '?phone');
await p.waitForTimeout(600);
ok(/Best on a desktop/.test(await p.textContent('#screen')), 'touch devices get the desktop note');
await p.screenshot({ path: 'shots/w-phone.png' });
ok(errs.length === 0, 'no errors ' + errs.slice(0, 3).join(' | '));
await b.close();
s.close();
fs.rmSync('dist-old', { recursive: true, force: true });
console.log(fails ? `${fails} FAILED` : 'build checks passed');
process.exit(fails ? 1 : 0);
