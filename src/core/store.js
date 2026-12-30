// localStorage that never throws, saves, settings and identity.
export const get = (k, d = null) => {
  try {
    const v = localStorage.getItem('potholm.' + k);
    return v === null ? d : JSON.parse(v);
  } catch {
    return d;
  }
};
export const set = (k, v) => {
  try {
    localStorage.setItem('potholm.' + k, JSON.stringify(v));
    return true;
  } catch {
    return false;
  }
};
export const del = (k) => {
  try {
    localStorage.removeItem('potholm.' + k);
  } catch {
    /* private mode */
  }
};
const rid = (n) =>
  Array.from(crypto.getRandomValues(new Uint8Array(n)), (v) => v.toString(36).padStart(2, '0'))
    .join('')
    .slice(0, n);
const NAMES = ['Rusty', 'Olo', 'Mette', 'Biscuit', 'Tarmo', 'Pike', 'Juni', 'Knut', 'Pepper', 'Sorrel', 'Barge', 'Vim'];
export function identity() {
  let me = get('me');
  if (!me?.pid) {
    me = {
      pid: rid(10),
      key: rid(16),
      name: NAMES[Math.floor(Math.random() * NAMES.length)],
      color: Math.floor(Math.random() * 12),
    };
    set('me', me);
  }
  return me;
}
export const saveIdentity = (me) => set('me', me);
export const DEFAULTS = {
  quality: 'medium',
  scale: 1,
  autoscale: true,
  crunch: 1,
  fov: 74,
  sens: 1,
  volume: 0.8,
  music: 0.6,
  mirrors: true,
  bob: 1,
  invert: false,
  keys: {},
  hints: true,
};
export const settings = { ...DEFAULTS, ...get('settings', {}) };
export const saveSettings = () => set('settings', settings);
export const SAVE_KEY = 'save.main';
export const loadSave = () => get(SAVE_KEY);
export const writeSave = (o) => set(SAVE_KEY, o);
export const wipeSave = () => del(SAVE_KEY);
