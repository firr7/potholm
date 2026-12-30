// Trystero room plus one extra unordered, no-retransmit data channel per peer for poses.
import { joinRoom } from 'trystero';
import { APP_ID, RELAY_URLS, TURN_SERVERS } from './config.js';

export class Net {
  constructor(code, h) {
    this.h = h;
    this.fast = new Map();
    this.peers = new Set();
    this.stats = { up: 0, down: 0 };
    const urls = new URLSearchParams(location.search).getAll('relay');
    const relays = urls.length ? urls : RELAY_URLS;
    this.room = joinRoom(
      {
        appId: APP_ID,
        identity: 'none',
        ...(relays.length ? { relayConfig: { urls: relays, redundancy: relays.length } } : {}),
        ...(TURN_SERVERS.length ? { turnConfig: TURN_SERVERS } : {}),
      },
      'p-' + code,
    );
    this.msg = this.room.makeAction('m');
    this.pos = this.room.makeAction('p');
    this.msg.onMessage((d, c) => h.msg(c.peerId, d));
    this.pos.onMessage((d, c) => h.pose(c.peerId, d instanceof Uint8Array ? d : new Uint8Array(d)));
    this.room.onPeerJoin(({ peerId }) => {
      this.peers.add(peerId);
      this.open(peerId);
      h.join(peerId);
    });
    this.room.onPeerLeave(({ peerId }) => {
      this.peers.delete(peerId);
      this.fast.delete(peerId);
      h.leave(peerId);
    });
    this.room.onError?.((e) => {
      if (e.code === 'peer-connect-failed' || e.code === 'relay-failed') h.trouble?.(e);
    });
  }
  open(peer) {
    const pc = this.room.getPeers()[peer]?.connection;
    if (!pc?.createDataChannel) return;
    try {
      const ch = pc.createDataChannel('pose', { negotiated: true, id: 77, ordered: false, maxRetransmits: 0 });
      ch.binaryType = 'arraybuffer';
      ch.onmessage = (e) => {
        this.stats.down += e.data.byteLength;
        this.h.pose(peer, new Uint8Array(e.data));
      };
      this.fast.set(peer, ch);
    } catch (e) {
      console.warn('pose channel', e.message);
    }
  }
  send(peer, m) {
    if (peer && !this.peers.has(peer)) return;
    if (!this.peers.size) return;
    this.msg.send(m, peer ? { target: peer } : undefined).catch(() => {});
  }
  /** Unreliable send to one peer, or to all. Falls back to the reliable channel if the fast one is not open. */
  pose(u, to = null) {
    for (const p of to ? [to] : this.peers) {
      const c = this.fast.get(p);
      this.stats.up += u.length;
      if (c?.readyState === 'open') {
        if (c.bufferedAmount < 65536) c.send(u);
      } else if (!c || c.readyState !== 'connecting') this.pos.send(u, { target: p }).catch(() => {});
    }
  }
  async ping(peer) {
    try {
      return Math.round(await this.room.ping(peer));
    } catch {
      return -1;
    }
  }
  leave() {
    this.peers.clear();
    return this.room.leave().catch?.(() => {});
  }
}
const AZ = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(5)), (v) => AZ[v % AZ.length]).join('');
export const cleanCode = (s) =>
  String(s)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 5);
