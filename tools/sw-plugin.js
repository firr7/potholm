// Writes sw.js after the build with the exact list of files to cache.
import fs from 'node:fs';
import path from 'node:path';
export function swPlugin() {
  let out = 'dist';
  return {
    name: 'potholm-sw',
    apply: 'build',
    configResolved(c) {
      out = c.build.outDir;
    },
    closeBundle() {
      const files = [];
      const walk = (d) => {
        for (const f of fs.readdirSync(d)) {
          const p = path.join(d, f);
          if (fs.statSync(p).isDirectory()) walk(p);
          else files.push(path.relative(out, p).split(path.sep).join('/'));
        }
      };
      walk(out);
      const list = files.filter((f) => f !== 'sw.js' && !f.endsWith('.map'));
      const stamp =
        list.map((f) => f + fs.statSync(path.join(out, f)).size).join('|') +
        fs.readFileSync(path.join(out, 'index.html'), 'utf8');
      let h = 0;
      for (const ch of stamp) h = (Math.imul(h, 31) + ch.charCodeAt(0)) | 0;
      const src = fs
        .readFileSync(new URL('./sw-template.js', import.meta.url), 'utf8')
        .replace('__FILES__', JSON.stringify(list))
        .replace('__VERSION__', (h >>> 0).toString(36));
      fs.writeFileSync(path.join(out, 'sw.js'), src);
      const total = list.reduce((a, f) => a + fs.statSync(path.join(out, f)).size, 0);
      console.log(`sw.js: ${list.length} files, ${(total / 1e6).toFixed(2)} MB uncompressed`);
    },
  };
}
