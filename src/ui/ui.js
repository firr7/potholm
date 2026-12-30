// Everything on screen that is not 3D: prompts, slips, receipts, shop catalogues, the map.
import { CARS, PARTS } from '../data/cars.js';
import {
  DELIVERY_FEE,
  DELIVERY_MIN,
  FURN,
  ITEMS,
  SERVICE,
  SHOPS,
  boxSize,
  furnKg,
  itemName,
  priceOf,
  stockOf,
} from '../data/items.js';
import { keyName } from '../core/input.js';
import { COLORS } from '../view/people.js';
import { HALF, LANDMARKS, PLACES, PLOTS, WATER_Y } from '../world/layout.js';
import { bits } from '../game/jobs.js';
import { settings } from '../core/store.js';
import { clamp, round } from '../core/math.js';

export const $ = (s) => document.querySelector(s);
/** h('div.cls', {props}, children...) */
export function h(tag, props = {}, ...kids) {
  const [t, ...cls] = tag.split('.');
  const e = document.createElement(t || 'div');
  if (cls.length) e.className = cls.join(' ');
  for (const k in props) {
    const v = props[k];
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'style') e.style.cssText = v;
    else if (k in e && k !== 'list') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false));
  return e;
}
const mk = (v) => `${round(v, 1)} mk`;
const clock = (m) =>
  `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(Math.floor(m % 60)).padStart(2, '0')}`;

export class UI {
  constructor() {
    this.tags = $('#tags');
    this.el = {
      prompt: $('#prompt'),
      dot: $('#dot'),
      purse: $('#purse'),
      pockets: $('#pockets'),
      slips: $('#slips'),
      chat: $('#chatlog'),
      help: $('#help'),
      ten: $('#tension'),
      dbg: $('#debug'),
      screen: $('#screen'),
      hud: $('#hud'),
    };
    this.panel = null;
    this.game = null;
    this.flags = new Map();
    this.slipT = 0;
  }
  get ses() {
    return this.game.ses;
  }
  key(a) {
    return keyName(a);
  }
  // ---- transient
  toast(m, bad) {
    if (!m) return;
    const box = $('#toasts');
    if ([...box.children].some((c) => c.textContent === m)) return;
    const p = h('p' + (bad ? '.bad' : ''), {}, m);
    box.append(p);
    while (box.children.length > 4) box.firstChild.remove();
    setTimeout(() => p.remove(), 2200 + m.length * 45);
    if (bad) this.game?.audio.play('no');
  }
  receipt(lines, total) {
    const e = h(
      'div.receipt',
      {},
      ...lines.map(([a, b]) => h('div', {}, h('span', {}, a), h('span', {}, round(b, 1).toFixed(1)))),
      h('div.sum', {}, h('span', {}, 'TOTAL'), h('span', {}, `${round(total, 1).toFixed(1)} mk`)),
    );
    const box = $('#receipts');
    box.append(e);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => {
      e.classList.add('out');
      setTimeout(() => e.remove(), 500);
    }, 6500);
    this.game.audio.play('paper');
  }
  prompt(t, extra, on) {
    const k = `${t}|${extra}|${on}`;
    if (k === this._p) return;
    this._p = k;
    this.el.prompt.textContent = t ?? '';
    if (extra) this.el.prompt.append(h('em', {}, extra));
    this.el.dot.classList.toggle('on', !!on);
  }
  chat(m) {
    const p = h('p', {}, m.n ? h('b', { style: `color:${COLORS[m.c]}` }, m.n) : null, m.m);
    this.el.chat.append(p);
    while (this.el.chat.children.length > 8) this.el.chat.firstChild.remove();
    setTimeout(() => p.classList.add('old'), 11000);
    setTimeout(() => p.remove(), 12000);
  }
  tension(v, kg) {
    const e = this.el.ten;
    e.hidden = v === null;
    if (v === null) return;
    e.firstElementChild.style.width = `${v * 100}%`;
    e.lastElementChild.textContent = v > 0.8 ? 'Let it run!' : kg > 3 ? 'That is a big one' : '';
  }
  money(p) {
    this.el.purse.firstElementChild.textContent = mk(p.m);
  }
  meta() {
    const m = this.ses.S.meta.m;
    this.el.purse.lastElementChild.textContent = `Day ${m.day}, ${clock(m.t)}${m.rain > 0.1 ? ', rain' : ''}`;
  }
  pocketList() {
    const S = this.ses.S.items,
      pid = this.ses.pid;
    return Object.keys(S)
      .filter((i) => (S[i].l === 'i' || (S[i].l === 'h' && ITEMS[S[i].d].pocket)) && S[i].by === pid)
      .sort((a, b) => a - b);
  }
  pockets() {
    const S = this.ses.S.items;
    this.el.pockets.replaceChildren(
      ...this.pocketList().map((i, n) =>
        h('div.pk' + (S[i].l === 'h' ? '.on' : ''), {}, h('b', {}, String(n + 1)), itemName(S[i])),
      ),
    );
  }
  party() {
    if (this.panel?.id === 'people') this.people();
    if (this.panel?.id === 'map') this.map();
  }
  jobs() {
    this.slips();
    if (this.panel?.id === 'board') this.board();
  }
  carHelp(c) {
    const n = (this.helpN = (this.helpN ?? 0) + 1);
    if (n > 6 || !settings.hints) return;
    const k = (a) => h('kbd', {}, this.key(a)),
      auto = c.spec.gearbox === 'auto',
      row = (t, ...q) => h('div', {}, h('span', {}, t), h('span', {}, ...q));
    this.el.help.replaceChildren(
      h('h3', {}, `${c.spec.name}, ${auto ? 'automatic' : 'manual'}`),
      row('Start: hold', k('ignition')),
      row(auto ? 'P R N D' : 'Gear up / down', k('up'), ' ', k('down')),
      row('Go / brake', k('fwd'), ' ', k('back')),
      row('Handbrake', k('jump')),
      row('Lights / horn', k('lights'), ' ', k('horn')),
      row('Flip or recover', k('recover')),
      row('Get out', k('enter')),
    );
    this.el.help.hidden = false;
    clearTimeout(this.helpT);
    this.helpT = setTimeout(() => (this.el.help.hidden = true), 16000);
  }
  // ---- job slips and flags in the world
  addr(i) {
    const E = this.game.env;
    return i < 100
      ? E.address[i]
      : { n: E.plots[i - 100].name, x: E.plots[i - 100].porch.x, z: E.plots[i - 100].porch.z };
  }
  mine() {
    const J = this.ses.S.jobs;
    return Object.entries(J).filter(([, j]) => (j.st === 'on' || j.st === 'ride') && j.who[this.ses.pid] !== undefined);
  }
  slips() {
    if (!this.game.playing) return;
    const S = this.ses.S,
      out = [],
      flags = [];
    for (const [id, j] of this.mine()) {
      if (j.t === 'parcel') {
        const left = j.to.map((t, k) => [this.addr(t), k]).filter(([, k]) => j.left[k]);
        out.push(
          h(
            'div.slip',
            {},
            h('b', {}, h('span', {}, mk(j.pay.reduce((a, b) => a + b, 0) + j.bonus)), 'Parcels'),
            ...left.map(([a]) => h('div', {}, a.n, ' ', h('i', { 'data-x': a.x, 'data-z': a.z }))),
          ),
        );
        left.forEach(([a]) => flags.push({ k: id + a.n, t: a.n, x: a.x, z: a.z }));
      } else if (j.t === 'mow') {
        const l = this.game.env.lawns.find((q) => q.id === j.lawn);
        out.push(
          h(
            'div.slip',
            {},
            h('b', {}, h('span', {}, mk(j.pay)), `Mow ${j.n}`),
            h('i', {}, `${Math.min(100, Math.round((bits.count(j.cut) / j.tot / 0.965) * 100))}% done `),
            h('i', { 'data-x': l.x, 'data-z': l.z }),
          ),
        );
        flags.push({ k: id, t: j.n, x: l.x, z: l.z });
      } else if (j.t === 'wood') {
        const a = this.addr(j.to);
        out.push(
          h(
            'div.slip',
            {},
            h('b', {}, h('span', {}, mk(j.each * j.n + j.bonus)), `Firewood to ${a.n}`),
            h('i', {}, `${j.got} of ${j.n} delivered `),
            h('i', { 'data-x': a.x, 'data-z': a.z }),
          ),
        );
        flags.push({ k: id, t: `Woodshed, ${a.n}`, x: a.x, z: a.z });
      } else if (j.t === 'taxi') {
        const s = this.game.env.stops[j.to];
        out.push(
          h(
            'div.slip',
            {},
            h('b', {}, h('span', {}, mk(j.pay)), `${j.from} to ${s.n}`),
            h('i', { 'data-mood': 1 }),
            ' ',
            h('i', { 'data-x': s.x, 'data-z': s.z }),
          ),
        );
        flags.push({ k: id, t: s.n, x: s.x, z: s.z });
      }
    }
    const me = this.ses.self,
      c = me.car && S.cars[me.car];
    if (c?.test) out.push(h('div.slip', {}, h('b', {}, 'Test drive'), h('i', { 'data-until': c.test.until })));
    this.el.slips.replaceChildren(...out);
    const keep = new Set(flags.map((f) => f.k));
    for (const [k, f] of this.flags)
      if (!keep.has(k)) {
        f.e.remove();
        this.flags.delete(k);
      }
    for (const f of flags)
      if (!this.flags.has(f.k)) {
        f.e = h('div.flag', {}, f.t);
        this.tags.append(f.e);
        this.flags.set(f.k, f);
      }
  }
  tick(dt) {
    const g = this.game,
      me = g.me,
      S = this.ses.S;
    this.slipT -= dt;
    if (this.slipT < 0) {
      this.slipT = 0.4;
      const c = me.car?.o;
      if (!!c?.test !== !!this._t) {
        this._t = !!c?.test;
        this.slips();
      }
      for (const e of this.el.slips.querySelectorAll('i')) {
        const d = e.dataset;
        if (d.x) e.textContent = `${round(Math.hypot(d.x - me.pos.x, d.z - me.pos.z) / 1000, 2)} km`;
        else if (d.until)
          e.textContent = `${Math.max(0, Math.round(d.until - S.meta.m.now))} s left. Leave the car near the lot to end it.`;
        else if (d.mood)
          e.textContent = ['Clutching the seat.', 'Not amused.', 'Holding on.', 'Comfortable.', 'Humming.'][
            Math.min(4, Math.floor((g.mood ?? 1) * 4.99))
          ];
      }
      if (this.panel?.id === 'map') this.drawMap();
      this.debug();
    }
    const v = g._v;
    for (const f of this.flags.values()) {
      const d = Math.hypot(f.x - me.pos.x, f.z - me.pos.z);
      f.y ??= g.T.ground(f.x, f.z, {}).y;
      v.set(f.x, f.y + 2.6, f.z).project(g.cam);
      const on = v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05 && d > 5;
      f.e.style.display = on ? '' : 'none';
      if (on)
        f.e.style.transform = `translate(-50%,-100%) translate(${((v.x * 0.5 + 0.5) * innerWidth).toFixed(0)}px,${((-v.y * 0.5 + 0.5) * innerHeight).toFixed(0)}px)`;
    }
  }
  debug() {
    const e = this.el.dbg;
    if (e.hidden) return;
    const g = this.game,
      s = g.stats,
      n = this.ses,
      p = g.me.pos,
      pings = Object.entries(n.pings)
        .map(([k, v]) => `${k.slice(0, 4)} ${v}ms`)
        .join(', ');
    const t = g.time - (this._dt ?? 0);
    let net = '';
    if (n.net) {
      net = `${round((n.net.stats.up - (this._u ?? 0)) / 1024 / t, 1)} up, ${round((n.net.stats.down - (this._d ?? 0)) / 1024 / t, 1)} down KB/s`;
      this._u = n.net.stats.up;
      this._d = n.net.stats.down;
    }
    this._dt = g.time;
    const c = g.me.car;
    e.textContent = `${Math.round(s.fps)} fps   ${round(s.ms, 1)} ms cpu\n${s.calls} draw calls  ${(s.tris / 1000).toFixed(0)}k tris\n${g.r.domElement.width}x${g.r.domElement.height}  ${settings.quality}\n${n.isHost ? 'host' : 'guest'}  peers ${n.net?.peers.size ?? 0}  ${pings}\n${net}\n${round(p.x, 1)} ${round(p.y, 1)} ${round(p.z, 1)}${
      c
        ? `\n${Math.round(c.speed * 3.6)} km/h ${Math.round(c.rpm)} rpm gear ${c.v.gearLabel} slip ${round(c.slip, 2)}\nfuel ${round(c.v.fuel, 1)} temp ${Math.round(c.v.temp)} ${Object.values(
            c.o.w,
          )
            .map((w) => Math.round(w * 100))
            .join('/')}`
        : ''
    }`;
  }

  // ---- panels
  open(id, el, cls = '') {
    this.panel = { id };
    this.el.screen.className = 'show dim';
    const s = h(
      'div.sheet' + cls,
      { role: 'dialog' },
      el,
      h('button.close', { 'aria-label': 'Close', onclick: () => this.close() }, '×'),
    );
    this.el.screen.replaceChildren(s);
    this.onPanel?.(true);
    return s;
  }
  swap(id, el, cls) {
    const y = this.el.screen.firstChild?.scrollTop ?? 0;
    this.open(id, el, cls).scrollTop = y;
  }
  close() {
    if (!this.panel) return;
    this.panel = null;
    this.el.screen.className = '';
    this.el.screen.replaceChildren();
    this.onPanel?.(false);
  }
  frag(...k) {
    const f = document.createDocumentFragment();
    f.append(...k.flat().filter(Boolean));
    return f;
  }
  specs(k) {
    const F = FURN[k],
      I = ITEMS[k];
    if (F) {
      const s = boxSize(k);
      return `Boxed: ${s.map((v) => Math.round(v * 100)).join(' x ')} cm, ${furnKg(k)} kg`;
    }
    return `${I.d ?? ''} ${I.kg} kg.`;
  }
  buyRow(k, shop, after) {
    const pr = priceOf(k),
      fee = Math.max(DELIVERY_MIN, Math.round(pr * DELIVERY_FEE)),
      m = this.ses.self.m;
    const go = (del) => () => this.ses.do('buy', { k, shop, del }).then((r) => r.ok && after?.());
    return h(
      'div.row',
      {},
      h('button.btn', { disabled: m < pr, onclick: go(false) }, 'Buy, take it with me'),
      h(
        'button.btn.blue',
        { disabled: m < pr + fee || this.ses.self.h < 0, onclick: go(true) },
        `Deliver, ${pr + fee} mk`,
      ),
    );
  }
  tag(k, shop) {
    const D = ITEMS[k] ?? FURN[k];
    this.open(
      'tag',
      this.frag(
        h('h1', {}, D.n),
        h('p', {}, this.specs(k)),
        h('p', { style: 'font-size:32px;font-weight:700;color:var(--red);margin-bottom:12px' }, mk(D.price)),
        this.buyRow(k, shop, () => this.close()),
        h('p', { style: 'margin:12px 0 0' }, `You have ${mk(this.ses.self.m)}.`),
      ),
      '.small',
    );
  }
  shop(shop) {
    const s = SHOPS[shop];
    this.swap(
      'shop',
      this.frag(
        h('h1', {}, s.name),
        h('p', {}, `“${s.hi}” Bought goods wait in the yellow box outside, or we deliver.`),
        h(
          'div.goods',
          {},
          stockOf(shop).map((k) => {
            const D = ITEMS[k] ?? FURN[k];
            return h(
              'div.good',
              {},
              h('b', {}, D.n),
              h('p', {}, this.specs(k)),
              h('span.price', {}, mk(D.price)),
              this.buyRow(k, shop, () => this.shop(shop)),
            );
          }),
        ),
      ),
      '.wide',
    );
  }
  board() {
    const J = this.ses.S.jobs,
      me = this.ses.pid,
      note = (id, j) => {
        const on = j.st === 'on',
          mine = on && j.who[me] !== undefined,
          who = Object.keys(j.who)
            .map((p) => this.ses.S.players[p]?.n)
            .filter(Boolean)
            .join(', ');
        let t, d, p;
        if (j.t === 'parcel') {
          t = j.to.length > 1 ? `${j.to.length} parcels` : 'One parcel';
          d = `${j.to.map((i) => this.addr(i).n).join(', ')}. About ${j.km} km. No tools needed.`;
          p = j.pay.reduce((a, b) => a + b, 0) + j.bonus;
        } else if (j.t === 'mow') {
          t = `Mow ${j.n}`;
          d = 'Bring a mower. Pay is shared by how much each of you cut.';
          p = j.pay;
        } else {
          t = `${j.n} pieces of firewood`;
          d = `To ${this.addr(j.to).n}. Fell birches marked red at the Timber Yard, cut and split them. Needs an axe.`;
          p = j.each * j.n + j.bonus;
        }
        return h(
          'div.note',
          {},
          h('b', {}, t),
          h('p', {}, d),
          h('p', { style: 'flex:0' }, on ? `Taken by ${who}` : `Asked for by ${j.from}`),
          h('span.price', {}, mk(p)),
          mine
            ? h(
                'button.btn.quiet',
                { onclick: () => this.ses.do('jobquit', { j: +id }).then(() => this.board()) },
                'Hand it back',
              )
            : h(
                'button.btn',
                { onclick: () => this.ses.do('jobtake', { j: +id }).then(() => this.panel && this.board()) },
                on ? 'Join and split the pay' : 'Take it',
              ),
        );
      };
    const L = Object.entries(J).filter(([, j]) => ['parcel', 'mow', 'wood'].includes(j.t) && j.st !== 'done');
    const fares = Object.values(J).filter((j) => j.t === 'taxi' && j.st === 'wait').length;
    this.swap(
      'board',
      this.frag(
        h('h1', {}, 'Job board'),
        h('p', {}, 'Take as many as four. Friends can join yours, and the pay is split.'),
        h(
          'div.notes',
          {},
          L.map(([id, j]) => note(id, j)),
        ),
        h('h2', {}, 'No paper needed'),
        h(
          'div.list',
          {},
          h(
            'div.li',
            {},
            h('b', {}, 'Scrap'),
            h(
              'span.grow',
              {},
              `Junk lies around by the roads. Put it on the scale at the scrapyard and pull the lever. Bring something with a boot.`,
            ),
          ),
          h(
            'div.li',
            {},
            h('b', {}, 'Fishing'),
            h('span.grow', {}, 'Any water will do, the pier is best. The fuel station buys fish by the kilo.'),
          ),
          h(
            'div.li',
            {},
            h('b', {}, 'Taxi'),
            h(
              'span.grow',
              {},
              `A roof sign costs ${ITEMS.taxisign.price} mk and wants a four-door car. ${fares} people are waiting right now, see the map.`,
            ),
          ),
        ),
      ),
      '.wide',
    );
  }
  // ---- cars
  stats(M) {
    const top = { sputta: 125, bergman: 159, harrow: 149, dobbin: 124, merle: 209, aurelin: 192 },
      id = Object.keys(CARS).find((k) => CARS[k] === M);
    const bar = (n, v, t) =>
      h(
        'div.stat',
        {},
        h('span', {}, n),
        h('div.bar', {}, h('i', { style: `width:${clamp(v, 0.04, 1) * 100}%` })),
        h('span', {}, t),
      );
    const hp = Math.round(Math.max(...M.torque.map(([r, t]) => (r * t) / 9549)) * 1.36);
    return h(
      'div',
      {},
      bar('Power', hp / 200, `${hp} hp`),
      bar('Top speed', top[id] / 220, `${top[id]}`),
      bar('Grip', (M.grip - 0.7) / 0.5, ''),
      bar('Load space', { sputta: 0.24, bergman: 0.5, harrow: 0.78, dobbin: 1, merle: 0.14, aurelin: 0.36 }[id], ''),
      h(
        'p',
        { style: 'margin-top:6px' },
        `${M.gearbox === 'auto' ? 'Automatic gearbox (P R N D)' : `Manual gearbox, ${M.gears.length} gears`}. ${{ f: 'Front', r: 'Rear', a: 'Four' }[M.drive]}-wheel drive. ${M.seats} seats, ${M.doors} doors. ${M.tank} l tank.`,
      ),
    );
  }
  wearList(o) {
    return h(
      'div',
      {},
      Object.keys(PARTS).map((k) =>
        h(
          'div.stat',
          {},
          h('span', {}, PARTS[k].name),
          h(
            'div.bar',
            {},
            h('i', { style: `width:${Math.max(0, o.w[k]) * 100}%;${o.w[k] < 0.3 ? 'background:var(--red)' : ''}` }),
          ),
          h('span', {}, o.w[k] < 0 ? 'gone' : `${Math.round(o.w[k] * 100)}%`),
        ),
      ),
      h(
        'div.stat',
        {},
        h('span', {}, 'Bodywork'),
        h('div.bar', {}, h('i', { style: `width:${(1 - o.dmg.reduce((a, b) => a + b, 0) / 4) * 100}%` })),
        h('span', {}, ''),
      ),
    );
  }
  carCard(u, color) {
    const o = u.o,
      M = u.spec,
      s = o.sale;
    if (!s) return;
    const isNew = s.lot === 'new';
    color ??= o.c;
    const test = o.test?.pid === this.ses.pid;
    this.swap(
      'car',
      this.frag(
        h('h1', {}, M.name),
        h('p', {}, `${M.kind}. ${M.blurb}`),
        h(
          'div.cols',
          {},
          this.stats(M),
          isNew
            ? h(
                'div',
                {},
                h('h2', { style: 'margin-top:0' }, 'Colour'),
                h(
                  'div.sw',
                  {},
                  M.colors.map((c) =>
                    h('button' + (c === color ? '.on' : ''), {
                      style: `--c:${c}`,
                      'aria-label': `Colour ${c}`,
                      onclick: () => this.carCard(u, c),
                    }),
                  ),
                ),
              )
            : h(
                'div',
                {},
                h('h2', { style: 'margin-top:0' }, `${Math.round(o.odo).toLocaleString('en')} km on the clock`),
                this.wearList(o),
              ),
        ),
        h(
          'div.row.end',
          {},
          h('span.grow', { style: 'font-size:30px;font-weight:700;color:var(--red)' }, mk(s.price)),
          h(
            'button.btn.blue',
            {
              disabled: !!o.test,
              onclick: () => this.ses.do('testdrive', { c: u.id }).then((r) => r.ok && this.close()),
            },
            test ? 'You are test driving it' : 'Test drive, 3 minutes',
          ),
          h(
            'button.btn.red',
            {
              disabled: this.ses.self.m < s.price,
              onclick: () => this.ses.do('buycar', { c: u.id, color }).then((r) => r.ok && this.close()),
            },
            this.ses.self.m < s.price ? `You have ${mk(this.ses.self.m)}` : 'Buy it',
          ),
        ),
      ),
    );
  }
  dealer(lot) {
    const g = this.game,
      C = [...g.cars.values()].filter((c) => c.o.sale?.lot === lot).sort((a, b) => a.o.sale.price - b.o.sale.price),
      mineC =
        lot === 'used'
          ? [...g.cars.values()].filter(
              (c) => c.o.o === this.ses.pid && Math.hypot(c.pos.x - PLACES.used.x, c.pos.z - PLACES.used.z) < 45,
            )
          : [];
    const val = (o) => {
      const w = Object.values(o.w).reduce((a, b) => a + Math.max(0, b), 0) / 5,
        d = o.dmg.reduce((a, b) => a + b, 0) / 4;
      return Math.round((CARS[o.m].price * (0.22 + 0.24 * w) * (1 - 0.45 * d)) / 5) * 5;
    };
    this.swap(
      'dealer',
      this.frag(
        h('h1', {}, lot === 'new' ? 'Prospect Motors' : 'Lucky Len’s Used Cars'),
        h(
          'p',
          {},
          lot === 'new'
            ? '“Walk around them, sit in them, take one out. The keys are in.”'
            : '“Every one of these drove here by itself. Mostly.” New stock every morning.',
        ),
        h(
          'div.goods',
          {},
          C.map((c) =>
            h(
              'div.good',
              {},
              h('b', {}, c.spec.name),
              h('p', {}, `${c.spec.kind}, ${c.spec.gearbox === 'auto' ? 'automatic' : 'manual'}. ${c.spec.blurb}`),
              h('span.price', {}, mk(c.o.sale.price)),
              h('div.row', {}, h('button.btn', { onclick: () => this.carCard(c) }, 'Look at it')),
            ),
          ),
        ),
        mineC.length ? h('h2', {}, 'Sell Len your car') : null,
        h(
          'div.list',
          {},
          mineC.map((c) =>
            h(
              'div.li',
              {},
              h('span.dot', { style: `--c:${c.o.c}` }),
              h('span.grow', {}, c.spec.name),
              h(
                'button.btn.red',
                { onclick: () => this.ses.do('sellcar', { c: c.id }).then(() => this.dealer(lot)) },
                `Sell for ${val(c.o)} mk`,
              ),
            ),
          ),
        ),
      ),
      '.wide',
    );
  }
  garage(u) {
    const o = u.o,
      w = Object.values(o.w).reduce((a, b) => a + 1 - Math.max(0, b), 0) / 5,
      d = o.dmg.reduce((a, b) => a + b, 0) / 4,
      cost = Math.max(10, Math.round((SERVICE.repair * (0.55 * w + 0.6 * d) * (0.6 + CARS[o.m].price / 7000)) / 5) * 5),
      may = o.o === this.ses.pid || o.lend[this.ses.pid];
    const go = (a) => () => this.ses.do('service', { c: u.id, ...a }).then(() => this.garage(u));
    const PC = [
      '#b3261e',
      '#d9a72c',
      '#3f5d49',
      '#33506a',
      '#7d3b33',
      '#d8d2c0',
      '#3c3f44',
      '#8fa38b',
      '#c96a3a',
      '#6a4a7a',
      '#5b8f9b',
      '#1f2430',
    ];
    this.swap(
      'garage',
      this.frag(
        h('h1', {}, `Osk looks at your ${u.spec.name}`),
        h('p', {}, may ? '“I have seen worse. Not today, but I have.”' : '“That is not your car, is it.”'),
        h(
          'div.cols',
          {},
          this.wearList(o),
          h(
            'div',
            {},
            h('h2', { style: 'margin-top:0' }, 'Respray'),
            h(
              'div.sw',
              {},
              PC.map((c) =>
                h('button' + (c === o.c ? '.on' : ''), {
                  style: `--c:${c}`,
                  'aria-label': `Respray ${c}`,
                  disabled: !may || this.ses.self.m < SERVICE.paint,
                  onclick: go({ w: 'paint', color: c }),
                }),
              ),
            ),
            h('p', { style: 'font-size:13px;margin-top:6px' }, `${SERVICE.paint} mk, rust included.`),
          ),
        ),
        h(
          'div.row.end',
          {},
          h('button.btn.blue', { disabled: !may, onclick: go({ w: 'wash' }) }, `Wash, ${SERVICE.wash} mk`),
          h('button.btn', { disabled: !may, onclick: go({ w: 'repair' }) }, `Fix everything, ${cost} mk`),
        ),
      ),
    );
  }
  // ---- friends, money, keys
  people(pid) {
    const S = this.ses.S,
      me = this.ses.self,
      H = S.houses[me.h],
      L = Object.entries(S.players).filter(([p]) => p !== this.ses.pid),
      cars = Object.entries(S.cars).filter(([, c]) => c.o === this.ses.pid);
    const row = ([p, q]) => {
      const amt = h('input.txt', { type: 'number', min: 1, value: 20, style: 'width:80px', 'aria-label': 'Amount' });
      return h(
        'div.li' + (p === pid ? '.sel' : ''),
        { style: 'flex-wrap:wrap' },
        h('span.dot', { style: `--c:${COLORS[q.c]}` }),
        h('b.grow', {}, `${q.n}${q.on ? '' : ' (away)'}`),
        q.on
          ? h(
              'span.row',
              {},
              amt,
              h(
                'button.btn',
                { onclick: () => this.ses.do('give', { to: p, amt: +amt.value }).then(() => this.people(pid)) },
                'Give money',
              ),
            )
          : null,
        me.h >= 0
          ? h(
              'button.btn' + (H.perm[p] ? '.red' : '.blue'),
              {
                onclick: () =>
                  this.ses
                    .do('perm', { to: p, on: H.perm[p] ? 0 : 1 })
                    .then(() => setTimeout(() => this.people(pid), 160)),
              },
              H.perm[p] ? 'Take back house key' : 'May decorate my house',
            )
          : null,
        h(
          'div',
          { style: 'flex-basis:100%;display:flex;gap:6px;flex-wrap:wrap' },
          cars.map(([c, o]) =>
            h(
              'span.row',
              {},
              h(
                'button.btn.quiet',
                {
                  onclick: () =>
                    this.ses
                      .do('lend', { c: +c, to: p, on: o.lend[p] ? 0 : 1 })
                      .then(() => setTimeout(() => this.people(pid), 160)),
                },
                o.lend[p] ? `Ask for the ${CARS[o.m].name} back` : `Lend the ${CARS[o.m].name}`,
              ),
              o.sale
                ? null
                : h(
                    'button.btn.quiet',
                    {
                      onclick: (e) => {
                        const b = e.currentTarget;
                        if (!b.dataset.sure) {
                          b.dataset.sure = 1;
                          b.textContent = `Really give it away? It becomes ${q.n}'s.`;
                          return;
                        }
                        this.ses.do('handcar', { c: +c, to: p }).then(() => setTimeout(() => this.people(pid), 160));
                      },
                    },
                    'Give it away for good',
                  ),
            ),
          ),
        ),
      );
    };
    this.swap(
      'people',
      this.frag(
        h('h1', {}, 'Party'),
        this.ses.code
          ? h(
              'div.row',
              { style: 'margin:8px 0 14px' },
              h('span.code', {}, this.ses.code),
              h('button.btn', { onclick: (e) => this.copy(this.invite(), e.target) }, 'Copy invite link'),
            )
          : h('p', {}, 'You are playing alone. Start a party from the menu and this same world opens for friends.'),
        h('div.list', {}, L.length ? L.map(row) : h('p', {}, 'Nobody else has moved in yet.')),
      ),
    );
  }
  invite() {
    const u = new URL(location.href);
    const r = u.searchParams.getAll('relay');
    u.search = '';
    u.hash = '';
    u.searchParams.set('party', this.code);
    r.forEach((q) => u.searchParams.append('relay', q));
    return u.href;
  }
  copy(t, btn) {
    const done = () => {
      if (btn) {
        const o = btn.textContent;
        btn.textContent = 'Copied';
        setTimeout(() => (btn.textContent = o), 1400);
      }
    };
    navigator.clipboard
      ?.writeText(t)
      .then(done)
      .catch(() => prompt('Copy this link:', t));
  }

  // ---- the paper map
  base() {
    if (this._base) return this._base;
    const N = 640,
      c = document.createElement('canvas');
    c.width = c.height = N;
    const x = c.getContext('2d'),
      T = this.game.T,
      D = this.game.D,
      im = x.createImageData(N, N),
      d = im.data,
      s = 2048 / N;
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const wx = i * s - HALF,
          wz = j * s - HALF,
          y = T.height(wx, wz),
          n =
            (T.height(wx + 6, wz) - T.height(wx - 6, wz)) * 0.055 +
            (T.height(wx, wz + 6) - T.height(wx, wz - 6)) * 0.04,
          k = (j * N + i) * 4;
        let r = 232,
          g = 222,
          b = 190;
        if (y < WATER_Y) [r, g, b] = [150, 178, 184];
        else {
          if (D.forest(wx, wz) > 0.14) [r, g, b] = [196, 206, 158];
          const line = Math.abs((y / 10) % 1) < 0.045 ? 22 : 0;
          r -= line;
          g -= line;
          b -= line * 0.8;
          const q = clamp(-n * 60, -34, 22);
          r += q;
          g += q;
          b += q;
        }
        d[k] = r;
        d[k + 1] = g;
        d[k + 2] = b;
        d[k + 3] = 255;
      }
    x.putImageData(im, 0, 0);
    x.lineJoin = 'round';
    const P = (v) => (v + HALF) / s;
    for (const pass of [0, 1])
      for (const r of [...T.roads].reverse()) {
        x.beginPath();
        for (let i = 0; i < r.n; i += 2) x.lineTo(P(r.x[i]), P(r.z[i]));
        const w = r.surf === 0 ? (r.ri ? 2.6 : 4) : 2;
        x.lineWidth = pass ? w : w + 2;
        x.setLineDash(r.surf === 2 && pass ? [5, 4] : []);
        x.strokeStyle = pass ? ['#fff8e6', '#e8c98a', '#9a6a3c'][r.surf] : r.surf === 2 ? '#0000' : '#7a6248';
        x.stroke();
      }
    x.setLineDash([]);
    return (this._base = c);
  }
  map() {
    const cv = (this.mc = h('canvas', { width: 640, height: 640 })),
      S = this.ses.S,
      mine = [...this.game.cars.values()].filter((c) => c.o.o === this.ses.pid);
    this.swap(
      'map',
      h(
        'div.mapwrap',
        {},
        h('div.map', {}, cv),
        h(
          'div.mapside',
          {},
          h('h2', {}, 'Jobs on the go'),
          this.mine().length
            ? h(
                'div.list',
                {},
                this.mine().map(([id, j]) =>
                  h(
                    'div.li',
                    {},
                    h(
                      'span.grow',
                      {},
                      { parcel: 'Parcels', mow: `Mow ${j.n}`, wood: 'Firewood', taxi: 'Taxi fare' }[j.t],
                    ),
                    j.t !== 'taxi'
                      ? h(
                          'button.btn.quiet',
                          { onclick: () => this.ses.do('jobquit', { j: +id }).then(() => this.map()) },
                          'Drop',
                        )
                      : null,
                  ),
                ),
              )
            : h('p', {}, 'None. The depot in town (D) has a board.'),
          h('h2', {}, 'Your cars'),
          h(
            'div.list',
            {},
            mine.map((c) =>
              h(
                'div.li',
                { style: 'flex-wrap:wrap' },
                h('span.dot', { style: `--c:${c.o.c}` }),
                h('span.grow', {}, c.spec.name),
                h(
                  'button.btn.quiet',
                  {
                    disabled: S.players[this.ses.pid].m < SERVICE.towHome || !!c.driver,
                    onclick: () => this.ses.do('recover', { c: c.id, home: 1 }).then(() => this.map()),
                  },
                  `Tow home, ${SERVICE.towHome} mk`,
                ),
              ),
            ),
          ),
          h('h2', {}, 'Key'),
          h(
            'p',
            {},
            Object.values(PLACES)
              .map((p) => `${p.icon} ${p.short}`)
              .join(', '),
            '. Yellow squares are your deliveries, round heads are people, small T marks are waiting taxi fares.',
          ),
        ),
      ),
      '.wide',
    );
    this.drawMap();
  }
  drawMap() {
    const x = this.mc?.getContext('2d');
    if (!x) return;
    const s = 2048 / 640,
      P = (v) => (v + HALF) / s,
      S = this.ses.S,
      g = this.game;
    x.drawImage(this.base(), 0, 0);
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    const box = (wx, wz, t, bg, fg = '#fff', r = 8) => {
      x.fillStyle = bg;
      x.fillRect(P(wx) - r, P(wz) - r, r * 2, r * 2);
      x.fillStyle = fg;
      x.font = `bold ${r * 1.45}px "Trebuchet MS", sans-serif`;
      x.fillText(t, P(wx), P(wz) + 0.5);
    };
    x.font = 'italic 11px "Trebuchet MS", sans-serif';
    x.fillStyle = '#5a4a38';
    for (const l of LANDMARKS) x.fillText(l.name, clamp(P(l.x), 50, 590), P(l.z) - 9);
    x.font = 'bold 11px "Trebuchet MS", sans-serif';
    x.fillText('County Road 9', P(-60), P(-352));
    x.fillText('Crooked Mile', P(150), P(105));
    PLOTS.forEach((p) => {
      const o = S.houses[p.i].o,
        c = o ? COLORS[S.players[o]?.c ?? 8] : '#c8bc9c';
      box(p.x, p.z, p.i + 1, c, o ? '#fff' : '#6b5d4a', 5.5);
    });
    for (const p of Object.values(PLACES)) box(p.x, p.z, p.icon, '#a5341f');
    for (const id in S.jobs) {
      const j = S.jobs[id];
      if (j.t === 'taxi' && j.st === 'wait') {
        const q = g.env.stops[j.at];
        x.fillStyle = '#26221e';
        x.font = 'bold 12px sans-serif';
        x.fillText('T', P(q.x), P(q.z));
      }
    }
    for (const f of this.flags.values()) {
      x.fillStyle = '#d9a72c';
      x.strokeStyle = '#2e2720';
      x.lineWidth = 2;
      x.fillRect(P(f.x) - 6, P(f.z) - 6, 12, 12);
      x.strokeRect(P(f.x) - 6, P(f.z) - 6, 12, 12);
    }
    for (const c of g.cars.values())
      if (c.o.o === this.ses.pid) {
        x.fillStyle = c.o.c;
        x.strokeStyle = '#2e2720';
        x.lineWidth = 1.5;
        x.fillRect(P(c.pos.x) - 4, P(c.pos.z) - 3, 8, 6);
        x.strokeRect(P(c.pos.x) - 4, P(c.pos.z) - 3, 8, 6);
      }
    const head = (wx, wz, yaw, c, n) => {
      x.save();
      x.translate(P(wx), P(wz));
      x.rotate(-yaw);
      x.fillStyle = c;
      x.strokeStyle = '#fff';
      x.lineWidth = 2;
      x.beginPath();
      x.moveTo(0, -11);
      x.lineTo(6, -3);
      x.arc(0, 1, 6.5, -0.6, Math.PI + 0.6);
      x.closePath();
      x.fill();
      x.stroke();
      x.restore();
      x.fillStyle = '#2e2720';
      x.font = 'bold 12px "Trebuchet MS", sans-serif';
      x.fillText(n, P(wx), P(wz) + 17);
    };
    for (const [pid, r] of g.people) {
      const p = S.players[pid];
      if (p) head(r.pos.x, r.pos.z, r.yaw, COLORS[p.c], p.n);
    }
    const me = this.ses.self,
      y = g.me.car
        ? Math.atan2(
            2 * (g.me.car.quat.w * g.me.car.quat.y + g.me.car.quat.x * g.me.car.quat.z),
            1 - 2 * (g.me.car.quat.y ** 2 + g.me.car.quat.x ** 2),
          )
        : g.me.yaw;
    head(g.me.pos.x, g.me.pos.z, y, COLORS[me.c], me.n);
  }
  reset() {
    this.close();
    this.flags.forEach((f) => f.e.remove());
    this.flags.clear();
    this.el.slips.replaceChildren();
    this.el.chat.replaceChildren();
    this.el.pockets.replaceChildren();
    this.el.help.hidden = true;
    this.tension(null);
    this.prompt(null);
  }
}
export { clock };
