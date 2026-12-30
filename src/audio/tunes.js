// Three small original tunes for the radio, written as note patterns and rendered once with an offline context.
// Pitches are semitones above the key; '.' is a rest, '-' holds.
const P = (s) => s.trim().split(/\s+/);
export const TUNES = [
  {
    name: 'Gravel Waltz',
    bpm: 156,
    beats: 3,
    key: 50,
    wave: 'reed', // slow-spinning accordion waltz
    chords: [
      [0, 4, 7],
      [0, 4, 7],
      [5, 9, 12],
      [0, 4, 7],
      [7, 11, 14],
      [7, 11, 14],
      [0, 4, 7],
      [7, 11, 14],
      [0, 4, 7],
      [9, 12, 16],
      [5, 9, 12],
      [2, 5, 9],
      [7, 11, 14],
      [7, 11, 14],
      [0, 4, 7],
      [0, 4, 7],
    ],
    lead: P(
      '12 - 16 19 - - 21 - 17 16 - - 14 - 11 14 - 17 16 - - 14 . 11 12 - 16 21 - 19 17 - 21 17 - 14 19 - 18 19 - 23 24 - - 24 - .',
    ),
  },
  {
    name: 'Halfway Disco',
    bpm: 118,
    beats: 4,
    key: 45,
    wave: 'square',
    drums: true,
    chords: [
      [0, 3, 7],
      [0, 3, 7],
      [8, 12, 15],
      [10, 14, 17],
      [0, 3, 7],
      [5, 8, 12],
      [8, 12, 15],
      [7, 11, 14],
    ],
    half: true,
    lead: P(
      '24 . 24 27 . 26 24 . 22 . 24 . 19 - . . 20 . 20 24 . 22 20 . 22 . 26 . 29 - 27 26 24 . 24 27 . 31 29 . 27 . 29 . 24 - . . 20 . 24 27 . 26 24 . 23 . 26 . 31 - - .',
    ),
  },
  {
    name: 'Long Way Home',
    bpm: 84,
    beats: 4,
    key: 52,
    wave: 'pluck',
    drums: 'brush',
    chords: [
      [0, 4, 7],
      [9, 12, 16],
      [5, 9, 12],
      [7, 11, 14],
      [0, 4, 7],
      [4, 7, 11],
      [5, 9, 12],
      [7, 11, 14],
    ],
    half: true,
    lead: P(
      '16 - - 19 . 16 14 12 12 - - . 9 . 12 14 17 - - 16 . 14 12 14 14 - - - . . 11 14 16 - - 19 . 24 23 19 19 - - . 16 . 19 23 21 - 19 17 . 16 14 12 14 - 11 - 12 - - .',
    ),
  },
];
export async function renderTune(t) {
  const SR = 22050,
    spb = 60 / t.bpm,
    step = t.half ? spb / 2 : spb,
    len = t.chords.length * t.beats * spb,
    OC = window.OfflineAudioContext ?? window.webkitOfflineAudioContext,
    c = new OC(1, Math.floor(len * SR), SR),
    out = c.createDynamicsCompressor();
  out.threshold.value = -14;
  out.connect(c.destination);
  const hz = (n) => 440 * 2 ** ((n - 69) / 12);
  const note = (wave, n, at, dur, vol) => {
    const g = c.createGain(),
      f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 2400;
    g.connect(f).connect(out);
    const os =
      wave === 'reed'
        ? [
            ['sawtooth', 0.997, 0.5],
            ['sawtooth', 1.004, 0.5],
            ['square', 2, 0.14],
          ]
        : wave === 'square'
          ? [
              ['square', 1, 0.5],
              ['square', 1.006, 0.35],
            ]
          : wave === 'bass'
            ? [
                ['triangle', 1, 1],
                ['sine', 1, 0.6],
              ]
            : wave === 'pad'
              ? [
                  ['sawtooth', 0.996, 0.4],
                  ['triangle', 1.003, 0.6],
                ]
              : [
                  ['triangle', 1, 0.9],
                  ['sawtooth', 1.002, 0.18],
                ];
    const pl = wave === 'pluck' || wave === 'bass';
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vol, at + (pl ? 0.006 : 0.03));
    if (pl) g.gain.exponentialRampToValueAtTime(vol * 0.12, at + dur);
    g.gain.setTargetAtTime(0, at + dur * 0.92, 0.03);
    if (pl) {
      f.frequency.setValueAtTime(3400, at);
      f.frequency.exponentialRampToValueAtTime(700, at + dur);
    }
    for (const [w, m, v] of os) {
      const o = c.createOscillator(),
        og = c.createGain();
      o.type = w;
      o.frequency.value = hz(n) * m;
      if (wave === 'pluck' || wave === 'reed') {
        const l = c.createOscillator(),
          lg = c.createGain();
        l.frequency.value = 5.4;
        lg.gain.value = hz(n) * 0.005;
        l.connect(lg).connect(o.frequency);
        l.start(at);
        l.stop(at + dur + 0.2);
      }
      og.gain.value = v;
      o.connect(og).connect(g);
      o.start(at);
      o.stop(at + dur + 0.2);
    }
  };
  const nb = c.createBuffer(1, SR, SR),
    nd = nb.getChannelData(0);
  let sd = 7;
  for (let i = 0; i < SR; i++) {
    sd = (sd * 16807) % 2147483647;
    nd[i] = (sd / 2147483647) * 2 - 1;
  }
  const hit = (at, f, q, d, v) => {
    const s = c.createBufferSource(),
      b = c.createBiquadFilter(),
      g = c.createGain();
    s.buffer = nb;
    b.type = 'bandpass';
    b.frequency.value = f;
    b.Q.value = q;
    g.gain.setValueAtTime(v, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + d);
    s.connect(b).connect(g).connect(out);
    s.start(at, 0.1);
    s.stop(at + d);
  };
  const kick = (at) => {
    const o = c.createOscillator(),
      g = c.createGain();
    o.frequency.setValueAtTime(150, at);
    o.frequency.exponentialRampToValueAtTime(44, at + 0.12);
    g.gain.setValueAtTime(0.7, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + 0.2);
    o.connect(g).connect(out);
    o.start(at);
    o.stop(at + 0.22);
  };
  t.chords.forEach((ch, bar) => {
    const b0 = bar * t.beats * spb;
    for (let b = 0; b < t.beats; b++) {
      const at = b0 + b * spb;
      if (t.beats === 3) {
        if (b === 0) note('bass', t.key - 12 + ch[bar % 2 ? 2 : 0], at, spb * 0.9, 0.34);
        else for (const n of ch) note('reed', t.key + n, at, spb * 0.35, 0.05);
      } else if (t.drums === true) {
        kick(at);
        hit(at + spb / 2, 7000, 0.8, 0.05, 0.16);
        if (b % 2) hit(at, 1700, 0.7, 0.13, 0.3);
        note('bass', t.key - 12 + ch[0], at, spb * 0.4, 0.3);
        note('bass', t.key + ch[0], at + spb / 2, spb * 0.4, 0.22);
        if (b === 0) for (const n of ch) note('pad', t.key + 12 + n, at, spb * 3.8, 0.035);
      } else {
        if (b === 0 || b === 2) note('bass', t.key - 12 + ch[b ? 2 : 0], at, spb * 1.6, 0.3);
        hit(at, 5200, 0.5, 0.1, b % 2 ? 0.12 : 0.05);
        hit(at + spb * 0.66, 6000, 0.5, 0.06, 0.05);
        ch.forEach((n, i) => note('pluck', t.key + n, at + i * 0.02 + (b % 2 ? 0 : spb / 2), spb * 0.8, 0.06));
      }
    }
  });
  for (let i = 0; i < t.lead.length; i++) {
    const v = t.lead[i];
    if (v === '.' || v === '-') continue;
    let n = 1;
    while (t.lead[i + n] === '-') n++;
    note(t.wave, t.key + +v, i * step, n * step * 0.96, t.wave === 'square' ? 0.07 : 0.15);
  }
  return c.startRendering();
}
