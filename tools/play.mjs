// Drive the real page from a script: node tools/play.mjs <script.mjs>. The script gets helpers and one page.
import { launch } from './browser.mjs';
import path from 'node:path';
export async function open(url, o = {}) {
  const b = o.browser ?? (await launch(o.args ?? []));
  const c = await b.newContext({
    viewport: { width: o.w ?? 960, height: o.h ?? 540 },
    serviceWorkers: o.sw ? 'allow' : 'block',
  });
  const p = await c.newPage();
  p.errs = [];
  const seen = new Map(),
    say = (t) => {
      const n = (seen.get(t) ?? 0) + 1;
      seen.set(t, n);
      if (n < 3 && seen.size < 30) console.log(t);
    };
  p.on('console', (m) => {
    if (/GPU stall|DevTools|\[vite\]/.test(m.text())) return;
    if (m.type() === 'error' || m.type() === 'warning' || o.log) {
      say(`[${o.name ?? 'page'}] ` + m.text().slice(0, 700));
      if (m.type() === 'error') p.errs.push(m.text());
    }
  });
  p.on('pageerror', (e) => {
    say(`[${o.name ?? 'page'} ERROR] ` + e.message + e.stack?.split('\n').slice(1, 4).join(' | '));
    p.errs.push(e.message);
  });
  await p.goto(url);
  await p.waitForFunction(() => window.ready, null, { timeout: 120000 });
  return { b, c, p };
}
if (process.argv[2] && import.meta.url.endsWith(path.basename(process.argv[1])))
  await import(path.resolve(process.argv[2]));
