// Every texture in the game, painted at load into one 128x128 texture array.
// Grey pixels take the vertex colour (tint), coloured pixels keep their own colour.
import * as THREE from 'three';
import { clamp, fbm, hash2, lerp, noise2, rng, smooth } from '../core/math.js';

export const TS = 128;
const defs = [],
  leafDefs = [];
export const L = {}; // name -> layer index
export const LF = {}; // foliage layers
export const TM = []; // metres covered by one repeat, per layer

const def = (name, metres, paint) => {
  L[name] = defs.length;
  TM.push(metres);
  defs.push({ name, paint });
};
const leaf = (name, paint) => {
  LF[name] = leafDefs.length;
  leafDefs.push({ name, paint });
};

// ---- painting helpers. c = 2D context, r = random
const g = (v) => {
  v = clamp(Math.round(v), 0, 255);
  return `rgb(${v},${v},${v})`;
};
const rgb = (a, m = 1) => `rgb(${a.map((v) => clamp(Math.round(v * m), 0, 255)).join(',')})`;
const fill = (c, s) => {
  c.fillStyle = s;
  c.fillRect(0, 0, TS, TS);
};
const wrapNoise = (x, y, f, seed = 0) => {
  // tileable value noise
  const p = f,
    X = (x / TS) * p,
    Y = (y / TS) * p,
    xi = Math.floor(X),
    yi = Math.floor(Y);
  let fx = X - xi,
    fy = Y - yi;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const h = (a, b) => hash2((((a % p) + p) % p) + seed * 97, (((b % p) + p) % p) + seed * 31);
  return lerp(lerp(h(xi, yi), h(xi + 1, yi), fx), lerp(h(xi, yi + 1), h(xi + 1, yi + 1), fx), fy);
};
export const tn = (x, y, f, o = 3, seed = 0) => {
  let v = 0,
    a = 0.5,
    s = 0;
  for (let i = 0; i < o; i++) {
    v += wrapNoise(x, y, f, seed + i) * a;
    s += a;
    a *= 0.5;
    f *= 2;
  }
  return v / s;
};
const px = (c, fn) => {
  const im = c.getImageData(0, 0, TS, TS),
    d = im.data;
  for (let y = 0; y < TS; y++)
    for (let x = 0; x < TS; x++) {
      const i = (y * TS + x) * 4,
        v = fn(x, y, [d[i], d[i + 1], d[i + 2], d[i + 3]]);
      d[i] = v[0];
      d[i + 1] = v[1];
      d[i + 2] = v[2];
      d[i + 3] = v[3] ?? 255;
    }
  c.putImageData(im, 0, 0);
};
const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const grain = (c, amt, seed = 1) =>
  px(c, (x, y, v) => {
    const n = (hash2(x + seed * 131, y + seed * 17) - 0.5) * amt;
    return [v[0] + n, v[1] + n, v[2] + n, v[3]];
  });
const blotch = (c, amt, f = 4, seed = 3) =>
  px(c, (x, y, v) => {
    const n = (tn(x, y, f, 3, seed) - 0.5) * amt;
    return [v[0] + n, v[1] + n, v[2] + n, v[3]];
  });
const speck = (c, r, n, col, s0, s1) => {
  for (let i = 0; i < n; i++) {
    c.fillStyle = typeof col === 'function' ? col() : col;
    const s = r.range(s0, s1);
    c.fillRect(r() * TS, r() * TS, s, s);
  }
};
const natural =
  (cols, f, amt = 26, seed = 1) =>
  (c) =>
    px(c, (x, y) => {
      let n = tn(x, y, f, 4, seed);
      const k = n * (cols.length - 1.001),
        i = k | 0;
      const v = mix(cols[i], cols[i + 1], k - i),
        q = (hash2(x + seed, y) - 0.5) * amt;
      return [v[0] + q, v[1] + q, v[2] + q * 0.8];
    });

// ---- ground
def('white', 1, (c) => {
  fill(c, g(235));
});
def('grass', 3.2, (c, r) => {
  natural(
    [
      [82, 96, 42],
      [104, 116, 50],
      [122, 128, 58],
      [134, 134, 66],
    ],
    6,
    30,
  )(c);
  for (let i = 0; i < 420; i++) {
    c.fillStyle = rgb(
      r.pick([
        [70, 88, 36],
        [146, 148, 74],
        [116, 130, 54],
        [92, 106, 40],
      ]),
    );
    c.fillRect(r() * TS, r() * TS, 1, r.range(2, 5));
  }
});
def('drygrass', 3.4, (c, r) => {
  natural(
    [
      [128, 120, 62],
      [150, 138, 74],
      [168, 152, 86],
      [140, 132, 70],
    ],
    6,
    28,
  )(c);
  for (let i = 0; i < 380; i++) {
    c.fillStyle = rgb(
      r.pick([
        [176, 160, 96],
        [120, 116, 58],
        [156, 146, 80],
      ]),
    );
    c.fillRect(r() * TS, r() * TS, 1, r.range(2, 5));
  }
});
def('forest', 3.4, (c, r) => {
  natural(
    [
      [58, 52, 32],
      [78, 66, 40],
      [84, 82, 44],
      [98, 80, 50],
    ],
    7,
    26,
  )(c);
  speck(
    c,
    r,
    260,
    () =>
      rgb(
        r.pick([
          [120, 90, 48],
          [64, 72, 34],
          [134, 104, 60],
          [48, 42, 28],
        ]),
      ),
    1,
    3,
  );
});
def('field', 4, (c) =>
  px(c, (x, y) => {
    const row = Math.sin((x / TS) * Math.PI * 16),
      n = tn(x, y, 8, 3, 9);
    const v = mix([176, 146, 78], [122, 98, 52], clamp(0.5 + row * 0.45 + (n - 0.5) * 0.7, 0, 1)),
      q = (hash2(x, y) - 0.5) * 24;
    return v.map((k) => k + q);
  }),
);
def('dirt', 3, (c, r) => {
  natural(
    [
      [104, 80, 54],
      [126, 98, 66],
      [142, 114, 78],
      [116, 92, 64],
    ],
    5,
    22,
  )(c);
  speck(c, r, 90, () => rgb([150, 130, 100], r.range(0.6, 1.1)), 1, 3);
});
def('gravel', 2.6, (c, r) => {
  natural(
    [
      [132, 122, 104],
      [150, 140, 120],
      [164, 152, 130],
    ],
    8,
    30,
  )(c);
  speck(c, r, 700, () => rgb([170, 160, 140], r.range(0.55, 1.15)), 1, 3);
});
def('rock', 4, (c, r) => {
  natural(
    [
      [96, 92, 84],
      [122, 116, 106],
      [142, 136, 122],
      [108, 104, 96],
    ],
    4,
    18,
  )(c);
  c.strokeStyle = 'rgba(50,46,40,.5)';
  for (let i = 0; i < 14; i++) {
    c.beginPath();
    let x = r() * TS,
      y = r() * TS;
    c.moveTo(x, y);
    for (let k = 0; k < 5; k++) c.lineTo((x += r.range(-14, 14)), (y += r.range(4, 14)));
    c.stroke();
  }
});
def('sand', 3, (c, r) => {
  natural(
    [
      [164, 146, 104],
      [180, 162, 118],
      [152, 134, 94],
    ],
    5,
    18,
  )(c);
  speck(c, r, 60, () => rgb([120, 110, 90]), 1, 2);
});

// ---- roads: u runs across the road, v along it
const tarmac = (c, r, base, seed) => {
  px(c, (x, y) => {
    const n = tn(x, y, 5, 4, seed),
      q = (hash2(x + seed, y) - 0.5) * 17,
      w = Math.cos(((x / TS) * 2 - 1) * Math.PI * 2) * 5;
    const v = base + (n - 0.5) * 34 + q - w;
    return [v * 1.02, v, v * 0.96 + 2];
  });
  for (let i = 0; i < 2; i++) {
    const v = base - r.range(6, 13);
    c.fillStyle = `rgba(${v},${v - 1},${v + 1},.8)`;
    const x = r() * 80 + 8,
      y = r() * 80,
      w = r.range(10, 26),
      h = r.range(18, 44);
    c.fillRect(x, y, w, h);
    c.strokeStyle = 'rgba(48,46,44,.35)';
    c.strokeRect(x + 0.5, y + 0.5, w, h);
  }
  c.strokeStyle = 'rgba(38,36,34,.75)';
  for (let i = 0; i < 7; i++) {
    c.beginPath();
    let x = r() * TS,
      y = r() * TS;
    c.moveTo(x, y);
    for (let k = 0; k < 7; k++) c.lineTo((x += r.range(-9, 9)), (y += r.range(1, 9)));
    c.stroke();
  }
};
const worn = (c, r, x, w, y0, y1, col) => {
  for (let y = y0; y < y1; y++)
    for (let k = 0; k < w; k++)
      if (r() > 0.16) {
        c.fillStyle = col;
        c.globalAlpha = r.range(0.55, 0.9);
        c.fillRect(x + k, y, 1, 1);
      }
  c.globalAlpha = 1;
};
def('road', 1, (c, r) => {
  tarmac(c, r, 104, 5);
  worn(c, r, 5, 2, 0, TS, '#cfc9b8');
  worn(c, r, TS - 7, 2, 0, TS, '#cfc9b8');
  worn(c, r, 63, 2, 0, 56, '#d8d0b4');
});
def('lane', 1, (c, r) => {
  tarmac(c, r, 112, 8);
  tarmacEdges(c, r);
});
function tarmacEdges(c, r) {
  for (let y = 0; y < TS; y++)
    for (const s of [0, 1]) {
      const w = 3 + tn(0, y, 8, 2, 4 + s) * 8;
      for (let k = 0; k < w; k++)
        if (r() > (k / w) * 0.7) {
          c.fillStyle = rgb(
            r.pick([
              [116, 104, 78],
              [104, 104, 60],
              [130, 116, 90],
            ]),
          );
          c.fillRect(s ? TS - 1 - k : k, y, 1, 1);
        }
    }
}
def('gravelroad', 1, (c, r) =>
  px(c, (x, y) => {
    const u = Math.abs((x / TS) * 2 - 1),
      rut = Math.exp(-(((u - 0.45) / 0.16) ** 2)),
      n = tn(x, y, 8, 3, 21),
      ed = smooth(0.78, 1, u + (n - 0.5) * 0.3);
    let v = mix([154, 142, 118], [176, 164, 138], n);
    v = mix(v, [134, 120, 96], rut * 0.75);
    v = mix(v, [112, 110, 62], ed * 0.8);
    const q = (hash2(x, y) - 0.5) * 34;
    return v.map((k) => k + q);
  }),
);
def('dirtroad', 1, (c, r) =>
  px(c, (x, y) => {
    const u = Math.abs((x / TS) * 2 - 1),
      rut = Math.exp(-(((u - 0.5) / 0.2) ** 2)),
      n = tn(x, y, 8, 3, 25);
    let v = mix([104, 108, 54], [126, 124, 66], n);
    v = mix(v, mix([112, 84, 56], [134, 104, 70], n), clamp(rut * 1.5 + (n - 0.5) * 0.5, 0, 1));
    const q = (hash2(x, y) - 0.5) * 30;
    return v.map((k) => k + q);
  }),
);
def('pothole', 1, (c) =>
  px(c, (x, y) => {
    const d = Math.hypot(x - 64, y - 64) / 64 + (tn(x, y, 6, 2, 3) - 0.5) * 0.4,
      n = tn(x, y, 12, 3, 4);
    return mix(mix([58, 52, 44], [92, 82, 66], n), [104, 102, 98], smooth(0.62, 0.8, d)).map(
      (k) => k + (hash2(x, y) - 0.5) * 20,
    );
  }),
);
def('paving', 1.6, (c, r) => {
  fill(c, g(168));
  for (let j = 0; j < 4; j++)
    for (let i = 0; i < 4; i++) {
      c.fillStyle = g(158 + r() * 34);
      c.fillRect(i * 32 + 1, j * 32 + 1, 30, 30);
    }
  blotch(c, 34);
  grain(c, 22);
  px(c, (x, y, v) => [v[0], v[1] * 0.985, v[2] * 0.95]);
});
def('kerb', 1.2, (c, r) => {
  fill(c, g(178));
  c.fillStyle = g(120);
  c.fillRect(0, 0, 2, TS);
  c.fillRect(64, 0, 2, TS);
  blotch(c, 30);
  grain(c, 26);
});
def('concrete', 3, (c, r) => {
  fill(c, g(182));
  blotch(c, 46, 3);
  c.fillStyle = 'rgba(90,90,90,.5)';
  c.fillRect(0, 0, TS, 1);
  c.fillRect(0, 0, 1, TS);
  grain(c, 20);
});

// ---- building skins
def('planks', 1.6, (c, r) => {
  for (let i = 0; i < 8; i++) {
    const v = 196 + r() * 34;
    c.fillStyle = g(v);
    c.fillRect(0, i * 16, TS, 16);
    c.fillStyle = g(v - 74);
    c.fillRect(0, i * 16 + 15, TS, 1);
    c.fillStyle = g(v + 14);
    c.fillRect(0, i * 16, TS, 1);
    for (let k = 0; k < 8; k++) {
      c.fillStyle = g(v - r.range(8, 30));
      c.fillRect(r() * TS, i * 16 + r.range(2, 13), r.range(8, 40), 1);
    }
  }
  blotch(c, 30, 3, 12);
  peel(c, 0.8, [128, 108, 84]);
  grain(c, 12);
});
function peel(c, th, col) {
  px(c, (x, y, v) => {
    const n = tn(x, y, 7, 3, 44) + (hash2(x >> 1, y >> 1) - 0.5) * 0.12;
    return n > th ? [col[0] + (hash2(x, y) - 0.5) * 30, col[1] + (hash2(x, y) - 0.5) * 26, col[2]] : v;
  });
}
def('vplanks', 1.6, (c, r) => {
  for (let i = 0; i < 8; i++) {
    const v = 190 + r() * 38;
    c.fillStyle = g(v);
    c.fillRect(i * 16, 0, 16, TS);
    c.fillStyle = g(v - 80);
    c.fillRect(i * 16, 0, 1, TS);
    for (let k = 0; k < 9; k++) {
      c.fillStyle = g(v - r.range(8, 32));
      c.fillRect(i * 16 + r.range(2, 13), r() * TS, 1, r.range(8, 40));
    }
  }
  blotch(c, 26, 3, 15);
  peel(c, 0.81, [126, 106, 82]);
  grain(c, 12);
});
def('brick', 1.5, (c, r) => {
  fill(c, 'rgb(150,142,130)');
  for (let j = 0; j < 16; j++)
    for (let i = -1; i < 5; i++) {
      const o = j % 2 ? 16 : 0;
      c.fillStyle = g(r.range(172, 226));
      c.fillRect(i * 32 + o + 1, j * 8 + 1, 30, 6);
    }
  grain(c, 24);
  blotch(c, 24, 4);
});
def('plaster', 3, (c, r) => {
  fill(c, g(218));
  blotch(c, 40, 3, 7);
  c.strokeStyle = 'rgba(130,130,130,.55)';
  for (let i = 0; i < 3; i++) {
    c.beginPath();
    let x = r() * TS,
      y = r() * TS;
    c.moveTo(x, y);
    for (let k = 0; k < 8; k++) c.lineTo((x += r.range(-7, 7)), (y += r.range(2, 9)));
    c.stroke();
  }
  peel(c, 0.83, [166, 112, 84]);
  grain(c, 14);
});
def('corrugated', 1.2, (c) => {
  px(c, (x, y) => {
    const v = 172 + Math.sin((x / TS) * Math.PI * 2 * 12) * 38 + (tn(x, y, 4, 3, 6) - 0.5) * 34;
    return [v, v, v];
  });
  px(c, (x, y, v) => {
    const n = tn(x, y * 0.5, 8, 3, 60) + (y > 108 ? 0.08 : 0);
    return n > 0.74 ? mix(v, [138, 82, 46], smooth(0.74, 0.86, n)).map((k) => k + (hash2(x, y) - 0.5) * 22) : v;
  });
  grain(c, 10);
});
def('tiles', 1.4, (c, r) => {
  fill(c, g(90));
  for (let j = 0; j < 8; j++)
    for (let i = -1; i < 8; i++) {
      const o = j % 2 ? 8 : 0,
        v = r.range(164, 224),
        x = i * 16 + o,
        y = j * 16;
      c.fillStyle = g(v);
      c.fillRect(x + 1, y, 14, 14);
      c.fillStyle = g(v - 46);
      c.fillRect(x + 1, y + 12, 14, 2);
      c.fillStyle = g(v + 14);
      c.fillRect(x + 4, y, 5, 12);
    }
  grain(c, 20);
  blotch(c, 34, 3);
});
def('tar', 2, (c, r) => {
  fill(c, g(176));
  for (let j = 0; j < 4; j++) {
    c.fillStyle = g(120);
    c.fillRect(0, j * 32, TS, 1);
    c.fillStyle = g(205);
    c.fillRect(0, j * 32 + 1, TS, 1);
  }
  blotch(c, 44, 4);
  grain(c, 40);
});
def('stone', 2, (c, r) => {
  fill(c, 'rgb(96,90,80)');
  for (let j = 0; j < 6; j++) {
    let x = -r() * 20;
    while (x < TS) {
      const w = r.range(14, 34);
      c.fillStyle = g(r.range(140, 200));
      c.fillRect(x + 1, j * 21.3 + 1, w - 2, 19);
      x += w;
    }
  }
  blotch(c, 40, 6);
  grain(c, 24);
});
def('window', 1, (c, r) => {
  fill(c, g(214));
  c.fillStyle = 'rgb(70,86,98)';
  c.fillRect(14, 12, 46, 104);
  c.fillRect(68, 12, 46, 104);
  for (let y = 0; y < 104; y += 2) {
    c.fillStyle = `rgba(150,176,190,${0.34 * (1 - y / 104)})`;
    c.fillRect(14, 12 + y, 46, 2);
    c.fillRect(68, 12 + y, 46, 2);
  }
  c.fillStyle = 'rgba(214,196,160,.8)';
  c.fillRect(14, 12, 13, 104);
  c.fillRect(101, 12, 13, 104);
  c.fillStyle = 'rgba(170,150,116,.7)';
  for (let i = 0; i < 3; i++) {
    c.fillRect(17 + i * 4, 12, 1, 104);
    c.fillRect(103 + i * 4, 12, 1, 104);
  }
  c.fillStyle = g(196);
  c.fillRect(14, 56, 100, 5);
  c.fillStyle = g(120);
  c.fillRect(12, 116, 104, 2);
  grain(c, 12);
});
def('shopwin', 2.4, (c, r) => {
  fill(c, 'rgb(74,92,102)');
  px(c, (x, y) => {
    const s = smooth(20, 0, Math.abs(((x + y) % 90) - 40)) * 26;
    return [78 + s - y * 0.2, 98 + s - y * 0.2, 108 + s - y * 0.16];
  });
  for (let i = 0; i < 9; i++) {
    c.fillStyle = rgb(
      r.pick([
        [176, 120, 70],
        [150, 80, 60],
        [196, 176, 120],
        [90, 120, 90],
      ]),
      0.75,
    );
    c.fillRect(r() * 118, 76 + r() * 24, r.range(8, 20), 44);
  }
  c.fillStyle = g(200);
  c.fillRect(0, 0, TS, 5);
  c.fillRect(0, 122, TS, 6);
  c.fillRect(0, 0, 4, TS);
});
def('door', 1, (c, r) => {
  fill(c, g(206));
  const f = (x, y, w, h) => {
    c.fillStyle = g(150);
    c.fillRect(x, y, w, h);
    c.fillStyle = g(218);
    c.fillRect(x + 3, y + 3, w - 4, h - 4);
    c.fillStyle = g(196);
    c.fillRect(x + 6, y + 6, w - 12, h - 12);
  };
  f(16, 10, 42, 44);
  f(70, 10, 42, 44);
  f(16, 64, 42, 54);
  f(70, 64, 42, 54);
  c.fillStyle = 'rgb(180,150,70)';
  c.fillRect(110, 60, 8, 8);
  blotch(c, 26);
  grain(c, 14);
});
def('garagedoor', 1, (c, r) => {
  for (let j = 0; j < 6; j++) {
    c.fillStyle = g(208 - j * 3);
    c.fillRect(0, j * 21.4, TS, 22);
    c.fillStyle = g(140);
    c.fillRect(0, j * 21.4 + 20, TS, 2);
    for (let i = 0; i < 4; i++) {
      c.fillStyle = g(180);
      c.fillRect(i * 32 + 4, j * 21.4 + 4, 24, 12);
      c.fillStyle = g(200);
      c.fillRect(i * 32 + 6, j * 21.4 + 6, 21, 10);
    }
  }
  blotch(c, 30);
  peel(c, 0.74, [140, 88, 54]);
  grain(c, 14);
});
def('wallpaper', 1.2, (c, r) => {
  fill(c, g(214));
  for (let i = 0; i < 8; i++) {
    c.fillStyle = g(i % 2 ? 196 : 224);
    c.fillRect(i * 16, 0, 16, TS);
  }
  for (let j = 0; j < 4; j++)
    for (let i = 0; i < 4; i++) {
      const x = i * 32 + (j % 2 ? 24 : 8),
        y = j * 32 + 14;
      c.fillStyle = 'rgb(168,120,84)';
      c.fillRect(x - 2, y - 2, 4, 4);
      c.fillStyle = 'rgb(112,122,78)';
      c.fillRect(x - 5, y, 3, 2);
      c.fillRect(x + 2, y + 1, 3, 2);
      c.fillRect(x, y + 3, 1, 6);
    }
  blotch(c, 24, 3);
  grain(c, 8);
});
def('floorboards', 1.6, (c, r) => {
  for (let i = 0; i < 8; i++) {
    const v = r.range(0.82, 1.12);
    c.fillStyle = rgb([150, 108, 68], v);
    c.fillRect(i * 16, 0, 16, TS);
    for (let k = 0; k < 14; k++) {
      c.fillStyle = rgb([122, 84, 50], v * r.range(0.8, 1.05));
      c.fillRect(i * 16 + r.range(1, 14), r() * TS, 1, r.range(10, 46));
    }
    c.fillStyle = 'rgb(66,46,30)';
    c.fillRect(i * 16, 0, 1, TS);
    c.fillRect(i * 16, r() * TS, 16, 1);
  }
  blotch(c, 22, 3);
  grain(c, 12);
});
def('lino', 1, (c, r) => {
  for (let j = 0; j < 4; j++)
    for (let i = 0; i < 4; i++) {
      c.fillStyle = (i + j) % 2 ? 'rgb(206,196,168)' : 'rgb(132,142,126)';
      c.fillRect(i * 32, j * 32, 32, 32);
    }
  blotch(c, 26, 3);
  grain(c, 12);
});
def('ceramic', 0.8, (c, r) => {
  fill(c, g(150));
  for (let j = 0; j < 4; j++)
    for (let i = 0; i < 4; i++) {
      c.fillStyle = g(r.range(214, 236));
      c.fillRect(i * 32 + 1, j * 32 + 1, 30, 30);
      c.fillStyle = g(248);
      c.fillRect(i * 32 + 4, j * 32 + 4, 8, 2);
    }
  grain(c, 6);
});
def('ceiling', 2, (c, r) => {
  fill(c, g(226));
  for (let i = 0; i < 4; i++) {
    c.fillStyle = g(180);
    c.fillRect(0, i * 32, TS, 1);
  }
  blotch(c, 22, 3, 2);
  grain(c, 10);
});

// ---- wood, cloth, metal
def('wood', 1, (c, r) => {
  px(c, (x, y) => {
    const n = tn(x * 0.25, y * 2, 8, 3, 5),
      s = Math.sin((x / TS) * 40 + n * 9) * 8;
    const v = 176 + s + (n - 0.5) * 60;
    return [v, v, v];
  });
  grain(c, 12);
});
def('bark', 1, (c, r) => {
  px(c, (x, y) => {
    const n = tn(x * 2, y * 0.5, 8, 4, 8);
    return mix([62, 48, 36], [126, 102, 78], n).map((k) => k + (hash2(x, y) - 0.5) * 22);
  });
});
def('birch', 1, (c, r) => {
  fill(c, 'rgb(206,200,186)');
  blotch(c, 30);
  for (let i = 0; i < 40; i++) {
    c.fillStyle = 'rgb(58,52,46)';
    c.fillRect(r() * TS, r() * TS, r.range(4, 22), r.range(1, 4));
  }
  grain(c, 14);
});
def('endgrain', 0.4, (c) =>
  px(c, (x, y) => {
    const d = Math.hypot(x - 60, y - 66) + tn(x, y, 5, 2) * 10,
      s = Math.sin(d * 0.75) * 12;
    return [186 + s, 146 + s, 96 + s * 0.8].map((k) => k + (hash2(x, y) - 0.5) * 12);
  }),
);
def('fabric', 0.6, (c) => {
  px(c, (x, y) => {
    const v = 200 + ((x + y) % 4 < 2 ? 10 : -12) + ((x - y + 256) % 8 < 1 ? -14 : 0) + (tn(x, y, 5, 3) - 0.5) * 34;
    return [v, v, v];
  });
  grain(c, 14);
});
def('tartan', 0.7, (c) => {
  px(c, (x, y) => {
    const a = x % 32,
      b = y % 32;
    let v = 196;
    if (a < 9) v -= 40;
    if (b < 9) v -= 40;
    if (a === 18 || b === 18) return [196, 160, 84];
    return [v, v, v];
  });
  grain(c, 16);
});
def('metal', 1, (c) => {
  px(c, (x, y) => {
    const v = 200 + (tn(x * 3, y * 0.3, 6, 3, 2) - 0.5) * 40;
    return [v, v, v];
  });
  grain(c, 10);
});
def('rust', 1, (c, r) => {
  px(c, (x, y) => {
    const n = tn(x, y, 6, 4, 13);
    return mix([84, 48, 30], [168, 98, 52], n).map((k) => k + (hash2(x, y) - 0.5) * 26);
  });
});
def('paint', 1.4, (c) => {
  px(c, (x, y) => {
    const v = 226 + (tn(x, y, 4, 3, 31) - 0.5) * 16;
    return [v, v, v];
  });
  grain(c, 7);
});
def('paintrust', 1.4, (c) => {
  px(c, (x, y) => {
    const v = 208 + (tn(x, y, 4, 3, 31) - 0.5) * 48;
    return [v, v, v];
  });
  grain(c, 12);
  px(c, (x, y, v) => {
    const n = tn(x, y, 9, 4, 91) * 0.8 + tn(x, y, 3, 2, 17) * 0.2 + (y > 96 ? (y - 96) / 260 : 0);
    return n > 0.655 ? mix([96, 54, 34], [172, 100, 54], hash2(x, y)) : n > 0.625 ? [112, 96, 80] : v;
  });
});
def('chrome', 1, (c) =>
  px(c, (x, y) => {
    const t = y / TS,
      v = t < 0.46 ? lerp(236, 186, t * 2.1) : lerp(92, 214, (t - 0.46) * 1.8);
    return [v, v, v + 0];
  }),
);
def('rubber', 0.5, (c) => {
  px(c, (x, y) => {
    const v = 48 + ((x % 16 < 2 ? -16 : 0) + (tn(x, y, 6, 2) - 0.5) * 16);
    return [v * 1.02, v, v * 0.97];
  });
  grain(c, 10);
});
def('plastic', 0.8, (c) => {
  fill(c, g(188));
  blotch(c, 16);
  grain(c, 26);
});
def('glassy', 1, (c) =>
  px(c, (x, y) => {
    const s = smooth(14, 0, Math.abs(((x + y * 1.4) % 110) - 40)) * 40;
    return [150 + s, 172 + s, 180 + s];
  }),
);

// ---- car details (fit 0..1 on their quad)
const disc = (c, x, y, r0, col) => {
  c.fillStyle = col;
  c.beginPath();
  c.arc(x, y, r0, 0, 7);
  c.fill();
};
def('rim', 1, (c, r) => {
  fill(c, 'rgb(34,33,32)');
  disc(c, 64, 64, 60, g(176));
  disc(c, 64, 64, 53, g(120));
  disc(c, 64, 64, 49, g(200));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * 6.283;
    disc(c, 64 + Math.cos(a) * 34, 64 + Math.sin(a) * 34, 6.5, 'rgb(30,29,28)');
  }
  disc(c, 64, 64, 15, g(230));
  disc(c, 64, 64, 9, g(150));
  blotch(c, 30);
});
def('alloy', 1, (c, r) => {
  fill(c, 'rgb(28,28,29)');
  disc(c, 64, 64, 60, g(210));
  disc(c, 64, 64, 53, 'rgb(34,34,36)');
  c.strokeStyle = g(214);
  c.lineWidth = 13;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * 6.283 - 1.57;
    c.beginPath();
    c.moveTo(64, 64);
    c.lineTo(64 + Math.cos(a) * 56, 64 + Math.sin(a) * 56);
    c.stroke();
  }
  disc(c, 64, 64, 14, g(225));
  disc(c, 64, 64, 6, g(120));
});
def('headlamp', 1, (c) => {
  fill(c, 'rgb(150,150,144)');
  disc(c, 64, 64, 62, 'rgb(212,208,194)');
  disc(c, 64, 64, 54, 'rgb(236,232,212)');
  c.strokeStyle = 'rgba(160,156,136,.8)';
  for (let i = 0; i < 9; i++) {
    c.beginPath();
    c.moveTo(14 + i * 12.5, 14);
    c.lineTo(14 + i * 12.5, 114);
    c.stroke();
  }
  disc(c, 64, 64, 12, 'rgb(255,250,226)');
});
def('headsq', 1, (c) => {
  fill(c, 'rgb(224,220,202)');
  c.strokeStyle = 'rgba(150,146,130,.8)';
  for (let i = 0; i < 14; i++) {
    c.beginPath();
    c.moveTo(i * 10, 0);
    c.lineTo(i * 10, 128);
    c.stroke();
  }
  c.fillStyle = 'rgb(252,248,226)';
  c.fillRect(40, 44, 48, 40);
  c.strokeStyle = 'rgb(70,70,68)';
  c.lineWidth = 6;
  c.strokeRect(2, 2, 124, 124);
});
def('taillamp', 1, (c) => {
  fill(c, 'rgb(158,28,24)');
  c.fillStyle = 'rgb(206,120,30)';
  c.fillRect(0, 0, 128, 36);
  c.fillStyle = 'rgb(226,220,206)';
  c.fillRect(0, 100, 128, 28);
  c.strokeStyle = 'rgba(60,8,8,.5)';
  for (let i = 0; i < 16; i++) {
    c.beginPath();
    c.moveTo(0, i * 8);
    c.lineTo(128, i * 8);
    c.stroke();
  }
});
def('grille', 1, (c) => {
  fill(c, 'rgb(22,22,23)');
  for (let i = 0; i < 10; i++) {
    c.fillStyle = g(150);
    c.fillRect(0, i * 13 + 2, 128, 4);
    c.fillStyle = g(90);
    c.fillRect(0, i * 13 + 6, 128, 2);
  }
  c.fillStyle = g(190);
  c.fillRect(0, 0, 128, 3);
  c.fillRect(0, 125, 128, 3);
});
def('engine', 0.7, (c, r) => {
  fill(c, 'rgb(74,72,70)');
  for (let i = 0; i < 6; i++) {
    c.fillStyle = rgb([96, 94, 90], r.range(0.8, 1.2));
    c.fillRect(8 + i * 20, 10, 14, 108);
  }
  blotch(c, 40, 5);
  speck(c, r, 120, 'rgba(44,32,22,.6)', 2, 7);
  grain(c, 20);
});
const dial = (c, max, step, red, unit) => {
  fill(c, 'rgb(20,20,21)');
  disc(c, 64, 64, 63, 'rgb(96,94,90)');
  disc(c, 64, 64, 60, 'rgb(12,12,13)');
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const at = (v) => 2.356 + (v / max) * 4.712;
  if (red) {
    c.strokeStyle = '#d8402a';
    c.lineWidth = 7;
    c.beginPath();
    c.arc(64, 64, 54, at(red), at(max));
    c.stroke();
  }
  for (let v = 0; v <= max + 0.01; v += step / 2) {
    const a = at(v),
      big = Math.round(v / (step / 2)) % 2 === 0;
    c.lineWidth = big ? 4 : 2;
    c.strokeStyle = '#f4eedb';
    c.beginPath();
    c.moveTo(64 + Math.cos(a) * 58, 64 + Math.sin(a) * 58);
    c.lineTo(64 + Math.cos(a) * (big ? 47 : 51), 64 + Math.sin(a) * (big ? 47 : 51));
    c.stroke();
    c.fillStyle = '#f4eedb';
    c.font = `bold ${max > 100 ? 15 : 18}px sans-serif`;
    const r = max > 100 ? 33 : 36;
    if (big) c.fillText(String(Math.round(v)), 64 + Math.cos(a) * r, 64 + Math.sin(a) * r);
  }
  c.font = 'bold 12px sans-serif';
  c.fillStyle = '#c9c2ae';
  c.fillText(unit, 64, 106);
};
def('speedo', 1, (c) => dial(c, 180, 30, 0, 'km/h'));
def('speedo2', 1, (c) => dial(c, 240, 40, 0, 'km/h'));
for (const red of [4700, 5000, 5600, 5700, 6200, 7200])
  def('tacho' + red, 1, (c) => dial(c, 8, 1, red / 1000, 'x1000'));
def('fuelg', 1, (c) => {
  fill(c, 'rgb(20,20,21)');
  disc(c, 64, 64, 63, 'rgb(96,94,90)');
  disc(c, 64, 64, 59, 'rgb(12,12,13)');
  c.fillStyle = '#f4eedb';
  c.font = 'bold 34px sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('E', 30, 84);
  c.fillText('F', 98, 84);
  for (let i = 0; i <= 4; i++) {
    const a = 3.5 + (i / 4) * 2.42;
    c.lineWidth = i % 2 ? 5 : 8;
    c.strokeStyle = i ? '#f4eedb' : '#d8402a';
    c.beginPath();
    c.moveTo(64 + Math.cos(a) * 56, 64 + Math.sin(a) * 56);
    c.lineTo(64 + Math.cos(a) * 40, 64 + Math.sin(a) * 40);
    c.stroke();
  }
});

// ---- goods and household
def('cardboard', 0.8, (c, r) => {
  fill(c, 'rgb(178,140,96)');
  blotch(c, 26, 4);
  c.fillStyle = 'rgb(202,176,128)';
  c.fillRect(54, 0, 20, TS);
  c.fillStyle = 'rgba(110,80,50,.5)';
  c.fillRect(0, 0, TS, 2);
  c.fillRect(0, 126, TS, 2);
  c.fillRect(0, 0, 2, TS);
  grain(c, 14);
  c.fillStyle = 'rgb(226,220,204)';
  c.fillRect(10, 78, 34, 24);
  c.fillStyle = 'rgb(60,54,48)';
  for (let i = 0; i < 4; i++) c.fillRect(13, 82 + i * 5, r.range(14, 28), 2);
});
def('crate', 0.8, (c, r) => {
  fill(c, 'rgb(70,50,32)');
  for (let i = 0; i < 5; i++) {
    c.fillStyle = rgb([172, 132, 84], r.range(0.8, 1.1));
    c.fillRect(0, i * 26 + 1, TS, 22);
  }
  c.fillStyle = 'rgb(150,112,70)';
  c.fillRect(0, 0, 14, TS);
  c.fillRect(114, 0, 14, TS);
  blotch(c, 26, 5);
  grain(c, 18);
});
def('goods', 1.2, (c, r) => {
  fill(c, 'rgb(40,34,28)');
  const cols = [
    [186, 62, 44],
    [212, 164, 62],
    [72, 104, 122],
    [226, 214, 184],
    [86, 112, 70],
    [150, 92, 60],
    [120, 60, 72],
  ];
  for (let j = 0; j < 4; j++) {
    let x = 1;
    while (x < 124) {
      const w = r.range(9, 22),
        h = r.range(16, 26),
        col = r.pick(cols);
      c.fillStyle = rgb(col);
      c.fillRect(x, j * 32 + 30 - h, w - 1, h);
      c.fillStyle = rgb(col, 1.3);
      c.fillRect(x + 2, j * 32 + 34 - h, w - 5, 5);
      x += w;
    }
    c.fillStyle = 'rgb(140,110,74)';
    c.fillRect(0, j * 32 + 29, TS, 3);
  }
  grain(c, 14);
});
def('books', 0.9, (c, r) => {
  fill(c, 'rgb(34,26,20)');
  const cols = [
    [122, 44, 38],
    [60, 82, 70],
    [178, 146, 84],
    [54, 66, 98],
    [206, 190, 154],
    [96, 60, 40],
  ];
  for (let j = 0; j < 4; j++) {
    let x = 0;
    while (x < 126) {
      const w = r.range(4, 10),
        h = r.range(20, 28),
        col = r.pick(cols);
      c.fillStyle = rgb(col);
      c.fillRect(x, j * 32 + 31 - h, w - 1, h);
      c.fillStyle = 'rgba(230,210,150,.6)';
      c.fillRect(x + 1, j * 32 + 36 - h, w - 3, 2);
      x += w;
    }
  }
  grain(c, 12);
});
def('hedge', 1.4, (c, r) => {
  natural(
    [
      [40, 54, 24],
      [62, 80, 34],
      [86, 104, 46],
    ],
    9,
    40,
  )(c);
  speck(
    c,
    r,
    500,
    () =>
      rgb(
        r.pick([
          [104, 124, 56],
          [38, 50, 22],
          [74, 92, 38],
        ]),
      ),
    1,
    4,
  );
});
def('petals', 0.7, (c, r) => {
  natural(
    [
      [46, 62, 26],
      [74, 92, 40],
    ],
    8,
    36,
  )(c);
  for (let i = 0; i < 70; i++) {
    const v = r.range(200, 250),
      x = r() * TS,
      y = r() * TS;
    c.fillStyle = g(v);
    c.fillRect(x, y, 6, 6);
    c.fillStyle = 'rgb(226,180,60)';
    c.fillRect(x + 2, y + 2, 2, 2);
  }
});
def('hay', 1, (c, r) => {
  fill(c, 'rgb(188,160,92)');
  for (let i = 0; i < 900; i++) {
    c.fillStyle = rgb([200, 172, 100], r.range(0.65, 1.15));
    c.fillRect(r() * TS, r() * TS, r.range(3, 14), 1);
  }
});
def('tv', 1, (c) => {
  px(c, (x, y) => {
    const v = y % 4 < 2 ? 1 : 0.8,
      n = tn(x, y, 4, 2, 8);
    const b = Math.floor(x / 18.3) % 7,
      cols = [
        [190, 190, 180],
        [190, 180, 60],
        [60, 170, 170],
        [60, 160, 70],
        [170, 70, 160],
        [170, 60, 50],
        [60, 70, 160],
      ];
    return cols[b].map((k) => k * v * (0.75 + n * 0.4));
  });
});
def('stove', 1, (c) => {
  fill(c, 'rgb(40,39,38)');
  for (const [x, y, q] of [
    [34, 34, 22],
    [94, 34, 16],
    [34, 94, 16],
    [94, 94, 22],
  ]) {
    disc(c, x, y, q, 'rgb(70,66,62)');
    disc(c, x, y, q - 5, 'rgb(44,42,40)');
    disc(c, x, y, q - 9, 'rgb(66,60,56)');
  }
});
def('radio', 1, (c) => {
  fill(c, 'rgb(104,68,42)');
  c.fillStyle = 'rgb(176,150,104)';
  c.fillRect(8, 16, 66, 96);
  for (let i = 0; i < 12; i++) {
    c.fillStyle = 'rgb(128,104,68)';
    c.fillRect(8, 20 + i * 8, 66, 2);
  }
  c.fillStyle = 'rgb(232,214,160)';
  c.fillRect(82, 20, 38, 30);
  c.fillStyle = 'rgb(170,50,36)';
  c.fillRect(98, 20, 2, 30);
  disc(c, 92, 84, 11, 'rgb(60,44,32)');
  disc(c, 114, 84, 8, 'rgb(60,44,32)');
  grain(c, 14);
});
def('picture', 1, (c, r) => {
  px(c, (x, y) => {
    const h = 66 + Math.sin(x * 0.06) * 12 + Math.sin(x * 0.17) * 5;
    if (y < h) return mix([232, 190, 128], [150, 168, 172], y / h);
    return mix([112, 116, 62], [62, 74, 44], (y - h) / 60);
  });
  disc(c, 92, 40, 10, 'rgb(250,226,160)');
  c.fillStyle = 'rgb(150,60,44)';
  c.fillRect(30, 62, 20, 14);
  c.strokeStyle = 'rgb(96,66,38)';
  c.lineWidth = 12;
  c.strokeRect(3, 3, 122, 122);
  grain(c, 16);
});
def('rug', 1, (c) => {
  px(c, (x, y) => {
    const e = Math.min(x, y, 127 - x, 127 - y),
      d = Math.abs(x - 64) + Math.abs(y - 64);
    let v =
      e < 6
        ? [196, 170, 118]
        : e < 14
          ? [84, 34, 30]
          : d % 26 < 7
            ? [190, 148, 84]
            : d % 26 < 13
              ? [54, 66, 74]
              : [136, 48, 40];
    const q = (hash2(x, y) - 0.5) * 30;
    return v.map((k) => k + q);
  });
});
def('fishskin', 0.4, (c, r) => {
  px(c, (x, y) => {
    const s = (x + (Math.floor(y / 6) % 2) * 4) % 8 < 2 || y % 6 < 1 ? -26 : 0,
      t = y / TS;
    const v = lerp(120, 226, t) + s;
    return [v, v, v];
  });
});
def('face', 1, (c) => {
  fill(c, g(228));
  c.fillStyle = 'rgb(250,248,240)';
  c.fillRect(30, 50, 22, 13);
  c.fillRect(76, 50, 22, 13);
  c.fillStyle = 'rgb(48,38,32)';
  c.fillRect(38, 51, 9, 12);
  c.fillRect(82, 51, 9, 12);
  c.fillStyle = 'rgb(84,58,40)';
  c.fillRect(28, 40, 26, 6);
  c.fillRect(74, 40, 26, 6);
  c.fillStyle = g(190);
  c.fillRect(56, 56, 16, 24);
  c.fillStyle = 'rgb(150,78,66)';
  c.fillRect(44, 92, 40, 6);
  c.fillStyle = g(200);
  c.fillRect(20, 104, 88, 6);
  blotch(c, 14);
  grain(c, 8);
});
def('denim', 0.5, (c) => {
  px(c, (x, y) => {
    const v = 190 + ((x + y) % 3 ? 0 : 22) + (tn(x, y, 4, 3) - 0.5) * 40;
    return [v, v, v];
  });
  grain(c, 14);
});
def('hazard', 0.6, (c) => {
  px(c, (x, y) => ((x + y) % 64 < 32 ? [206, 166, 44] : [40, 38, 36]).map((k) => k + (hash2(x, y) - 0.5) * 24));
});
def('chain', 1, (c) => {
  fill(c, 'rgb(90,94,88)');
});
def('coal', 0.5, (c, r) => {
  fill(c, 'rgb(34,30,28)');
  speck(
    c,
    r,
    160,
    () =>
      rgb(
        r.pick([
          [70, 62, 58],
          [180, 70, 30],
          [226, 120, 40],
          [40, 36, 34],
        ]),
      ),
    3,
    10,
  );
});
def('bottle', 0.5, (c) => {
  fill(c, 'rgb(150,70,40)');
});

// ---- foliage, with real alpha
const clear = (c) => c.clearRect(0, 0, TS, TS);
const dab = (c, r, x, y, s, cols) => {
  c.fillStyle = rgb(r.pick(cols), r.range(0.8, 1.15));
  c.save();
  c.translate(x, y);
  c.rotate(r() * 6.28);
  c.fillRect(-s / 2, -s / 4, s, s / 2);
  c.restore();
};
const GREENS = [
    [58, 78, 40],
    [74, 94, 46],
    [46, 64, 34],
    [88, 106, 52],
  ],
  BIRCHG = [
    [120, 132, 58],
    [142, 148, 66],
    [98, 116, 48],
    [166, 158, 72],
  ];
leaf('needles', (c, r) => {
  clear(c);
  for (let i = 0; i < 1500; i++) {
    const y = r() ** 0.8 * TS,
      w = 1 - (y / TS) * 0.25;
    if (r() < 0.1) continue;
    const edge = 18 * Math.abs(Math.sin(r() * 6 * 3));
    if (y > TS - 6 - edge * 0.7) continue;
    dab(c, r, 64 + (r() - 0.5) * TS * w, y, r.range(6, 13), GREENS);
  }
});
leaf('leaves', (c, r) => {
  clear(c);
  for (let i = 0; i < 560; i++) {
    const a = r() * 6.28,
      d = Math.sqrt(r()) * 58 * (0.8 + 0.2 * Math.sin(a * 5));
    dab(c, r, 64 + Math.cos(a) * d, 64 + Math.sin(a) * d, r.range(6, 13), BIRCHG);
  }
});
leaf('bush', (c, r) => {
  clear(c);
  for (let i = 0; i < 700; i++) {
    const a = r() * 3.14,
      d = Math.sqrt(r()) * 60 * (0.8 + 0.2 * Math.sin(a * 7));
    dab(c, r, 64 + Math.cos(a) * d, 126 - Math.sin(a) * d * 1.6, r.range(6, 12), [...GREENS, [104, 112, 50]]);
  }
});
leaf('tuft', (c, r) => {
  clear(c);
  for (let i = 0; i < 46; i++) {
    const x = r.range(14, 114),
      h = r.range(44, 122),
      bend = r.range(-16, 16);
    c.strokeStyle = rgb(
      r.pick([
        [118, 128, 56],
        [136, 140, 66],
        [98, 112, 44],
        [160, 152, 82],
      ]),
      r.range(0.85, 1.1),
    );
    c.lineWidth = r.range(2, 4.5);
    c.beginPath();
    c.moveTo(x, TS);
    c.quadraticCurveTo(x, TS - h * 0.6, x + bend, TS - h);
    c.stroke();
  }
});
leaf('tall', (c, r) => {
  clear(c);
  for (let i = 0; i < 60; i++) {
    const x = r.range(6, 122),
      h = r.range(70, 126),
      bend = r.range(-22, 22);
    c.strokeStyle = rgb(
      r.pick([
        [132, 146, 62],
        [112, 130, 52],
        [170, 160, 92],
        [150, 154, 74],
      ]),
      r.range(0.85, 1.1),
    );
    c.lineWidth = r.range(2, 4);
    c.beginPath();
    c.moveTo(x, TS);
    c.quadraticCurveTo(x, TS - h * 0.6, x + bend, TS - h);
    c.stroke();
    if (r() > 0.6) {
      c.fillStyle = 'rgb(188,170,104)';
      c.fillRect(x + bend - 2, TS - h, 4, 12);
    }
  }
});
leaf('flowers', (c, r) => {
  clear(c);
  for (let i = 0; i < 26; i++) {
    const x = r.range(12, 116),
      h = r.range(40, 112);
    c.strokeStyle = rgb([104, 122, 50]);
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(x, TS);
    c.lineTo(x + r.range(-8, 8), TS - h);
    c.stroke();
    c.fillStyle = rgb(
      r.pick([
        [236, 228, 206],
        [220, 176, 60],
        [168, 110, 170],
        [226, 228, 236],
      ]),
    );
    c.fillRect(x - 5, TS - h - 5, 10, 9);
  }
});
leaf('reeds', (c, r) => {
  clear(c);
  for (let i = 0; i < 30; i++) {
    const x = r.range(6, 122),
      h = r.range(80, 126);
    c.strokeStyle = rgb(
      r.pick([
        [140, 138, 74],
        [118, 126, 60],
        [166, 152, 90],
      ]),
    );
    c.lineWidth = r.range(2, 4);
    c.beginPath();
    c.moveTo(x, TS);
    c.lineTo(x + r.range(-10, 10), TS - h);
    c.stroke();
    if (r() > 0.5) {
      c.fillStyle = 'rgb(104,70,44)';
      c.fillRect(x - 3, TS - h, 6, 20);
    }
  }
});
leaf('farspruce', (c, r) => {
  clear(c);
  c.fillStyle = 'rgb(84,64,46)';
  c.fillRect(61, 104, 6, 24);
  for (let i = 0; i < 1700; i++) {
    const y = 4 + r() * 112,
      tier = (y % 18) / 18,
      w = (y / 116) * 40 * (0.72 + tier * 0.42);
    dab(c, r, 64 + (r() * 2 - 1) * w, y, r.range(4, 9), GREENS);
  }
});
leaf('farbirch', (c, r) => {
  clear(c);
  c.fillStyle = 'rgb(198,190,176)';
  c.fillRect(61, 60, 5, 68);
  for (let i = 0; i < 900; i++) {
    const a = r() * 6.28,
      d = Math.sqrt(r());
    dab(
      c,
      r,
      64 + Math.cos(a) * d * 40 * (0.85 + 0.2 * Math.sin(a * 4)),
      48 + Math.sin(a) * d * 45,
      r.range(5, 11),
      BIRCHG,
    );
  }
});
leaf('farpine', (c, r) => {
  clear(c);
  c.fillStyle = 'rgb(140,92,62)';
  c.fillRect(61, 34, 6, 94);
  for (const [x, y, w] of [
    [64, 20, 26],
    [50, 36, 22],
    [80, 40, 24],
    [62, 50, 20],
  ])
    for (let i = 0; i < 240; i++) {
      const a = r() * 6.28,
        d = Math.sqrt(r());
      dab(c, r, x + Math.cos(a) * d * w, y + Math.sin(a) * d * w * 0.55, r.range(4, 9), GREENS);
    }
});
leaf('pineclump', (c, r) => {
  clear(c);
  for (let i = 0; i < 620; i++) {
    const a = r() * 6.28,
      d = Math.sqrt(r()) * 58 * (0.75 + 0.25 * Math.sin(a * 7));
    dab(c, r, 64 + Math.cos(a) * d, 64 + Math.sin(a) * d * 0.8, r.range(7, 14), GREENS);
  }
});

leaf('tbark', (c, r) => {
  px(c, (x, y) => {
    const n = tn(x * 2, y * 0.5, 8, 4, 8);
    return [...mix([70, 54, 40], [128, 104, 80], n).map((k) => k + (hash2(x, y) - 0.5) * 22), 255];
  });
});
leaf('tbirch', (c, r) => {
  fill(c, 'rgb(206,200,186)');
  for (let i = 0; i < 46; i++) {
    c.fillStyle = 'rgb(58,52,46)';
    c.fillRect(r() * TS, r() * TS, r.range(8, 40), r.range(1, 4));
  }
});
leaf('tpine', (c, r) => {
  px(c, (x, y) => {
    const n = tn(x * 2, y * 0.7, 8, 3, 18),
      t = y / TS;
    return [
      ...mix(mix([168, 104, 64], [190, 128, 84], n), mix([80, 60, 44], [120, 94, 72], n), smooth(0.3, 0.8, t)),
      255,
    ];
  });
});
function bake(list, foliage) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = TS;
  const c = cv.getContext('2d', { willReadFrequently: true });
  const data = new Uint8Array(TS * TS * 4 * list.length);
  list.forEach((d, i) => {
    c.globalAlpha = 1;
    c.lineWidth = 1;
    c.clearRect(0, 0, TS, TS);
    d.paint(c, rng(1000 + i * 77));
    const im = c.getImageData(0, 0, TS, TS).data,
      o = i * TS * TS * 4;
    if (foliage) {
      // bleed colour into transparent texels so mipmaps have no dark fringe
      let r = 0,
        gg = 0,
        b = 0,
        n = 0;
      for (let k = 0; k < im.length; k += 4)
        if (im[k + 3] > 128) {
          r += im[k];
          gg += im[k + 1];
          b += im[k + 2];
          n++;
        }
      r /= n || 1;
      gg /= n || 1;
      b /= n || 1;
      for (let k = 0; k < im.length; k += 4) {
        const a = im[k + 3] > 110;
        data[o + k] = a ? im[k] : r;
        data[o + k + 1] = a ? im[k + 1] : gg;
        data[o + k + 2] = a ? im[k + 2] : b;
        data[o + k + 3] = a ? 255 : 0;
      }
    } else
      for (let k = 0; k < im.length; k += 4) {
        const mx = Math.max(im[k], im[k + 1], im[k + 2]),
          mn = Math.min(im[k], im[k + 1], im[k + 2]);
        data[o + k] = im[k];
        data[o + k + 1] = im[k + 1];
        data[o + k + 2] = im[k + 2];
        data[o + k + 3] = mx - mn < 7 ? 255 : 0;
      }
  });
  const t = new THREE.DataArrayTexture(data, TS, TS, list.length);
  t.format = THREE.RGBAFormat;
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = foliage ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
export const makeTextures = () => ({ main: bake(defs, false), leaf: bake(leafDefs, true) });

// ---- signs: one 1024 canvas packed with hand-painted boards
export class SignSheet {
  constructor(size = 1536) {
    this.size = size;
    this.cv = document.createElement('canvas');
    this.cv.width = this.cv.height = size;
    this.c = this.cv.getContext('2d');
    this.c.fillStyle = '#ddd';
    this.c.fillRect(0, 0, size, size);
    this.x = 0;
    this.y = 0;
    this.row = 0;
    this.map = new Map();
    this.r = rng(5);
    this.tex = new THREE.CanvasTexture(this.cv);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.magFilter = THREE.NearestFilter;
    this.tex.anisotropy = 4;
    this.tex.flipY = false;
  }
  /** Returns [u0,v0,u1,v1]. style: {w,h,bg,fg,font,border,sub} */
  add(text, st = {}) {
    const key = text + JSON.stringify(st);
    if (this.map.has(key)) return this.map.get(key);
    const w = st.w ?? 256,
      h = st.h ?? 48;
    if (this.x + w > this.size) {
      this.x = 0;
      this.y += this.row;
      this.row = 0;
    }
    if (this.y + h > this.size) {
      console.warn('sign sheet full');
      return [0, 0, 0.1, 0.1];
    }
    const c = this.c,
      x = this.x,
      y = this.y,
      r = this.r;
    c.save();
    c.beginPath();
    c.rect(x, y, w, h);
    c.clip();
    c.fillStyle = st.bg ?? '#e6dcc0';
    c.fillRect(x, y, w, h);
    for (let i = 0; i < (w * h) / 60; i++) {
      c.fillStyle = `rgba(${r() > 0.5 ? '255,250,230' : '40,30,20'},${r() * 0.12})`;
      c.fillRect(x + r() * w, y + r() * h, r.range(1, 9), r.range(1, 3));
    }
    if (st.draw) st.draw(c, x, y, w, h);
    else {
      if (st.border !== null) {
        c.strokeStyle = st.border ?? st.fg ?? '#3a2c20';
        c.lineWidth = 3;
        c.strokeRect(x + 4, y + 4, w - 8, h - 8);
      }
      c.fillStyle = st.fg ?? '#3a2c20';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      const lines = String(text).split('\n');
      let fs = st.size ?? Math.floor(((h - 14) / lines.length) * 0.86);
      const face = st.font ?? '"Trebuchet MS", "Segoe UI", sans-serif';
      c.font = `bold ${fs}px ${face}`;
      const mw = Math.max(...lines.map((l) => c.measureText(l).width));
      if (mw > w - 22) {
        fs = Math.floor((fs * (w - 22)) / mw);
        c.font = `bold ${fs}px ${face}`;
      }
      lines.forEach((l, i) => {
        const ly = y + h / 2 + (i - (lines.length - 1) / 2) * fs * 1.08;
        if (st.shadow !== null) {
          c.save();
          c.fillStyle = st.shadow ?? 'rgba(0,0,0,.18)';
          c.fillText(l, x + w / 2 + 2, ly + 3);
          c.restore();
        }
        c.fillText(l, x + w / 2, ly + 1);
      });
      for (let i = 0; i < (w * h) / 220; i++) {
        c.fillStyle = st.bg ?? '#e6dcc0';
        c.globalAlpha = 0.35;
        c.fillRect(x + r() * w, y + r() * h, r.range(1, 5), 1);
      }
      c.globalAlpha = 1;
    }
    c.restore();
    this.x += w;
    this.row = Math.max(this.row, h);
    this.tex.needsUpdate = true;
    const S = this.size,
      uv = [x / S, y / S, (x + w) / S, (y + h) / S];
    uv.aspect = w / h;
    this.map.set(key, uv);
    return uv;
  }
}
