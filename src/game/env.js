// The facts about the map that the rules need, pulled out of the world draft.
import { PLACES, PLOTS } from '../world/layout.js';
export function makeEnv(D, T) {
  const near = (x, z) => {
    let b = 1e9,
      n = 'the crossroads';
    const all = [
      ...Object.values(PLACES).map((p) => [p.short, p.x, p.z]),
      ['Potholm Lane', -520, -400],
      ...D.address.map((a) => [a.n, a.x, a.z]),
    ];
    for (const [t, px, pz] of all) {
      const d = Math.hypot(px - x, pz - z);
      if (d < b) {
        b = d;
        n = t;
      }
    }
    return n;
  };
  const stops = D.stops.map(([x, z]) => ({ x, z, n: near(x, z) }));
  const addr = D.address.map((a) => ({ ...a, y: T.ground(a.x, a.z, {}).y }));
  return {
    chop: D.chop,
    plots: PLOTS,
    bays: D.bays,
    slots: D.slots,
    address: addr,
    stops,
    lawns: D.lawns,
    areas: D.areas,
    dumps: D.dumps,
    height: (x, z) => T.ground(x, z, {}).y,
    stopName: (i) => stops[i].n,
  };
}
