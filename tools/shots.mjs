// node tools/shots.mjs <url> <prefix> [w] [h] : one screenshot per view of tools/world.html
import { launch } from './browser.mjs';
const [, , url, out, w = 1200, h = 675] = process.argv;
const b = await launch();
const p = await b.newPage({ viewport: { width: +w, height: +h } });
p.on('console', (m) => {
  if (!/GPU stall|DevTools|vite/.test(m.text())) console.log('[page]', m.text().slice(0, 1800));
});
p.on('pageerror', (e) => console.log('[error]', e.message, e.stack?.split('\n').slice(1, 4).join(' ')));
await p.goto(url + `&w=${w}&h=${h}`);
await p
  .waitForFunction(() => document.title.startsWith('ready'), null, { timeout: 90000 })
  .catch(() => console.log('timeout'));
const n = await p.evaluate(() => window.shots ?? 0);
for (let i = 0; i < n; i++) {
  await p.evaluate((k) => go(k), i);
  await p.screenshot({ path: `${out}${i}.png` });
}
await b.close();
