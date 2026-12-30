// A tiny Nostr relay for the tests: enough of the protocol for Trystero to match peers without the internet.
import { WebSocketServer } from 'ws';
export function relay(port = 7447) {
  const wss = new WebSocketServer({ port, host: '127.0.0.1' }),
    subs = new Map();
  let n = 0;
  wss.on('connection', (ws) => {
    subs.set(ws, new Map());
    ws.on('close', () => subs.delete(ws));
    ws.on('message', (raw) => {
      let m;
      try {
        m = JSON.parse(raw);
      } catch {
        return;
      }
      const [t, a, ...f] = m;
      if (t === 'REQ') {
        subs.get(ws).set(a, f);
        ws.send(JSON.stringify(['EOSE', a]));
      } else if (t === 'CLOSE') subs.get(ws).delete(a);
      else if (t === 'EVENT') {
        n++;
        ws.send(JSON.stringify(['OK', a.id, true, '']));
        for (const [w, ss] of subs)
          for (const [id, fs] of ss)
            if (
              fs.some(
                (q) =>
                  (!q.kinds || q.kinds.includes(a.kind)) &&
                  (!q['#x'] || a.tags.some((g) => g[0] === 'x' && q['#x'].includes(g[1]))),
              )
            )
              w.send(JSON.stringify(['EVENT', id, a]));
      }
    });
  });
  return {
    close: () => wss.close(),
    get count() {
      return n;
    },
  };
}
if (process.argv[1]?.endsWith('relay.mjs')) {
  relay(+process.argv[2] || 7447);
  console.log('relay on ws://127.0.0.1:' + (process.argv[2] || 7447));
}
