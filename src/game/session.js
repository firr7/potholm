// Ties host, client mirror and network together. Solo, hosting and joining all end up with the same `Session` shape.
import { Host } from './host.js';
import { Net } from '../net/net.js';
import { Clock, decodePose } from '../net/pose.js';
import { writeSave } from '../core/store.js';

export class Session {
  constructor({ me, env, version, on, dbg }) {
    this.me = me;
    this.pid = me.pid;
    this.env = env;
    this.version = version;
    this.on = on;
    this.dbg = dbg;
    this.S = null;
    this.host = null;
    this.net = null;
    this.code = '';
    this.seq = 0;
    this.wait = new Map();
    this.peerPid = new Map();
    this.pidPeer = new Map();
    this.heard = new Map();
    this.meshOf = new Map();
    this.clocks = new Map();
    this.ended = false;
    this.pings = {};
    this.saveT = 0;
  }
  get isHost() {
    return !!this.host;
  }
  get self() {
    return this.S?.players[this.pid];
  }

  // ---- hosting (solo is hosting without a network)
  open(state, code) {
    this.host = new Host({
      env: this.env,
      state,
      version: this.version,
      dbg: this.dbg,
      out: (pid, m) => {
        if (!pid || pid === this.pid) this.receive(JSON.parse(JSON.stringify(m)));
        if (this.net) {
          if (!pid)
            for (const [p, q] of this.pidPeer) {
              if (p !== this.pid) this.net.send(q, m);
            }
          else if (this.pidPeer.has(pid)) this.net.send(this.pidPeer.get(pid), m);
        }
      },
    });
    if (code) this.code = code;
    this.host.m.host = this.pid;
    this.host.join(this.pid, this.me);
    this.host.flush();
    this.receive({ k: 'welcome', pid: this.pid, state: this.host.snapshot() });
    if (code) this.connect(code);
  }
  connect(code) {
    this.net = new Net(code, {
      msg: (p, m) => (this.host ? this.fromGuest(p, m) : this.fromHost(p, m)),
      pose: (p, u) => this.pose(p, u),
      join: (p) => {
        if (!this.host) this.hello(p);
      },
      leave: (p) => this.peerGone(p),
      trouble: (e) => {
        this.failed = e.code;
        // two guests who cannot reach each other are no problem, the host passes their movement on
        if (e.code !== 'peer-connect-failed' || this.isHost || !this.S) this.on.trouble?.(e);
      },
    });
  }
  fromGuest(peer, m) {
    if (m.k === 'hello') {
      if (m.v !== this.version) {
        this.net.send(peer, { k: 'refuse', why: 'version', v: this.version });
        return;
      }
      let pid = m.pid;
      const old = this.pidPeer.get(pid);
      if (pid === this.pid || (old && old !== peer && this.net.peers.has(old) && this.host.S.players[pid]?.on))
        pid = m.pid + '~' + (m.tab ?? '2'); // second tab of the same browser
      if (this.host.S.players[pid]?.on) {
        this.peerPid.set(peer, pid);
        this.pidPeer.set(pid, peer);
      } else {
        const r = this.host.join(pid, m);
        if (r.err) {
          this.net.send(peer, { k: 'refuse', why: r.err });
          return;
        }
        this.peerPid.set(peer, pid);
        this.pidPeer.set(pid, peer);
      }
      this.host.flush();
      this.net.send(peer, { k: 'welcome', pid, state: this.host.snapshot() });
      return;
    }
    const pid = this.peerPid.get(peer);
    if (!pid) return;
    if (m.k === 'act') {
      const r = this.host.act(pid, m.n, m.a);
      this.net.send(peer, { k: 'res', i: m.i, ...r });
      this.host.flush();
    } else if (m.k === 'mesh') this.meshOf.set(pid, new Set(m.l));
    else if (m.k === 'bye') this.drop(peer);
  }
  drop(peer) {
    const pid = this.peerPid.get(peer);
    this.peerPid.delete(peer);
    if (pid && this.pidPeer.get(pid) === peer) {
      this.pidPeer.delete(pid);
      this.host.leave(pid);
      this.host.flush();
      this.on.left?.(pid);
    }
  }
  peerGone(peer) {
    if (this.host) {
      this.drop(peer);
      return;
    }
    if (peer === this.hostPeer && !this.ended) {
      this.hostPeer = null;
      this.on.trouble?.({ code: 'host-lost' });
      clearTimeout(this.lost);
      this.lost = setTimeout(() => {
        if (!this.hostPeer)
          this.end(
            'Lost the connection to the host. If they are still playing, join again with the same code: your house, money and things are waiting.',
          );
      }, 15000);
    }
  }

  // ---- joining
  join(code) {
    this.code = code;
    this.connect(code);
    this.lost = setTimeout(() => {
      if (!this.S)
        this.end(
          this.net.peers.size
            ? 'Found the party, but the host did not answer.'
            : this.failed === 'peer-connect-failed'
              ? 'Found the party, but your two networks will not talk to each other directly. Try another network, or see "When friends cannot connect" in the README.'
              : this.failed === 'relay-failed'
                ? 'Could not reach the matchmaking relays. Check your internet connection, or a firewall is in the way.'
                : 'No party found with that code. Check it with your friend, and make sure they still have the game open.',
        );
    }, 45000);
  }
  hello(peer) {
    this.net.send(peer, {
      k: 'hello',
      v: this.version,
      pid: this.me.pid,
      key: this.me.key,
      name: this.me.name,
      color: this.me.color,
      tab: this.me.tab,
    });
  }
  fromHost(peer, m) {
    if (m.k === 'welcome') {
      this.hostPeer = peer;
      clearTimeout(this.lost);
    } else if (m.k === 'refuse') {
      this.end(
        {
          version: `The host runs a different version of the game (${m.v}, yours is ${this.version}). Reload both tabs, then try again.`,
          full: 'That party is full: eight houses, eight people.',
          key: 'Somebody else already uses your player id in this party.',
        }[m.why] ?? 'The host turned you away.',
        m.why,
      );
      return;
    } else if (peer !== this.hostPeer) return;
    this.receive(m);
  }

  // ---- everyone
  receive(m) {
    if (this.ended) return;
    switch (m.k) {
      case 'welcome': {
        const again = !!this.S;
        this.pid = m.pid;
        this.S = m.state;
        this.on.welcome?.(again);
        break;
      }
      case 'patch':
        if (!this.S) return;
        for (const c in m.c)
          for (const id in m.c[c]) {
            const v = m.c[c][id],
              col = this.S[c];
            if (v === null) {
              const o = col[id];
              delete col[id];
              this.on.gone?.(c, id, o);
            } else {
              const isNew = !col[id],
                o = (col[id] ??= {});
              const ch = {};
              for (const k in v) {
                ch[k] = o[k];
                o[k] = v[k];
              }
              this.on.change?.(c, id, o, isNew, v, ch);
            }
          }
        break;
      case 'res': {
        const w = this.wait.get(m.i);
        this.wait.delete(m.i);
        w?.(m);
        break;
      }
      case 'ev':
        this.on.ev?.(m);
        break;
      case 'bye':
        this.end('The host closed the party. The world is saved in their browser.');
        break;
    }
  }
  /** Ask the host to do something. Resolves with {ok, msg, ...}. */
  act(n, a) {
    if (this.ended) return Promise.resolve({ ok: false });
    if (this.host) {
      const r = this.host.act(this.pid, n, a === undefined ? {} : JSON.parse(JSON.stringify(a)));
      this.host.flush();
      return Promise.resolve(r);
    }
    const i = ++this.seq;
    return new Promise((ok) => {
      this.wait.set(i, ok);
      this.net.send(this.hostPeer, { k: 'act', n, a: a ?? {}, i });
      setTimeout(() => {
        if (this.wait.delete(i)) ok({ ok: false, msg: 'The host is not answering.' });
      }, 8000);
    });
  }
  do(n, a) {
    return this.act(n, a).then((r) => {
      if (r.msg) this.on.toast?.(r.msg, !r.ok);
      if (!r.ok) this.on.refused?.(n);
      return r;
    });
  }
  sendPose(u) {
    this.net?.pose(u);
  }
  pose(peer, u) {
    const d = decodePose(u);
    if (!d || !this.S) return;
    const now = performance.now();
    let pid = null;
    for (const q in this.S.players) if (this.S.players[q].sl === d.p.sl && this.S.players[q].on) pid = q;
    if (!pid || pid === this.pid) return;
    if (this.host) {
      if (this.peerPid.get(peer) !== pid) return;
      this.host.setPos(pid, [d.p.x, d.p.y, d.p.z, d.p.yaw]);
      for (const [q, p2] of this.pidPeer)
        if (q !== pid && this.meshOf.has(q) && !this.meshOf.get(q).has(pid)) this.net.pose(u, p2);
    }
    if (this.host || peer !== this.hostPeer || pid === this.S.meta.m.host) this.heard.set(pid, now);
    let c = this.clocks.get(pid);
    if (!c) this.clocks.set(pid, (c = new Clock()));
    c.see(d.p.t, now);
    this.on.pose?.(pid, d, c);
  }
  tick(dt) {
    if (this.ended) return;
    if (this.host) {
      this.host.tick(dt);
      this.flushT = (this.flushT ?? 0) + dt;
      if (this.flushT > 0.1) {
        this.flushT = 0;
        this.host.flush();
      }
      this.saveT += dt;
      if (this.saveT > 60 && this.host.m.phase === 'play') this.save();
    } else if (this.net) {
      this.meshT = (this.meshT ?? 0) + dt;
      if (this.meshT > 3) {
        this.meshT = 0;
        const now = performance.now();
        this.net.send(this.hostPeer, {
          k: 'mesh',
          l: [...this.heard].filter(([, t]) => now - t < 4000).map(([p]) => p),
        });
      }
    }
    if (this.net) {
      this.pingT = (this.pingT ?? 0) + dt;
      if (this.pingT > 4) {
        this.pingT = 0;
        for (const p of this.net.peers) this.net.ping(p).then((v) => (this.pings[p] = v));
      }
    }
  }
  save() {
    this.saveT = 0;
    if (this.host && this.host.m.phase === 'play') return writeSave(this.host.export());
  }
  leave() {
    if (this.ended) return;
    if (this.host) {
      this.save();
      this.net?.send(null, { k: 'bye' });
    } else this.net?.send(this.hostPeer, { k: 'bye' });
    this.ended = true;
    const n = this.net;
    if (n) setTimeout(() => n.leave(), 250);
    clearTimeout(this.lost);
  }
  end(msg, why) {
    if (this.ended) return;
    this.ended = true;
    clearTimeout(this.lost);
    this.net?.leave();
    this.on.end?.(msg, why);
  }
}
