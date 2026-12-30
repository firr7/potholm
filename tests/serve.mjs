// Serves a build the way GitHub Pages does: static files under /repo-name/, nothing else.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
const T = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
};
export function serve(dir, port = 4180, base = '/potholm/') {
  const s = { dir, bytes: 0, log: [] };
  const srv = http.createServer((q, r) => {
    const u = new URL(q.url, 'http://x');
    if (!u.pathname.startsWith(base)) {
      s.log.push('404 ' + u.pathname);
      r.writeHead(404).end('not under ' + base);
      return;
    }
    let f = path.join(s.dir, decodeURIComponent(u.pathname.slice(base.length)) || 'index.html');
    if (!f.startsWith(path.resolve(s.dir)) && !f.startsWith(s.dir)) {
      r.writeHead(403).end();
      return;
    }
    fs.readFile(f, (e, d) => {
      if (e) {
        s.log.push('404 ' + u.pathname);
        r.writeHead(404).end();
        return;
      }
      const z = zlib.gzipSync(d);
      s.bytes += z.length;
      r.writeHead(200, {
        'content-type': T[path.extname(f)] ?? 'application/octet-stream',
        'content-encoding': 'gzip',
        'cache-control': 'max-age=600',
      }).end(z);
    });
  });
  return new Promise((ok) =>
    srv.listen(port, '127.0.0.1', () =>
      ok(Object.assign(s, { url: `http://127.0.0.1:${port}${base}`, close: () => srv.close() })),
    ),
  );
}
if (process.argv[1]?.endsWith('serve.mjs')) {
  const s = await serve(process.argv[2] ?? 'dist', +process.argv[3] || 4180);
  console.log(s.url);
}
