// Models for items and furniture. Origin: bottom centre, front towards +z.
import { EMIT, Geo } from './geo.js';
import { L, LF, TM } from './textures.js';
import { FURN, ITEMS, boxSize } from '../data/items.js';

const legs = (g, w, d, h, t = 0.05) => {
  for (const x of [-1, 1]) for (const z of [-1, 1]) g.box((x * (w - t)) / 2, 0, (z * (d - t)) / 2, t, h, t);
};
const WOOD = '#a5713f',
  PINE = '#d0a468',
  DARK = '#5e3d26',
  WHITE = '#e6dfcc',
  IRON = '#3b3836';
const M = {
  // ---- tools and goods
  hatchet: (g) => {
    g.tex('wood', '#a87f4e');
    g.rod([0, 0.03, 0.2], [0, 0.035, -0.18], 0.013, 5);
    g.tex('rust');
    g.box(0, 0.005, -0.15, 0.1, 0.018 + 0.04, 0.06);
  },
  axe: (g) => {
    g.tex('wood', '#c08e50');
    g.rod([0, 0.04, 0.4], [0, 0.045, -0.34], 0.017, 6);
    g.tex('metal', '#9b2f22');
    g.box(-0.01, 0.015, -0.31, 0.08, 0.055, 0.075);
    g.tex('metal', '#d8d8d4', { gloss: 0.4 });
    g.box(0.07, 0.022, -0.31, 0.08, 0.042, 0.1);
  },
  chainsaw: (g) => {
    g.tex('plastic', '#c4552a', { gloss: 0.15 });
    g.box(0, 0.02, 0.18, 0.18, 0.2, 0.3);
    g.tex('plastic', '#2a2826');
    g.box(0, 0.2, 0.16, 0.05, 0.035, 0.26);
    g.box(0, 0.1, 0.36, 0.05, 0.12, 0.08);
    g.rod([-0.12, 0.05, 0.06], [-0.12, 0.26, 0.04], 0.014, 5);
    g.rod([-0.12, 0.26, 0.04], [0.12, 0.26, 0.04], 0.014, 5);
    g.tex('metal', '#c8c6bf', { gloss: 0.4 });
    g.box(0, 0.08, -0.2, 0.014, 0.085, 0.44);
    g.tex('rubber');
    g.box(0, 0.072, -0.2, 0.022, 0.012, 0.46);
    g.box(0, 0.16, -0.2, 0.022, 0.012, 0.46);
  },
  mower1: (g) => {
    g.tex('metal', '#3f6a48');
    for (const x of [-1, 1]) {
      g.push();
      g.move(x * 0.22, 0.13, -0.3);
      g.rot(0, 0, Math.PI / 2);
      g.cyl(0, -0.02, 0, 0.13, 0.13, 0.04, 12, 3);
      g.pop();
    }
    g.tex('metal', '#b9b5a8', { gloss: 0.3 });
    for (let i = 0; i < 5; i++) {
      const a = i * 1.257;
      g.box(0, 0.12 + Math.sin(a) * 0.07, -0.3 + Math.cos(a) * 0.07, 0.4, 0.012, 0.03);
    }
    g.tex('wood', '#9b7446');
    g.rod([-0.1, 0.16, -0.24], [0, 0.95, 0.5], 0.014);
    g.rod([0.1, 0.16, -0.24], [0, 0.95, 0.5], 0.014);
    g.rod([-0.2, 0.96, 0.5], [0.2, 0.96, 0.5], 0.016);
  },
  mower2: (g) => {
    g.tex('metal', '#b23a28', { gloss: 0.2 });
    g.box(0, 0.1, -0.3, 0.56, 0.13, 0.62);
    g.tex('engine');
    g.cyl(0, 0.23, -0.3, 0.15, 0.13, 0.16, 10, 3);
    g.tex('plastic', '#2a2826');
    g.cyl(0, 0.39, -0.3, 0.1, 0.08, 0.05, 10, 1);
    wheels4(g, 0.28, -0.52, -0.06, 0.09);
    g.tex('metal', '#a8a49a');
    for (const x of [-1, 1]) g.rod([x * 0.2, 0.18, 0], [x * 0.2, 0.98, 0.6], 0.013);
    g.tex('rubber');
    g.rod([-0.21, 0.98, 0.6], [0.21, 0.98, 0.6], 0.018);
  },
  mower3: (g) => {
    g.tex('metal', '#d09a2c', { gloss: 0.25 });
    g.box(0, 0.12, -0.35, 0.94, 0.14, 0.72);
    g.tex('plastic', '#2f2c29');
    g.box(0, 0.26, -0.3, 0.42, 0.2, 0.44);
    g.tex('metal', '#d09a2c', { gloss: 0.25 });
    g.box(0, 0.46, -0.3, 0.44, 0.05, 0.46);
    g.tex('hazard');
    g.box(0, 0.15, -0.72, 0.94, 0.07, 0.02);
    wheels4(g, 0.42, -0.62, 0.02, 0.14);
    g.tex('metal', '#8a867c');
    for (const x of [-1, 1]) g.rod([x * 0.28, 0.24, 0], [x * 0.28, 1.0, 0.68], 0.018);
    g.tex('rubber');
    g.rod([-0.3, 1.0, 0.68], [0.3, 1.0, 0.68], 0.022);
  },
  rod1: (g) => {
    g.tex('wood', '#c9b06a');
    g.rod([0, 0.03, 0.8], [0, 0.03, -0.85], 0.014, 5, 0.005);
  },
  rod2: (g) => {
    g.tex('plastic', '#2d4c66', { gloss: 0.3 });
    g.rod([0, 0.04, 0.4], [0, 0.04, -0.75], 0.011, 5, 0.004);
    g.tex('wood', '#b48a58');
    g.rod([0, 0.04, 0.75], [0, 0.04, 0.4], 0.018, 6);
    g.tex('metal', '#c4c0b4', { gloss: 0.4 });
    g.push();
    g.move(0, 0.0, 0.42);
    g.rot(0, 0, Math.PI / 2);
    g.cyl(0, -0.03, 0, 0.032, 0.032, 0.05, 8, 3);
    g.pop();
  },
  rod3: (g) => {
    g.tex('plastic', '#1c1c20', { gloss: 0.6 });
    g.rod([0, 0.04, 0.5], [0, 0.04, -0.9], 0.01, 5, 0.003);
    g.tex('plastic', '#7a2b22');
    g.rod([0, 0.04, 0.9], [0, 0.04, 0.5], 0.018, 6);
    g.tex('chrome');
    g.push();
    g.move(0, 0.0, 0.52);
    g.rot(0, 0, Math.PI / 2);
    g.cyl(0, -0.035, 0, 0.036, 0.03, 0.06, 10, 3);
    g.pop();
  },
  spanner1: (g) => {
    g.tex('fabric', '#6b5a3a');
    g.box(0, 0, 0, 0.3, 0.02, 0.16);
    g.tex('metal', '#c9c5b8', { gloss: 0.4 });
    for (let i = 0; i < 5; i++) {
      g.box(-0.11 + i * 0.055, 0.02, 0, 0.014 + i * 0.002, 0.012, 0.1 + i * 0.01);
      g.cyl(-0.11 + i * 0.055, 0.02, -0.06, 0.017, 0.017, 0.014, 6, 1);
    }
  },
  spanner2: (g) => {
    g.tex('metal', '#a32c20', { gloss: 0.2 });
    g.box(0, 0, 0, 0.36, 0.045, 0.2);
    g.tex('chrome');
    g.rod([-0.12, 0.055, 0.03], [0.1, 0.055, 0.03], 0.011);
    g.cyl(0.11, 0.045, 0.03, 0.024, 0.024, 0.025, 8, 1);
    for (let i = 0; i < 5; i++)
      g.cyl(-0.13 + i * 0.06, 0.045, -0.05, 0.015 + i * 0.002, 0.015 + i * 0.002, 0.022, 7, 1);
  },
  torch: (g) => {
    g.tex('plastic', '#38424a');
    g.rod([0, 0.03, 0.1], [0, 0.03, -0.05], 0.02, 7);
    g.tex('metal', '#c0bcae', { gloss: 0.3 });
    g.rod([0, 0.03, -0.05], [0, 0.03, -0.1], 0.022, 8, 0.032);
  },
  sponge: (g) => {
    g.tex('metal', '#5d7f95', { gloss: 0.1 });
    g.cyl(0, 0, 0, 0.11, 0.15, 0.27, 12, 2);
    g.tex('white', '#8fb4c0', { gloss: 0.5 });
    g.cyl(0, 0.2, 0, 0.13, 0.13, 0.01, 12, 1);
    g.tex('plastic', '#d6b04a');
    g.box(0.03, 0.24, 0.02, 0.17, 0.06, 0.1);
  },
  taxisign: (g) => {
    g.tex('plastic', '#e8c13a', { emit: EMIT.GLOW });
    g.box(0, 0.025, 0, 0.48, 0.13, 0.15);
    g.tex('plastic', '#26221e');
    g.box(0, 0, 0, 0.5, 0.025, 0.18);
    for (let i = 0; i < 4; i++) g.box(-0.15 + i * 0.1, 0.06, 0, 0.05, 0.06, 0.154);
  },
  jerrycan: (g) => {
    g.tex('metal', '#7a2f22', { gloss: 0.1 });
    g.box(0, 0, 0, 0.16, 0.36, 0.3);
    g.tex('metal', '#5e241a');
    g.box(0, 0.08, 0, 0.165, 0.16, 0.2);
    g.tex('metal', '#7a2f22');
    g.rod([0, 0.4, -0.08], [0, 0.4, 0.08], 0.012);
    g.rod([0, 0.36, -0.08], [0, 0.4, -0.08], 0.012);
    g.rod([0, 0.36, 0.08], [0, 0.4, 0.08], 0.012);
    g.cyl(0, 0.36, 0.12, 0.025, 0.025, 0.05, 7, 1);
  },
  battery: (g) => {
    g.tex('plastic', '#2b2a2c');
    g.box(0, 0, 0, 0.17, 0.16, 0.24);
    g.tex('plastic', '#b7492f');
    g.box(0, 0.16, 0, 0.16, 0.012, 0.23);
    g.tex('metal', '#c8c0b0', { gloss: 0.3 });
    for (const z of [-1, 1]) g.cyl(0.03, 0.17, z * 0.08, 0.012, 0.012, 0.02, 6, 1);
  },
  oilcan: (g) => can(g, '#4f5a34', '#e0b13c'),
  coolantcan: (g) => can(g, '#4c7a92', '#e8e2d0'),
  plugs: (g) => {
    g.tex('cardboard', null);
    g.box(0, 0, 0, 0.16, 0.05, 0.1);
    g.tex('plastic', '#e8e4da');
    for (let i = 0; i < 4; i++) g.rod([-0.05 + i * 0.034, 0.058, -0.035], [-0.05 + i * 0.034, 0.058, 0.03], 0.009, 5);
  },
  belt: (g) => {
    g.tex('rubber', '#8a8684');
    const n = 12;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283,
        b = ((i + 1) / n) * 6.283;
      g.rod([Math.cos(a) * 0.13, 0.02, Math.sin(a) * 0.09], [Math.cos(b) * 0.13, 0.02, Math.sin(b) * 0.09], 0.013, 4);
    }
  },
  parcel_s: (g) => cardboard(g, 0.3, 0.2, 0.24),
  parcel_m: (g) => cardboard(g, 0.46, 0.34, 0.36),
  parcel_l: (g) => {
    g.tex('crate');
    g.box(0, 0, 0, 0.7, 0.5, 0.5, { fit: true });
  },
  log: (g) => {
    g.push();
    g.move(0, 0.125, -0.54);
    g.rot(Math.PI / 2, 0, 0);
    g.tex('birch');
    g.cyl(0, 0, 0, 0.125, 0.115, 1.08, 8, 3, { cap: 'endgrain' });
    g.pop();
  },
  firewood: (g) => {
    for (let i = 0; i < 5; i++) {
      g.push();
      g.move(-0.1 + (i % 3) * 0.1 + (i > 2 ? 0.05 : 0), 0.055 + (i > 2 ? 0.09 : 0), -0.2);
      g.rot(Math.PI / 2, i * 1.3, 0);
      g.tex(i % 2 ? 'birch' : 'endgrain');
      g.cyl(0, 0, 0, 0.062, 0.056, 0.4, 4, 3, { cap: 'endgrain' });
      g.pop();
    }
    g.tex('rubber', '#b0a890');
    g.box(0, 0, 0, 0.34, 0.2, 0.012);
  },
  scrap_tyre: (g) => {
    g.tex('rubber');
    g.cyl(0, 0, 0, 0.3, 0.3, 0.19, 14, 0);
    const k = g.count;
    for (const [y, up] of [
      [0.19, 1],
      [0, -1],
    ]) {
      const s = g.count;
      for (let i = 0; i <= 14; i++) {
        const a = (i / 14) * 6.283;
        g.vert(Math.cos(a) * 0.3, y, Math.sin(a) * 0.3, 0, up, 0, i / 2, 0);
        g.vert(Math.cos(a) * 0.17, y, Math.sin(a) * 0.17, 0, up, 0, i / 2, 0.3, 0.7);
      }
      for (let i = 0; i < 14; i++) {
        const q = s + i * 2;
        up > 0 ? g.i.push(q, q + 1, q + 2, q + 1, q + 3, q + 2) : g.i.push(q, q + 2, q + 1, q + 1, q + 2, q + 3);
      }
    }
    void k;
    g.tex('rubber', '#555');
    g.cyl(0, 0.02, 0, 0.18, 0.18, 0.15, 12, 1);
  },
  scrap_pipe: (g) => {
    for (let i = 0; i < 5; i++) {
      g.tex('metal', ['#b5673c', '#8f6b4a', '#4f8a72'][i % 3], { gloss: 0.2 });
      g.rod(
        [-0.05 + i * 0.026, 0.03 + (i % 2) * 0.045, -0.52 + i * 0.03],
        [-0.05 + i * 0.026, 0.03 + (i % 2) * 0.05, 0.5 - i * 0.02],
        0.02,
        6,
      );
    }
  },
  scrap_radiator: (g) => {
    g.tex('metal', '#c9c1a8');
    for (let i = 0; i < 8; i++) g.box(-0.31 + i * 0.088, 0.02, 0, 0.066, 0.46, 0.1);
    g.tex('rust');
    g.rod([-0.35, 0.06, 0], [0.35, 0.06, 0], 0.02);
    g.rod([-0.35, 0.44, 0], [0.35, 0.44, 0], 0.02);
  },
  scrap_washer: (g) => {
    g.tex('corrugated', WHITE);
    g.box(0, 0, 0, 0.58, 0.8, 0.56);
    g.tex('plastic', '#4a5a60', { gloss: 0.3 });
    g.push();
    g.move(0, 0.4, 0.28);
    g.rot(Math.PI / 2, 0, 0);
    g.cyl(0, 0, 0, 0.17, 0.16, 0.03, 12, 1);
    g.pop();
    g.tex('rust');
    g.box(0.1, 0.7, 0.281, 0.3, 0.06, 0.01);
  },
  scrap_engine: (g) => {
    g.tex('engine');
    g.box(0, 0.05, 0, 0.36, 0.3, 0.6);
    g.tex('rust');
    g.box(0, 0.35, 0, 0.2, 0.09, 0.54);
    for (let i = 0; i < 4; i++) g.rod([0.18, 0.25, -0.2 + i * 0.13], [0.26, 0.1, -0.1 + i * 0.06], 0.025);
    g.push();
    g.move(0, 0.2, 0.3);
    g.rot(Math.PI / 2, 0, 0);
    g.cyl(0, 0, 0, 0.1, 0.1, 0.05, 10, 3);
    g.pop();
  },
  scrap_barrel: (g) => {
    g.tex('rust');
    g.cyl(0, 0, 0, 0.27, 0.27, 0.84, 12, 3);
    g.tex('metal', '#3f6a78');
    g.cyl(0, 0.3, 0, 0.277, 0.277, 0.24, 12, 0);
  },
  scrap_bike: (g) => {
    g.tex('rubber');
    for (const z of [-0.5, 0.52]) {
      const n = 12;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.283,
          b = ((i + 1) / n) * 6.283;
        g.rod(
          [0, 0.32 + Math.cos(a) * 0.3, z + Math.sin(a) * 0.3],
          [0, 0.32 + Math.cos(b) * 0.3, z + Math.sin(b) * 0.3],
          0.016,
          4,
        );
      }
    }
    g.tex('rust');
    g.rod([0, 0.32, 0.52], [0, 0.75, 0.2], 0.014);
    g.rod([0, 0.75, 0.2], [0, 0.3, 0.05], 0.014);
    g.rod([0, 0.3, 0.05], [0, 0.78, -0.36], 0.014);
    g.rod([0, 0.75, 0.2], [0, 0.78, -0.36], 0.014);
    g.rod([0, 0.32, -0.5], [0.04, 0.9, -0.34], 0.014);
    g.rod([-0.22, 0.88, -0.3], [0.22, 0.9, -0.34], 0.012);
    g.tex('plastic', '#2b2826');
    g.box(0, 0.8, 0.24, 0.12, 0.05, 0.22);
  },
  fish_perch: (g) => fish(g, 0.3, 0.1, '#8a9450', true),
  fish_roach: (g) => fish(g, 0.26, 0.09, '#a9b0ae'),
  fish_bream: (g) => fish(g, 0.44, 0.19, '#a58f5c'),
  fish_pike: (g) => fish(g, 0.8, 0.13, '#6f7d48', true),
  fish_boot: (g) => {
    g.tex('rubber', '#8a705a');
    g.box(0, 0, 0.0, 0.1, 0.07, 0.28);
    g.cyl(0, 0.06, -0.07, 0.06, 0.055, 0.18, 7, 1);
  },
  box: (g, v) => {
    const [w, h, d] = boxSize(v);
    cardboard(g, w, h, d);
  },

  // ---- furniture
  mattress: (g) => {
    g.tex('fabric', '#b9ad8c');
    g.box(0, 0, 0, 0.92, 0.18, 1.92);
    g.tex('fabric', '#8f7f58');
    g.box(0.1, 0.18, 0.2, 0.36, 0.004, 0.5);
    g.tex('fabric', '#d8d0b8');
    g.box(0, 0.18, -0.74, 0.6, 0.09, 0.34);
  },
  bed: (g) => {
    g.tex('wood', PINE);
    g.box(0, 0, -1.0, 1.5, 0.9, 0.06);
    g.box(0, 0, 1.0, 1.5, 0.5, 0.06);
    g.box(0, 0.2, 0, 1.46, 0.14, 1.96);
    g.tex('fabric', '#e4dcc6');
    g.box(0, 0.34, 0, 1.42, 0.16, 1.92);
    g.tex('tartan', '#6f7f63');
    g.box(0, 0.4, 0.25, 1.48, 0.13, 1.4);
    g.tex('fabric', '#ece6d4');
    for (const x of [-0.36, 0.36]) g.box(x, 0.5, -0.72, 0.6, 0.1, 0.36);
  },
  sofa: (g) => sofa(g, 1.9, '#7c5536'),
  sofa2: (g) => {
    sofa(g, 2.2, '#b98f35', -0.38);
    g.tex('fabric', '#b98f35');
    g.box(-0.72, 0.08, 0.4, 0.76, 0.34, 0.8);
    g.box(-0.72, 0.42, 0.4, 0.7, 0.06, 0.76);
    g.box(-1.02, 0.08, 0.4, 0.16, 0.5, 0.8);
  },
  armchair: (g) => sofa(g, 0.85, '#5f6b4a'),
  coffeetable: (g) => {
    g.tex('wood', WOOD);
    g.box(0, 0.37, 0, 1.1, 0.05, 0.6);
    legs(g, 1.0, 0.5, 0.37);
    g.box(0, 0.14, 0, 0.94, 0.025, 0.44);
  },
  dining: (g) => {
    g.tex('wood', PINE);
    g.box(0, 0.7, 0, 1.5, 0.05, 0.85);
    g.tex('planks', WHITE);
    legs(g, 1.36, 0.7, 0.7, 0.07);
    g.box(0, 0.6, 0, 1.3, 0.1, 0.66);
  },
  chair: (g) => {
    g.tex('planks', '#7d9484');
    g.box(0, 0.43, 0, 0.42, 0.04, 0.42);
    legs(g, 0.4, 0.4, 0.43, 0.04);
    for (const x of [-0.17, 0.17]) g.box(x, 0.47, -0.19, 0.035, 0.43, 0.035);
    g.box(0, 0.76, -0.19, 0.36, 0.1, 0.03);
    g.box(0, 0.6, -0.19, 0.36, 0.05, 0.025);
  },
  stool: (g) => {
    g.tex('wood', WOOD);
    g.cyl(0, 0.37, 0, 0.17, 0.18, 0.05, 10, 3);
    for (let i = 0; i < 3; i++) {
      const a = i * 2.094;
      g.rod([Math.cos(a) * 0.16, 0, Math.sin(a) * 0.16], [Math.cos(a) * 0.08, 0.38, Math.sin(a) * 0.08], 0.018);
    }
  },
  desk: (g) => {
    g.tex('wood', WOOD);
    g.box(0, 0.71, 0, 1.2, 0.04, 0.6);
    g.tex('metal', '#5c6b62');
    legs(g, 1.12, 0.52, 0.71, 0.04);
    g.tex('wood', WOOD);
    g.box(0.36, 0.42, 0, 0.36, 0.28, 0.5);
    g.tex('metal', '#b8aa82');
    for (const y of [0.5, 0.63]) g.box(0.36, y, 0.257, 0.1, 0.016, 0.014);
  },
  bookshelf: (g) => {
    g.tex('wood', DARK);
    g.box(0, 0, -0.135, 0.9, 1.85, 0.02);
    for (const x of [-0.435, 0.435]) g.box(x, 0, 0, 0.03, 1.85, 0.3);
    for (let i = 0; i < 6; i++) g.box(0, i * 0.364, 0, 0.86, 0.025, 0.28);
    g.tex('books');
    for (let i = 0; i < 4; i++) {
      const y = 0.03 + i * 0.364;
      g.quad(
        [-0.42, y, 0.08],
        [i % 2 ? 0.28 : 0.42, y, 0.08],
        [i % 2 ? 0.28 : 0.42, y + 0.25, 0.08],
        [-0.42, y + 0.25, 0.08],
        [0, 0.25 + (i % 4) * 0.25, 1, (i % 4) * 0.25],
      );
      g.quad(
        [-0.42, y + 0.25, 0.08],
        [0.28, y + 0.25, 0.08],
        [0.28, y + 0.25, -0.1],
        [-0.42, y + 0.25, -0.1],
        [0, 0.1, 1, 0.05],
      );
    }
  },
  wardrobe: (g) => {
    g.tex('wood', '#8c5a34');
    g.box(0, 0.06, 0, 1.2, 1.86, 0.58);
    g.box(0, 1.9, 0, 1.26, 0.06, 0.62);
    g.tex('wood', '#9f6a3e');
    for (const x of [-0.29, 0.29]) g.box(x, 0.12, 0.285, 0.55, 1.72, 0.03);
    g.tex('metal', '#c8a550', { gloss: 0.3 });
    for (const x of [-0.05, 0.05]) g.box(x, 0.95, 0.31, 0.02, 0.12, 0.02);
  },
  dresser: (g) => {
    g.tex('planks', '#8fa3a0');
    g.box(0, 0.05, 0, 0.9, 0.78, 0.44);
    g.tex('wood', PINE);
    g.box(0, 0.82, 0, 0.94, 0.035, 0.47);
    g.tex('planks', '#a4b6b2');
    for (let i = 0; i < 3; i++) g.box(0, 0.1 + i * 0.24, 0.225, 0.8, 0.2, 0.02);
    g.tex('metal', '#4c4438');
    for (let i = 0; i < 3; i++) for (const x of [-0.22, 0.22]) g.box(x, 0.19 + i * 0.24, 0.245, 0.07, 0.02, 0.02);
  },
  counter: (g) => {
    g.tex('planks', '#d9cfae');
    g.box(0, 0.08, 0, 1.2, 0.76, 0.56);
    g.tex('wood', WOOD);
    g.box(0, 0.86, 0.01, 1.2, 0.04, 0.6);
    g.tex('planks', '#e6dec2');
    for (const x of [-0.3, 0.3]) g.box(x, 0.14, 0.285, 0.54, 0.62, 0.02);
    g.tex('metal', '#4c4438');
    for (const x of [-0.08, 0.08]) g.box(x, 0.6, 0.3, 0.02, 0.1, 0.02);
  },
  sink: (g) => {
    g.tex('planks', '#d9cfae');
    g.box(0, 0.08, 0, 1.0, 0.76, 0.56);
    g.tex('metal', '#cfcfca', { gloss: 0.4 });
    g.box(0, 0.85, 0.01, 1.0, 0.045, 0.6);
    g.tex('metal', '#77756f');
    g.box(-0.18, 0.86, 0.03, 0.44, 0.038, 0.38);
    g.tex('chrome');
    g.rod([-0.18, 0.89, -0.22], [-0.18, 1.12, -0.22], 0.013);
    g.rod([-0.18, 1.12, -0.22], [-0.18, 1.1, -0.04], 0.013);
    g.tex('planks', '#e6dec2');
    for (const x of [-0.25, 0.25]) g.box(x, 0.14, 0.285, 0.44, 0.62, 0.02);
  },
  fridge: (g) => {
    g.tex('paint', '#dfe0d2', { gloss: 0.3 });
    g.box(0, 0.05, 0, 0.6, 1.4, 0.58);
    g.tex('paint', '#e8e8dc', { gloss: 0.35 });
    g.box(0, 1.02, 0.3, 0.6, 0.42, 0.04);
    g.box(0, 0.08, 0.3, 0.6, 0.92, 0.04);
    g.tex('chrome');
    g.box(-0.24, 0.72, 0.335, 0.03, 0.22, 0.03);
    g.box(-0.24, 1.08, 0.335, 0.03, 0.14, 0.03);
    g.tex('plastic', '#a83c2c');
    g.box(0.16, 1.3, 0.325, 0.12, 0.03, 0.008);
  },
  fridge_open: (g) => {
    g.tex('paint', '#dfe0d2', { gloss: 0.3 });
    g.box(0, 0.05, 0, 0.6, 1.4, 0.58, { skip: 'Z' });
    g.tex('white', '#f4f2e4', { emit: EMIT.LAMP });
    g.quad([-0.27, 0.12, -0.2], [0.27, 0.12, -0.2], [0.27, 1.38, -0.2], [-0.27, 1.38, -0.2]);
    g.tex('white', '#e8e6da');
    for (const y of [0.12, 0.45, 0.75, 1.02]) g.box(0, y, 0.04, 0.54, 0.014, 0.46);
    g.tex('ceramic', '#b8452e', { uv: 0.4 });
    g.box(-0.12, 0.47, 0.05, 0.12, 0.14, 0.1);
    g.tex('plastic', '#d8b84a');
    g.box(0.12, 0.77, 0.02, 0.2, 0.07, 0.14);
    g.tex('ceramic', '#4f7a4a', { uv: 0.4 });
    g.cyl(0.14, 0.47, 0.08, 0.035, 0.03, 0.2, 7, 1);
    g.cyl(-0.16, 0.77, 0.06, 0.035, 0.03, 0.2, 7, 1);
    g.push();
    g.move(0.3, 0, 0.29);
    g.rot(0, -1.75, 0);
    g.tex('paint', '#e8e8dc', { gloss: 0.35 });
    g.box(-0.3, 0.08, 0.02, 0.6, 1.36, 0.04);
    g.tex('chrome');
    g.box(-0.54, 0.72, 0.055, 0.03, 0.22, 0.03);
    g.pop();
  },
  stove: (g) => {
    g.tex('paint', '#e0dac6', { gloss: 0.25 });
    g.box(0, 0, 0, 0.6, 0.86, 0.58);
    g.tex('stove');
    g.quad([-0.3, 0.862, 0.29], [0.3, 0.862, 0.29], [0.3, 0.862, -0.29], [-0.3, 0.862, -0.29], [0, 1, 1, 0]);
    g.tex('plastic', '#2d2b29', { gloss: 0.4 });
    g.box(0, 0.2, 0.292, 0.44, 0.34, 0.012);
    g.tex('chrome');
    g.box(0, 0.6, 0.31, 0.44, 0.02, 0.025);
    g.tex('plastic', '#33302d');
    for (let i = 0; i < 5; i++) g.box(-0.2 + i * 0.1, 0.72, 0.3, 0.035, 0.035, 0.03);
  },
  washer: (g) => {
    g.tex('paint', '#e4e4dc', { gloss: 0.3 });
    g.box(0, 0, 0, 0.6, 0.85, 0.58);
    g.push();
    g.move(0, 0.42, 0.29);
    g.rot(Math.PI / 2, 0, 0);
    g.tex('chrome');
    g.cyl(0, 0, 0, 0.2, 0.19, 0.03, 14, 1);
    g.tex('plastic', '#39454c', { gloss: 0.7 });
    g.cyl(0, 0.02, 0, 0.15, 0.14, 0.02, 14, 1);
    g.pop();
    g.tex('plastic', '#8a9498');
    g.box(0, 0.73, 0.292, 0.5, 0.07, 0.01);
  },
  tv: (g) => {
    g.tex('wood', '#6b472c');
    g.box(0, 0.02, -0.02, 0.72, 0.54, 0.4);
    g.tex('tv', null, { emit: EMIT.TV, gloss: 0.3 });
    g.quad([-0.31, 0.09, 0.185], [0.19, 0.09, 0.185], [0.19, 0.5, 0.185], [-0.31, 0.5, 0.185], [0, 1, 1, 0]);
    g.tex('metal', '#b8b0a0');
    g.box(0.27, 0.1, 0.182, 0.11, 0.4, 0.008);
    g.tex('plastic', '#2b2725');
    for (const y of [0.42, 0.33]) g.cyl(0.27, y, 0.19, 0.03, 0.03, 0.02, 8);
    g.rod([0, 0.55, -0.1], [-0.22, 0.9, -0.12], 0.005, 3);
    g.rod([0, 0.55, -0.1], [0.22, 0.9, -0.12], 0.005, 3);
  },
  radio: (g) => {
    g.tex('wood', '#7b4d2c');
    g.box(0, 0, 0, 0.48, 0.3, 0.2);
    g.tex('radio');
    g.quad([-0.23, 0.01, 0.102], [0.23, 0.01, 0.102], [0.23, 0.29, 0.102], [-0.23, 0.29, 0.102], [0, 1, 1, 0]);
  },
  clock: (g) => {
    g.push();
    g.move(0, 0.17, 0);
    g.rot(Math.PI / 2, 0, 0);
    g.tex('plastic', '#a5402e');
    g.cyl(0, 0, 0, 0.17, 0.17, 0.04, 14, 1);
    g.tex('white', '#efe8d4');
    g.cyl(0, 0.035, 0, 0.14, 0.14, 0.008, 14, 1);
    g.pop();
    g.tex('plastic', '#241f1c');
    g.box(0, 0.17, 0.046, 0.012, 0.1, 0.004);
    g.box(0.035, 0.164, 0.046, 0.075, 0.012, 0.004);
  },
  lamp: (g) => {
    g.tex('metal', '#8a6b3c', { gloss: 0.2 });
    g.cyl(0, 0, 0, 0.16, 0.14, 0.03, 10, 1);
    g.rod([0, 0.02, 0], [0, 1.3, 0], 0.014);
    g.tex('fabric', '#e2c78e', { emit: EMIT.LAMP });
    g.cyl(0, 1.26, 0, 0.21, 0.13, 0.32, 10, 0);
  },
  tablelamp: (g) => {
    g.tex('ceramic', '#5e7f7c', { gloss: 0.3 });
    g.ball(0, 0.1, 0, 0.09, 0.1);
    g.rod([0, 0.18, 0], [0, 0.26, 0], 0.01);
    g.tex('fabric', '#ead2a0', { emit: EMIT.LAMP });
    g.cyl(0, 0.24, 0, 0.14, 0.09, 0.2, 10, 0);
  },
  walllamp: (g) => {
    g.tex('metal', '#a08248', { gloss: 0.3 });
    g.box(0, 0.05, -0.02, 0.08, 0.14, 0.03);
    g.rod([0, 0.1, 0], [0, 0.08, 0.1], 0.01);
    g.tex('fabric', '#ead2a0', { emit: EMIT.LAMP });
    g.cyl(0, 0.08, 0.1, 0.09, 0.06, 0.15, 8, 0);
  },
  rug: (g) => {
    g.tex('rug');
    g.box(0, 0, 0, 2.0, 0.015, 1.4, { fit: true, ao: 1 });
  },
  rug2: (g) => {
    g.tex('rug', null);
    g.box(0, 0, 0, 0.8, 0.015, 2.4, { fit: true, ao: 1 });
  },
  painting: (g) => {
    g.tex('picture');
    g.box(0, 0, 0, 0.9, 0.7, 0.035, { fit: true, ao: 1 });
  },
  mirror: (g) => {
    g.tex('wood', '#b98f4e');
    g.box(0, 0, 0, 0.5, 1.0, 0.03);
    g.tex('glassy', '#cfd8d8', { gloss: 0.95 });
    g.quad([-0.2, 0.05, 0.018], [0.2, 0.05, 0.018], [0.2, 0.95, 0.018], [-0.2, 0.95, 0.018]);
  },
  antlers: (g) => {
    g.tex('wood', DARK);
    g.box(0, 0.1, 0, 0.24, 0.3, 0.03);
    g.tex('wood', '#d8c8a4');
    for (const s of [-1, 1]) {
      g.rod([s * 0.03, 0.26, 0.02], [s * 0.2, 0.42, 0.14], 0.016);
      g.rod([s * 0.2, 0.42, 0.14], [s * 0.38, 0.6, 0.12], 0.012, 5, 0.004);
      g.rod([s * 0.2, 0.42, 0.14], [s * 0.3, 0.38, 0.26], 0.01, 5, 0.003);
      g.rod([s * 0.12, 0.35, 0.09], [s * 0.16, 0.56, 0.16], 0.01, 5, 0.003);
    }
  },
  plant: (g) => {
    g.tex('ceramic', '#b0623e');
    g.cyl(0, 0, 0, 0.13, 0.17, 0.26, 10, 1);
    g.tex('hedge', '#ffffff');
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4,
        h = 0.42 + i * 0.065,
        r = 0.2 - i * 0.008;
      g.push();
      g.move(0, h, 0);
      g.rot(0, a, 0);
      g.rot(-0.5, 0, 0);
      g.box(0, 0, r, 0.1, 0.012, 0.24);
      g.pop();
    }
    g.tex('wood', DARK);
    g.rod([0, 0.24, 0], [0, 1.1, 0], 0.014);
  },
  coatrack: (g) => {
    g.tex('wood', DARK);
    g.rod([0, 0, 0], [0, 1.7, 0], 0.025);
    for (let i = 0; i < 4; i++) {
      const a = i * 1.571;
      g.rod([0, 0.12, 0], [Math.cos(a) * 0.22, 0, Math.sin(a) * 0.22], 0.018);
      g.rod([0, 1.5, 0], [Math.cos(a) * 0.17, 1.66, Math.sin(a) * 0.17], 0.013);
    }
    g.tex('fabric', '#6e4a34');
    g.box(0.15, 0.85, 0, 0.16, 0.72, 0.26);
    g.tex('fabric', '#4a5a4e');
    g.ball(-0.0, 1.74, 0, 0.14, 0.07);
  },
  bathtub: (g) => {
    g.tex('ceramic', '#f0ece0', { gloss: 0.4, uv: 0.3 });
    g.box(0, 0.1, 0, 0.75, 0.46, 1.6, { skip: 'Y' });
    g.box(-0.34, 0.54, 0, 0.07, 0.04, 1.6);
    g.box(0.34, 0.54, 0, 0.07, 0.04, 1.6);
    g.box(0, 0.54, -0.77, 0.75, 0.04, 0.07);
    g.box(0, 0.54, 0.77, 0.75, 0.04, 0.07);
    g.quad([-0.31, 0.22, 0.74], [0.31, 0.22, 0.74], [0.31, 0.22, -0.74], [-0.31, 0.22, -0.74]);
    for (const [a, b, c, d] of [
      [
        [-0.31, 0.22, -0.74],
        [-0.31, 0.22, 0.74],
        [-0.31, 0.56, 0.74],
        [-0.31, 0.56, -0.74],
      ],
      [
        [0.31, 0.22, 0.74],
        [0.31, 0.22, -0.74],
        [0.31, 0.56, -0.74],
        [0.31, 0.56, 0.74],
      ],
    ])
      g.quad(b, a, d, c);
    g.quad([0.31, 0.22, -0.74], [-0.31, 0.22, -0.74], [-0.31, 0.56, -0.74], [0.31, 0.56, -0.74], null, null, true);
    g.quad([-0.31, 0.22, 0.74], [0.31, 0.22, 0.74], [0.31, 0.56, 0.74], [-0.31, 0.56, 0.74], null, null, true);
    g.tex('chrome');
    g.rod([0, 0.56, -0.74], [0, 0.72, -0.72], 0.02);
    g.rod([0, 0.72, -0.72], [0, 0.7, -0.6], 0.016);
    g.tex('metal', '#b89a58');
    for (const x of [-0.28, 0.28]) for (const z of [-0.6, 0.6]) g.ball(x, 0.05, z, 0.05);
  },
  toilet: (g) => {
    g.tex('ceramic', '#f0ece0', { gloss: 0.4, uv: 0.3 });
    g.cyl(0, 0, 0.08, 0.13, 0.19, 0.38, 10, 3);
    g.box(0, 0.38, -0.24, 0.38, 0.4, 0.18);
    g.tex('wood', WOOD);
    g.cyl(0, 0.38, 0.08, 0.2, 0.2, 0.035, 12, 1);
    g.tex('chrome');
    g.box(0, 0.78, -0.24, 0.05, 0.02, 0.05);
  },
  woodstove: (g) => {
    g.tex('metal', IRON);
    g.box(0, 0.14, 0, 0.52, 0.56, 0.46);
    g.box(0, 0.7, 0, 0.58, 0.04, 0.52);
    legs(g, 0.5, 0.42, 0.14, 0.05);
    g.cyl(0, 0.74, -0.08, 0.07, 0.07, 1.86, 9, 0);
    g.tex('coal', null, { emit: EMIT.LAMP });
    g.quad([-0.17, 0.24, 0.233], [0.17, 0.24, 0.233], [0.17, 0.48, 0.233], [-0.17, 0.48, 0.233], [0, 1, 1, 0]);
    g.tex('metal', '#b0a890');
    g.box(0.2, 0.34, 0.24, 0.02, 0.1, 0.03);
  },
  dartboard: (g) => {
    g.push();
    g.move(0, 0.25, 0);
    g.rot(Math.PI / 2, 0, 0);
    g.tex('plastic', '#2b2a28');
    g.cyl(0, 0, 0, 0.25, 0.25, 0.035, 16, 1);
    for (const [r, c, y] of [
      [0.2, '#d8cba4', 0.037],
      [0.13, '#8f2c22', 0.039],
      [0.115, '#d8cba4', 0.041],
      [0.03, '#2f6a44', 0.043],
      [0.014, '#b03326', 0.045],
    ]) {
      g.tex('white', c);
      g.cyl(0, y - 0.004, 0, r, r, 0.004, 14, 1);
    }
    g.pop();
  },
  // ---- garden
  gnome: (g) => {
    g.tex('ceramic', '#4b6b8a', { uv: 0.4 });
    g.cyl(0, 0, 0, 0.12, 0.09, 0.2, 9, 2);
    g.tex('ceramic', '#d8a888', { uv: 0.4 });
    g.ball(0, 0.25, 0.01, 0.075);
    g.tex('ceramic', '#efe9da', { uv: 0.4 });
    g.ball(0, 0.2, 0.05, 0.07, 0.08, 0.04);
    g.tex('ceramic', '#b03326', { uv: 0.4, gloss: 0.2 });
    g.cyl(0, 0.28, 0, 0.085, 0.01, 0.22, 9, 2);
  },
  flamingo: (g) => {
    g.tex('metal', '#d9798a', { gloss: 0.2 });
    g.ball(0, 0.55, 0, 0.09, 0.1, 0.2);
    g.rod([0, 0.58, 0.14], [0, 0.82, 0.22], 0.022);
    g.rod([0, 0.82, 0.22], [0, 0.86, 0.12], 0.024);
    g.tex('plastic', '#262321');
    g.rod([0, 0.86, 0.12], [0, 0.8, 0.06], 0.014, 5, 0.004);
    g.tex('metal', '#8a8478');
    g.rod([-0.03, 0, 0], [-0.03, 0.48, 0], 0.007, 4);
    g.rod([0.03, 0, 0], [0.03, 0.48, 0], 0.007, 4);
  },
  bench: (g) => {
    g.tex('wood', '#8f7a56');
    for (let i = 0; i < 4; i++) g.box(0, 0.4, -0.15 + i * 0.12, 1.5, 0.03, 0.1);
    for (let i = 0; i < 3; i++) g.box(0, 0.52 + i * 0.11, -0.24 - i * 0.02, 1.5, 0.08, 0.025);
    g.tex('metal', IRON);
    for (const x of [-0.62, 0.62]) {
      g.box(x, 0, 0.2, 0.05, 0.4, 0.05);
      g.box(x, 0, -0.24, 0.05, 0.82, 0.05);
      g.box(x, 0.36, 0, 0.05, 0.04, 0.46);
    }
  },
  gtable: (g) => {
    g.tex('metal', '#d8d4c4');
    g.cyl(0, 0.68, 0, 0.55, 0.55, 0.03, 14, 3);
    g.cyl(0, 0, 0, 0.26, 0.05, 0.05, 10, 1);
    g.rod([0, 0, 0], [0, 0.68, 0], 0.03);
  },
  gchair: (g) => {
    g.tex('wood', PINE);
    for (const x of [-0.27, 0.27]) {
      g.rod([x, 0, 0.36], [x, 0.86, -0.36], 0.018);
      g.rod([x, 0, -0.34], [x, 0.46, 0.4], 0.018);
    }
    g.tex('tartan', '#c0603c');
    g.quad([-0.25, 0.4, 0.34], [0.25, 0.4, 0.34], [0.25, 0.24, -0.02], [-0.25, 0.24, -0.02], null, null, true);
    g.quad([-0.25, 0.24, -0.02], [0.25, 0.24, -0.02], [0.25, 0.82, -0.36], [-0.25, 0.82, -0.36], null, null, true);
  },
  parasol: (g) => {
    g.tex('concrete', '#a8a294');
    g.cyl(0, 0, 0, 0.24, 0.2, 0.09, 10, 1);
    g.tex('metal', '#d8d4c4');
    g.rod([0, 0.05, 0], [0, 2.3, 0], 0.02);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 6.283,
        b = ((i + 1) / 8) * 6.283;
      g.tex('fabric', i % 2 ? '#e6dcc0' : '#b5492f');
      const k = [
        [0, 2.36, 0],
        [Math.cos(b) * 1.1, 1.98, Math.sin(b) * 1.1],
        [Math.cos(a) * 1.1, 1.98, Math.sin(a) * 1.1],
      ];
      g.quad(k[0], k[1], k[2], k[0], null, null, true);
    }
  },
  bbq: (g) => {
    g.push();
    g.move(-0.42, 0.72, 0);
    g.rot(0, 0, -Math.PI / 2);
    g.tex('metal', IRON);
    g.cyl(0, 0, 0, 0.25, 0.25, 0.84, 12, 3);
    g.pop();
    g.tex('metal', '#8c867a');
    g.box(0, 0.9, 0.1, 0.78, 0.015, 0.42);
    g.tex('coal', null, { emit: EMIT.LAMP });
    g.box(0, 0.86, 0.1, 0.76, 0.03, 0.38);
    legs(g.tex('metal', '#57534b'), 0.8, 0.4, 0.6, 0.04);
    g.tex('wood', WOOD);
    g.box(0.55, 0.76, 0.05, 0.24, 0.03, 0.4);
  },
  fence: (g) => {
    g.tex('planks', WHITE);
    for (let i = 0; i < 10; i++) {
      const x = -0.9 + i * 0.2;
      g.box(x, 0.03, 0.02, 0.1, 0.8, 0.02);
      g.prism(
        [
          [x - 0.05, 0.83],
          [x + 0.05, 0.83],
          [x, 0.93],
        ],
        0.01,
        0.03,
      );
    }
    for (const y of [0.24, 0.62]) g.box(0, y, 0, 2.0, 0.07, 0.025);
  },
  hedge: (g) => {
    g.tex('hedge');
    g.box(0, 0, 0, 1.6, 1.08, 0.58, { ao: 0.6 });
  },
  flowerbed: (g) => {
    g.tex('stone', '#a89f8e');
    g.box(0, 0, 0, 1.8, 0.14, 0.8);
    g.tex('dirt');
    g.box(0, 0.1, 0, 1.66, 0.06, 0.66);
    for (let i = 0; i < 3; i++) {
      g.tex('petals', ['#d8483a', '#f0e6d8', '#d8a53a'][i]);
      g.box(-0.55 + i * 0.55, 0.14, 0, 0.5, 0.24, 0.58, { ao: 0.6 });
    }
  },
  flowerpot: (g) => {
    g.tex('ceramic', '#b0623e');
    g.cyl(0, 0, 0, 0.11, 0.15, 0.22, 10, 1);
    g.tex('petals', '#d8483a');
    g.ball(0, 0.32, 0, 0.18, 0.14, 0.18, 8, 5, 0.4);
  },
  birdhouse: (g) => {
    g.tex('wood', '#8f7a56');
    g.rod([0, 0, 0], [0, 1.5, 0], 0.03);
    g.tex('planks', '#7d9484');
    g.box(0, 1.5, 0, 0.22, 0.24, 0.2);
    g.tex('tiles', '#a5503a');
    g.prism(
      [
        [-0.16, 1.74],
        [0.16, 1.74],
        [0, 1.88],
      ],
      -0.14,
      0.14,
    );
    g.tex('plastic', '#241f1c');
    g.push();
    g.move(0, 1.63, 0.1);
    g.rot(Math.PI / 2, 0, 0);
    g.cyl(0, 0, 0, 0.03, 0.03, 0.004, 8, 1);
    g.pop();
  },
  lantern: (g) => {
    g.tex('metal', IRON);
    g.rod([0, 0, 0], [0, 0.94, 0], 0.022);
    g.cyl(0, 0, 0, 0.1, 0.06, 0.05, 8, 1);
    g.cyl(0, 0.92, 0, 0.09, 0.09, 0.02, 6, 3);
    g.cyl(0, 1.12, 0, 0.12, 0.02, 0.09, 6, 3);
    g.tex('white', '#ffe0a0', { emit: EMIT.LAMP });
    g.cyl(0, 0.94, 0, 0.065, 0.075, 0.18, 6, 0);
  },
  appletree: (g) => {
    g.tex('bark');
    g.rod([0, 0, 0], [0.06, 1.3, 0], 0.09, 6, 0.06);
    g.rod([0.05, 1.1, 0], [0.5, 1.9, 0.2], 0.045, 5);
    g.rod([0.05, 1.2, 0], [-0.45, 1.9, -0.2], 0.045, 5);
    g.tex('hedge', '#ffffff');
    g.ball(0, 2.3, 0, 1.0, 0.8, 1.0, 8, 5, 0.6, 3);
    g.ball(0.5, 1.95, 0.4, 0.6, 0.5, 0.6, 7, 5, 0.6, 4);
    g.ball(-0.5, 2.0, -0.3, 0.65, 0.5, 0.6, 7, 5, 0.6, 5);
    g.tex('ceramic', '#c03a2a', { uv: 0.3, gloss: 0.2 });
    for (let i = 0; i < 14; i++) {
      const a = i * 2.4,
        r = 0.85 + (i % 3) * 0.1;
      g.ball(Math.cos(a) * r, 1.8 + (i % 5) * 0.2, Math.sin(a) * r, 0.05, 0.05, 0.05, 6, 4);
    }
  },
  sapling: (g) => {
    g.tex('bark');
    g.rod([0, 0, 0], [0, 0.5, 0], 0.035);
    g.tex('hedge', '#a8c0a8');
    for (let i = 0; i < 4; i++) g.cyl(0, 0.25 + i * 0.38, 0, 0.5 - i * 0.1, 0.05, 0.52, 9, 2, { ao: 0.7 });
  },
  firepit: (g) => {
    g.tex('stone', '#8f887a');
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * 6.283;
      g.ball(Math.cos(a) * 0.45, 0.09, Math.sin(a) * 0.45, 0.15, 0.12, 0.13, 6, 4, 0.3, i);
    }
    g.tex('coal', null, { emit: EMIT.LAMP });
    g.cyl(0, 0.03, 0, 0.38, 0.36, 0.04, 10, 1);
    g.tex('bark');
    for (let i = 0; i < 4; i++) {
      const a = i * 1.571 + 0.3;
      g.rod([Math.cos(a) * 0.32, 0.06, Math.sin(a) * 0.32], [Math.cos(a) * 0.03, 0.32, Math.sin(a) * 0.03], 0.04);
    }
  },
  woodpile: (g) => {
    g.tex('planks', '#8a6a44');
    for (const x of [-0.82, 0.82]) for (const z of [-0.26, 0.26]) g.box(x, 0, z, 0.06, z > 0 ? 1.1 : 1.25, 0.06);
    g.tex('corrugated', '#7a8a86');
    g.push();
    g.move(0, 1.14, 0);
    g.rot(0.24, 0, 0);
    g.box(0, 0, 0, 1.8, 0.03, 0.72);
    g.pop();
    for (let j = 0; j < 6; j++)
      for (let i = 0; i < 9; i++) {
        g.push();
        g.move(-0.7 + i * 0.172 + (j % 2) * 0.05, 0.1 + j * 0.15, -0.22);
        g.rot(Math.PI / 2, (i * 7 + j * 3) % 6, 0);
        g.tex('birch');
        g.cyl(0, 0, 0, 0.08, 0.075, 0.44, 5, 1, { cap: 'endgrain' });
        g.pop();
      }
  },
  pond: (g) => {
    g.tex('stone', '#9a9384');
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * 6.283;
      g.ball(Math.cos(a) * 1.05, 0.08, Math.sin(a) * 0.75, 0.2, 0.12, 0.18, 6, 4, 0.3, i);
    }
    g.tex('white', '#3f6470', { gloss: 0.9 });
    g.push();
    g.scale(1, 1, 0.72);
    g.cyl(0, 0.05, 0, 1.0, 1.0, 0.03, 14, 1);
    g.pop();
    g.tex('white', '#e07a2c');
    g.ball(0.3, 0.085, 0.1, 0.09, 0.012, 0.035, 6, 3);
    g.ball(-0.35, 0.085, -0.15, 0.07, 0.012, 0.03, 6, 3);
  },
  scarecrow: (g) => {
    g.tex('wood', '#8f7a56');
    g.rod([0, 0, 0], [0, 1.5, 0], 0.03);
    g.rod([-0.66, 1.2, 0], [0.66, 1.2, 0], 0.024);
    g.tex('tartan', '#8f4a34');
    g.box(0, 0.72, 0, 0.44, 0.56, 0.2);
    g.box(0, 1.1, 0, 1.1, 0.16, 0.14);
    g.tex('fabric', '#cdb688');
    g.ball(0, 1.5, 0, 0.13, 0.15, 0.13);
    g.tex('hay');
    g.cyl(0, 1.58, 0, 0.26, 0.24, 0.02, 9, 3);
    g.cyl(0, 1.6, 0, 0.13, 0.1, 0.13, 9, 1);
    for (const x of [-0.6, 0.6]) g.box(x, 1.12, 0, 0.14, 0.14, 0.12);
  },
  path: (g) => {
    g.tex('stone', '#b0a896');
    for (let i = 0; i < 3; i++) g.cyl((i % 2) * 0.12 - 0.06, 0, -0.52 + i * 0.52, 0.27, 0.25, 0.035, 7, 1, { ph: i });
  },
  pool: (g) => {
    g.tex('plastic', '#4f8fb0', { gloss: 0.2 });
    g.cyl(0, 0, 0, 1.08, 1.12, 0.34, 16, 0);
    const n = 16;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283,
        b = ((i + 1) / n) * 6.283;
      g.tex('plastic', i % 2 ? '#e8e2d0' : '#d8584a');
      g.rod([Math.cos(a) * 1.08, 0.32, Math.sin(a) * 1.08], [Math.cos(b) * 1.08, 0.32, Math.sin(b) * 1.08], 0.055, 5);
    }
    g.tex('white', '#7fb4c4', { gloss: 0.8 });
    g.cyl(0, 0.2, 0, 1.06, 1.06, 0.02, 16, 1);
  },
  hammock: (g) => {
    g.tex('wood', WOOD);
    for (const s of [-1, 1]) {
      g.rod([s * 1.35, 1.25, 0], [s * 0.9, 0.05, 0], 0.035);
      g.rod([s * 0.9, 0.05, -0.42], [s * 0.9, 0.05, 0.42], 0.035);
    }
    g.rod([-1.0, 0.05, 0], [1.0, 0.05, 0], 0.03);
    g.tex('tartan', '#c9a24a');
    const f = (u) => 1.18 - 0.66 * (1 - (u * 2 - 1) ** 2);
    for (let i = 0; i < 8; i++) {
      const a = i / 8,
        b = (i + 1) / 8,
        w = (t) => 0.12 + 0.3 * Math.sin(t * Math.PI);
      g.quad(
        [-1.3 + a * 2.6, f(a), w(a)],
        [-1.3 + b * 2.6, f(b), w(b)],
        [-1.3 + b * 2.6, f(b), -w(b)],
        [-1.3 + a * 2.6, f(a), -w(a)],
        null,
        null,
        true,
      );
    }
  },
};
function wheels4(g, x, z0, z1, r) {
  g.tex('rubber');
  for (const s of [-1, 1])
    for (const z of [z0, z1]) {
      g.push();
      g.move(s * x, r, z);
      g.rot(0, 0, Math.PI / 2);
      g.cyl(0, -0.03, 0, r, r, 0.06, 10, 3);
      g.pop();
    }
}
function can(g, c, lab) {
  g.tex('plastic', c, { gloss: 0.15 });
  g.box(0, 0, 0, 0.19, 0.23, 0.11);
  g.cyl(0.05, 0.23, 0, 0.022, 0.022, 0.045, 7, 1);
  g.rod([-0.07, 0.25, 0], [0.01, 0.25, 0], 0.012);
  g.tex('white', lab);
  g.box(0, 0.05, 0, 0.15, 0.12, 0.114);
}
function cardboard(g, w, h, d) {
  g.tex('cardboard');
  g.box(0, 0, 0, w, h, d, { fit: true });
}
function sofa(g, w, c, dz = 0) {
  g.tex('fabric', c);
  const d = 0.85,
    a = w < 1 ? 0.14 : 0.18;
  g.box(0, 0.08, dz, w, 0.3, d);
  g.box(0, 0.38, dz - d / 2 + 0.12, w, 0.44, 0.22);
  for (const s of [-1, 1]) g.box(s * (w / 2 - a / 2), 0.38, dz, a, 0.2, d);
  const iw = w - a * 2,
    n = Math.max(1, Math.round(iw / 0.75));
  for (let i = 0; i < n; i++) {
    const cw = iw / n;
    g.box(-iw / 2 + cw * (i + 0.5), 0.38, dz + 0.1, cw - 0.02, 0.1, 0.6);
    g.box(-iw / 2 + cw * (i + 0.5), 0.47, dz - 0.16, cw - 0.03, 0.32, 0.12);
  }
  g.tex('wood', DARK);
  for (const x of [-1, 1]) for (const z of [-1, 1]) g.box(x * (w / 2 - 0.08), 0, dz + z * 0.36, 0.06, 0.08, 0.06);
}
function fish(g, l, h, c, spiny) {
  g.tex('fishskin', c, { gloss: 0.35, uv: 1 });
  const n = 6;
  const prof = [0.25, 0.75, 1, 0.9, 0.6, 0.3, 0.18];
  for (let i = 0; i < n; i++) {
    const z0 = -l / 2 + (i / n) * l * 0.86,
      z1 = -l / 2 + ((i + 1) / n) * l * 0.86,
      a = (prof[i] * h) / 2,
      b = (prof[i + 1] * h) / 2,
      w0 = a * 0.55,
      w1 = b * 0.55,
      y = h * 0.52;
    for (const s of [-1, 1]) {
      g.quad(
        [s * w0, y, z0],
        [s * w1, y, z1],
        [0, y + b, z1],
        [0, y + a, z0],
        [i / n, 0.5, (i + 1) / n, 0],
        null,
        true,
      );
      g.quad(
        [0, y - a, z0],
        [0, y - b, z1],
        [s * w1, y, z1],
        [s * w0, y, z0],
        [i / n, 1, (i + 1) / n, 0.5],
        null,
        true,
      );
    }
  }
  const z = l * 0.36;
  g.quad([0, h * 0.5, z], [0, h * 0.95, l / 2], [0, h * 0.05, l / 2], [0, h * 0.5, z], null, null, true);
  if (spiny)
    g.quad(
      [0, h * 0.9, -l * 0.15],
      [0, h * 0.9, l * 0.12],
      [0, h * 1.25, l * 0.06],
      [0, h * 1.3, -l * 0.08],
      null,
      null,
      true,
    );
  g.tex('white', '#1c1a18');
  for (const s of [-1, 1]) g.ball(s * h * 0.17, h * 0.58, -l * 0.42, h * 0.05);
}

const cache = new Map();
/** Append a model to an existing builder (for merged static geometry). */
export const addModel = (g, d, v) => {
  (M[d] ?? M.stool)(g, v);
};
/** Shared geometry of a model. */
export function modelGeo(d, v) {
  const k = d === 'box' ? 'box:' + v : d;
  let q = cache.get(k);
  if (!q) {
    const g = new Geo();
    addModel(g, d, v);
    q = g.build();
    cache.set(k, q);
  }
  return q;
}
export const hasModel = (d) => d in M;
export { M as MODELS, L, LF, TM, ITEMS, FURN };
