// Only reachable with ?debug in the address. Teleport, money, time, weather, cars, items.
import { h } from './ui.js';
import { CARS } from '../data/cars.js';
import { FURN, ITEMS } from '../data/items.js';
import { LANDMARKS, PLACES, PLOTS } from '../world/layout.js';
export function debugPanel({ game, ses, screen, back, resume }) {
  const b = (t, f) => h('button.btn.blue', { onclick: f }, t),
    d = (a) => () => ses.do('dbg', a);
  const go = (x, z) => () => {
    const y = Math.max(game.T.ground(x, z, {}).y, game.floorAt(x, 60, z)) + 0.3;
    if (game.me.car?.local) game.me.car.teleport({ x, y: y + 0.5, z }, game.me.car.quat.clone());
    else game.me.spawn(x, y, z);
    resume();
  };
  const at = () => {
    const m = game.me;
    return [m.pos.x - Math.sin(m.yaw) * 4.5, m.pos.y + 0.4, m.pos.z - Math.cos(m.yaw) * 4.5];
  };
  const sel = h(
    'select',
    {},
    [...Object.keys(ITEMS).filter((k) => k !== 'box'), ...Object.keys(FURN)].map((k) => h('option', { value: k }, k)),
  );
  screen(
    h(
      'div.sheet.wide',
      {},
      h('h1', {}, 'Debug'),
      h('h2', {}, 'Teleport (takes your car along)'),
      h(
        'div.debugpanel',
        {},
        Object.values(PLACES).map((p) => b(p.short, go(p.x + 13 * Math.sin(p.yaw), p.z + 13 * Math.cos(p.yaw)))),
        LANDMARKS.map((l) => b(l.name, go(l.x + 9, l.z + 9))),
        PLOTS.map((p) => b(`House ${p.i + 1}`, go(p.porch.x, p.porch.z))),
      ),
      h('h2', {}, 'Money'),
      h(
        'div.debugpanel',
        {},
        [100, 1000, 10000].map((m) => b(`+${m} mk`, d({ money: m }))),
      ),
      h('h2', {}, 'Time and weather'),
      h(
        'div.debugpanel',
        {},
        [6, 9, 12, 18, 20, 23].map((t) => b(`${t}:00`, d({ time: t }))),
        b('Dry', d({ rain: 0 })),
        b('Rain', d({ rain: 1 })),
      ),
      h('h2', {}, 'Spawn car'),
      h(
        'div.debugpanel',
        {},
        Object.keys(CARS).map((k) => b(CARS[k].name, () => ses.do('dbg', { car: k, p: at(), yaw: game.me.yaw }))),
      ),
      h('h2', {}, 'Spawn item, wear'),
      h(
        'div.debugpanel',
        {},
        sel,
        b('Give', () => ses.do('dbg', { item: sel.value, p: at() })),
        b('Wear out current car', d({ wear: 0.05 })),
        b('Renew current car', d({ wear: 1 })),
      ),
      h('div.row.end', {}, h('button.btn', { onclick: back }, 'Back')),
    ),
    'dim',
  );
}
