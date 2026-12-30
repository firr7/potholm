// Keyboard and mouse. Actions are named, keys are rebindable, nothing uses Ctrl (Ctrl+W closes the tab).
import { settings } from './store.js';
export const ACTIONS = {
  fwd: ['KeyW', 'Walk forward / throttle'],
  back: ['KeyS', 'Walk back / brake'],
  left: ['KeyA', 'Left'],
  right: ['KeyD', 'Right'],
  jump: ['Space', 'Jump / handbrake'],
  run: ['ShiftLeft', 'Run'],
  crouch: ['KeyC', 'Crouch'],
  use: ['Mouse0', 'Interact / use tool'],
  alt: ['Mouse2', 'Throw / cancel'],
  enter: ['KeyF', 'Get in / get out'],
  up: ['KeyE', 'Shift up / pocket the held tool'],
  down: ['KeyQ', 'Shift down'],
  ignition: ['KeyI', 'Hold to start engine, tap to stop'],
  lights: ['KeyL', 'Headlights / torch'],
  horn: ['KeyH', 'Horn'],
  radio: ['KeyN', 'Car radio'],
  drop: ['KeyG', 'Put down'],
  rotate: ['KeyR', 'Rotate held thing'],
  decorate: ['KeyB', 'Decorate mode at home'],
  pack: ['KeyX', 'Decorate: pack into a box'],
  sell: ['KeyV', 'Decorate: sell'],
  recover: ['KeyK', 'Flip or recover car'],
  map: ['Tab', 'Map and jobs'],
  chat: ['KeyT', 'Chat'],
  people: ['KeyP', 'Party, money and keys'],
};
export const keyOf = (a) => settings.keys[a] ?? ACTIONS[a][0];
export const keyName = (a) => {
  const k = a in ACTIONS ? keyOf(a) : a;
  return (
    {
      Mouse0: 'Click',
      Mouse1: 'Middle',
      Mouse2: 'Right click',
      Space: 'Space',
      ShiftLeft: 'Shift',
      ShiftRight: 'R Shift',
    }[k] ?? k.replace(/^Key|^Digit/, '').replace('Arrow', '')
  );
};
export class Input {
  constructor(el) {
    this.el = el;
    this.down = new Set();
    this.hit = new Set();
    this.rel = new Set();
    this.dx = 0;
    this.dy = 0;
    this.wheel = 0;
    this.locked = false;
    this.enabled = false;
    this.capture = null;
    this.onKey = null;
    const map = (c) => {
      const r = [];
      for (const a in ACTIONS) if (keyOf(a) === c) r.push(a);
      return r;
    };
    const press = (c, e) => {
      if (this.capture) {
        e.preventDefault();
        const f = this.capture;
        this.capture = null;
        f(c);
        return;
      }
      if (this.onKey?.(c, e)) {
        e.preventDefault();
        return;
      }
      if (!this.enabled) return;
      if (c === 'Tab' || c === 'Space' || c.startsWith('Arrow') || c === 'Slash' || c === 'Quote') e.preventDefault();
      if (/^Digit[1-8]$/.test(c)) this.digit = +c[5];
      for (const a of map(c)) {
        if (!this.down.has(a)) this.hit.add(a);
        this.down.add(a);
      }
    };
    const release = (c) => {
      for (const a of map(c)) {
        if (this.down.has(a)) this.rel.add(a);
        this.down.delete(a);
      }
    };
    addEventListener('keydown', (e) => {
      if (e.target.matches?.('input,textarea,select') && !this.capture) return;
      if (e.repeat) {
        if (this.enabled) e.preventDefault();
        return;
      }
      press(e.code, e);
    });
    addEventListener('keyup', (e) => release(e.code));
    addEventListener('blur', () => this.clear());
    addEventListener('mousedown', (e) => {
      if (this.capture) {
        press('Mouse' + e.button, e);
        return;
      }
      if (this.locked) press('Mouse' + e.button, e);
    });
    addEventListener('mouseup', (e) => release('Mouse' + e.button));
    addEventListener('contextmenu', (e) => {
      if (this.locked || e.target === el) e.preventDefault();
    });
    addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      this.dx += e.movementX;
      this.dy += e.movementY;
    });
    addEventListener(
      'wheel',
      (e) => {
        if (this.locked) this.wheel += Math.sign(e.deltaY);
      },
      { passive: true },
    );
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === el;
      if (!this.locked) this.clear();
      this.onLock?.(this.locked);
    });
  }
  clear() {
    for (const a of this.down) this.rel.add(a);
    this.down.clear();
  }
  lock() {
    if (this.fake) {
      this.locked = true;
      this.onLock?.(true);
      return;
    }
    try {
      const p = this.el.requestPointerLock();
      p?.catch?.(() => {});
    } catch {
      /* needs a click first */
    }
  }
  unlock() {
    if (this.fake) {
      this.locked = false;
      this.clear();
      this.onLock?.(false);
      return;
    }
    if (document.pointerLockElement) document.exitPointerLock();
  }
  is(a) {
    return this.down.has(a);
  }
  was(a) {
    return this.hit.has(a);
  }
  released(a) {
    return this.rel.has(a);
  }
  end() {
    this.hit.clear();
    this.rel.clear();
    this.dx = this.dy = 0;
    this.wheel = 0;
    this.digit = 0;
  }
}
/** Calls step(dt) from requestAnimationFrame when visible, and from a worker timer when the tab is hidden, so a party survives the host switching tabs. */
export class Ticker {
  constructor(frame, hidden) {
    this.frame = frame;
    const src = 'let t;onmessage=(e)=>{clearInterval(t);if(e.data)t=setInterval(()=>postMessage(0),e.data)}';
    try {
      this.w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
      this.w.onmessage = () => {
        if (document.hidden) hidden();
      };
    } catch {
      setInterval(() => document.hidden && hidden(), 1000);
    }
    const go = () => this.w?.postMessage(document.hidden ? 50 : 0);
    document.addEventListener('visibilitychange', go);
    go();
    const loop = (t) => {
      requestAnimationFrame(loop);
      if (!document.hidden) frame(t);
    };
    requestAnimationFrame(loop);
  }
}
