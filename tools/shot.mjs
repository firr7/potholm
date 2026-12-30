// node tools/shot.mjs <url> <out.png> [w] [h]  : quick look at a page that sets document.title to "ready"
import { launch } from './browser.mjs';
const [, , url, out, w = 1200, h = 700] = process.argv;
const b = await launch();
const p = await b.newPage({ viewport: { width: +w, height: +h } });
p.on('console', (m) => {
  if (!/GPU stall|DevTools/.test(m.text())) console.log('[page]', m.text().slice(0, 1500));
});
p.on('pageerror', (e) => console.log('[error]', e.message, e.stack?.split('\n')[1]));
await p.goto(url);
await p
  .waitForFunction(() => document.title.startsWith('ready'), null, { timeout: 60000 })
  .catch((e) => console.log('timeout'));
await p.waitForTimeout(200);
await p.screenshot({ path: out });
await b.close();
