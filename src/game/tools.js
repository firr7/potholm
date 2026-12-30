// What tools feel like in the hand. The host only hears about results.
import * as THREE from 'three';
import { ITEMS } from '../data/items.js';
import { WATER_Y } from '../world/layout.js';
import { clamp, damp, wrapPi } from '../core/math.js';

const MOW = {
  1: { w: 0.5, sp: 2.3, bog: 0.42 },
  2: { w: 0.72, sp: 2.8, bog: 0.85 },
  3: { w: 1.12, sp: 3.7, bog: 0.95 },
};
const AXE = { 1: { v: 0.1, cd: 0.72 }, 2: { v: 0.25, cd: 0.88 } };
const ROD = {
  1: { cast: 11, line: 0.75, reel: 1.0, wait: [6, 17] },
  2: { cast: 21, line: 1.05, reel: 1.5, wait: [4, 13] },
  3: { cast: 33, line: 1.4, reel: 2.1, wait: [3, 10] },
};

export class Tools {
  constructor(me) {
    this.me = me;
    this.game = me.game;
    this.reset();
    this.line = new THREE.Line(
      new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(36), 3)),
      new THREE.LineBasicMaterial({ color: '#e8e4d4', transparent: true, opacity: 0.7 }),
    );
    this.line.frustumCulled = false;
    this.line.visible = false;
    me.game.scene.add(this.line);
    this.bob = new THREE.Mesh(
      new THREE.SphereGeometry(0.06, 8, 6),
      new THREE.MeshLambertMaterial({ color: '#d8402c', emissive: '#401008' }),
    );
    this.bob.visible = false;
    me.game.scene.add(this.bob);
  }
  reset() {
    this.cd = 0;
    this.hitT = 0;
    this.busy = null;
    this.motor = false;
    this.cutting = false;
    this.pull = null;
    this.turn = null;
    this.fishing = null;
    this.charge = 0;
    this.bend = 0;
    this.pend = new Set();
    this.sendT = 0;
    this.scrubV = 0;
    if (this.line) {
      this.line.visible = false;
      this.bob.visible = false;
    }
    this.game?.audio?.motor?.(null);
    this.game?.ui?.tension?.(null);
  }
  get def() {
    const h = this.me.held;
    return h ? ITEMS[h.d] : null;
  }
  speed(sp) {
    const d = this.def;
    if (d?.tool === 'mower') {
      const M = MOW[d.tier],
        b = this.bogging ?? 0;
      return M.sp * (1 - b * (1 - M.bog)) * (d.tier > 1 && !this.motor ? 0.6 : 1);
    }
    return sp;
  }
  /** Text for the prompt line when nothing else is under the crosshair */
  hint() {
    const d = this.def,
      k = (a) => this.game.key(a);
    if (!d) return null;
    switch (d.tool) {
      case 'axe':
        return d.tier === 3 ? `Hold ${k('use')} to cut` : `${k('use')} to swing`;
      case 'mower':
        return d.tier === 1 ? 'Walk to mow' : `${k('use')} to ${this.motor ? 'stop' : 'start'} the motor`;
      case 'rod':
        return !this.fishing
          ? `Hold ${k('use')} to cast`
          : {
              fly: '',
              wait: `Wait for a bite. ${k('use')} to reel in`,
              bite: `${k('use')} NOW`,
              fight: `Hold ${k('use')} to reel, let go when it strains`,
            }[this.fishing.s];
      case 'sponge':
        return 'Hold on a car and scrub with the mouse';
      case 'torch':
        return `${k('lights')} on or off`;
      default:
        return null;
    }
  }
  update(dt, inp, spotUsed) {
    const d = this.def,
      me = this.me;
    this.cd = Math.max(0, this.cd - dt);
    if (!d || me.car) {
      if (this.motor || this.fishing) this.reset();
      return;
    }
    if (d.tool === 'axe') this.axe(dt, inp, d, spotUsed);
    else if (d.tool === 'mower') this.mow(dt, inp, d, spotUsed);
    else if (d.tool === 'rod') this.rod(dt, inp, d, spotUsed);
  }
  // ---- axes and the chainsaw
  victim() {
    // standing tree, felled trunk, or loose log in front of us
    const g = this.game,
      me = this.me,
      c = g.cam.position,
      a = me.aim(),
      P = me.pos;
    let best = null,
      bd = 9;
    for (const t of g.trees.values()) {
      const dx = t.e.x - P.x,
        dz = t.e.z - P.z,
        d = Math.hypot(dx, dz);
      if (t.o.st === 0 && d < 2.1) {
        const ang = Math.abs(wrapPi(Math.atan2(-dx, -dz) - me.yaw));
        if (ang < 0.6 && d < bd) {
          bd = d;
          best = { t, x: t.e.x, z: t.e.z, y: c.y - 0.3 };
        }
      } else if (t.o.st === 1 && t.fall >= 1) {
        const s = 0.7 + (4 - t.o.seg) * 1.5,
          x = t.e.x + Math.sin(t.o.dir) * (s + 0.7),
          z = t.e.z + Math.cos(t.o.dir) * (s + 0.7),
          y = g.T.height(x, z) + 0.2,
          vx = x - c.x,
          vy = y - c.y,
          vz = z - c.z,
          l = Math.hypot(vx, vy, vz);
        if (l < 3.1 && (vx * a.x + vy * a.y + vz * a.z) / l > 0.8 && l < bd) {
          bd = l;
          best = { t, x, y, z };
        }
      }
    }
    for (const u of g.items.values()) {
      if (u.o.d !== 'log' || u.o.l !== 'w') continue;
      const vx = u.pos.x - c.x,
        vy = u.pos.y - c.y,
        vz = u.pos.z - c.z,
        l = Math.hypot(vx, vy, vz);
      if (l < 2.7 && (vx * a.x + vy * a.y + vz * a.z) / l > 0.86 && l < bd) {
        bd = l;
        best = { log: u, x: u.pos.x, y: u.pos.y, z: u.pos.z };
      }
    }
    return best;
  }
  strike(v, power) {
    const g = this.game,
      me = this.me;
    if (!v) return;
    const p = { x: v.x, y: v.y, z: v.z };
    if (v.t) {
      const o = v.t.o;
      if (o.st === 0) {
        const d = Math.atan2(v.t.e.x - me.pos.x, v.t.e.z - me.pos.z);
        v.t.hit();
        g.ses.act('chop', { t: v.t.i, v: power, dir: d });
      } else g.ses.act('chop', { t: v.t.i, v: power });
    } else g.ses.act('splitlog', { i: v.log.id, v: power });
    g.puff(p.x, p.y, p.z, 4, [0.8, 0.66, 0.42]);
  }
  axe(dt, inp, d, used) {
    if (d.tier === 3) {
      this.motor = true;
      const cut = inp.is('use') && !used;
      this.cutting = cut;
      const v = cut ? this.victim() : null;
      this.game.audio.motor('saw', cut ? (v ? 0.8 : 1) : 0.25, !!v);
      if (v) {
        this.sendT += dt;
        this.me.shake(dt * 0.6);
        if (this.sendT > 0.15) {
          this.strike(v, 0.38 * this.sendT);
          this.sendT = 0;
        }
      }
      this.busy = v ? 'swing' : null;
      return;
    }
    if (inp.is('use') && !used && this.cd <= 0) {
      this.cd = AXE[d.tier].cd;
      this.hitT = 0.3;
      this.busy = 'swing';
      this.game.audio.play('whoosh', this.me.pos, 0.5);
    }
    if (this.hitT > 0) {
      this.me.swingT = clamp(1 - this.hitT / 0.3, 0, 1);
      this.hitT -= dt;
      if (this.hitT <= 0) {
        const v = this.victim();
        this.me.swing(1);
        if (v) {
          this.strike(v, AXE[d.tier].v);
          this.game.audio.play('chop', this.me.pos);
          this.me.shake(0.18);
        }
      }
    } else if (this.cd <= 0) this.busy = null;
  }
  // ---- mowers
  mow(dt, inp, d, used) {
    const g = this.game,
      me = this.me,
      M = MOW[d.tier];
    if (d.tier > 1) {
      if (inp.was('use') && !used) {
        this.motor = !this.motor;
        g.audio.play('click', me.pos);
      }
    } else this.motor = (me.speed ?? 0) > 0.3;
    this.pull = d.tier === 3 && this.motor ? (inp.is('back') ? 0.001 : 1) : null;
    this.turn = d.tier === 3 && this.motor ? 0.4 : d.tier === 2 ? 0.75 : null;
    if (d.tier > 1) g.audio.motor(this.motor ? 'mower' : null, d.tier === 3 ? 0.5 : 0.65, (this.bogging ?? 0) > 0.2);
    let hits = 0;
    const live = d.tier === 1 || this.motor;
    if (live) {
      const s = Math.sin(me.yaw),
        c = Math.cos(me.yaw),
        f = d.tier === 1 ? 1.35 : 1.4,
        mx = me.pos.x - s * f,
        mz = me.pos.z - c * f;
      for (const L of g.lawns.values()) {
        if (L.j.st !== 'on' || Math.abs(mx - L.L.x) > L.L.w / 2 + 1 || Math.abs(mz - L.L.z) > L.L.d / 2 + 1) continue;
        if (L.j.who[g.ses.pid] === undefined && !L.asked) {
          L.asked = true;
          g.ses.do('jobtake', { j: L.id });
        }
        const w = M.w / 2;
        const got = [];
        for (let a = -w; a <= w + 0.01; a += Math.min(0.24, w))
          for (let b = -0.2; b <= 0.21; b += 0.2) {
            const k = L.cell(mx + c * a - s * b, mz - s * a - c * b);
            if (k >= 0 && !L.local(k) && !this.pend.has(k)) {
              this.pend.add(k);
              got.push(k);
            }
          }
        if (got.length) {
          hits += got.length;
          g.puff(mx, L.L.y + 0.12, mz, 3, [0.45, 0.55, 0.2]);
          this.lawn = L;
        }
      }
    }
    this.bogging = damp(this.bogging ?? 0, hits ? 1 : 0, hits ? 9 : 1.6, dt);
    this.sendT += dt;
    if (this.sendT > 0.2 && this.pend.size && this.lawn) {
      this.sendT = 0;
      const c = [...this.pend];
      this.pend.clear();
      g.ses.act('mow', { j: this.lawn.id, c });
    }
    if (hits && d.tier === 1 && Math.random() < 0.3) g.audio.play('snip', me.pos, 0.4);
  }
  // ---- fishing
  tip(o) {
    const m = this.me.vm;
    const l = ITEMS[this.me.held.d].size[2];
    return m.localToWorld(o.set(0, 0.04, -l / 2));
  }
  rod(dt, inp, d, used) {
    const g = this.game,
      me = this.me,
      R = ROD[d.tier];
    let f = this.fishing;
    if (!f) {
      if (inp.is('use') && !used) {
        this.charge = Math.min(1, this.charge + dt * 1.1);
        this.busy = 'swing';
      } else if (this.charge > 0.05) {
        const a = me.aim(),
          p = this.tip(new THREE.Vector3()),
          v = (4 + this.charge * R.cast) * 0.62;
        f = this.fishing = {
          s: 'fly',
          p,
          v: new THREE.Vector3(a.x * v, a.y * v * 0.5 + 3.4 + this.charge * 2.2, a.z * v),
          t: 0,
        };
        this.charge = 0;
        g.audio.play('reelout', me.pos);
        me.swing(1);
      } else {
        this.charge = 0;
        this.busy = null;
      }
      this.bend = 0;
      if (!f) {
        this.line.visible = this.bob.visible = false;
        g.ui.tension(null);
        return;
      }
    }
    f.t += dt;
    if (f.s === 'fly') {
      f.v.y -= 11 * dt;
      f.p.addScaledVector(f.v, dt);
      const gy = g.T.height(f.p.x, f.p.z);
      if (f.p.y <= WATER_Y && gy < WATER_Y - 0.25) {
        f.p.y = WATER_Y;
        f.s = 'wait';
        f.t = 0;
        f.dep = WATER_Y - gy;
        f.next = R.wait[0] + Math.random() * (R.wait[1] - R.wait[0]) * (g.wet > 0.3 ? 0.7 : 1) * (g.dawn ? 0.65 : 1);
        g.audio.play('plop', f.p);
        g.puff(f.p.x, f.p.y + 0.05, f.p.z, 6, [0.75, 0.82, 0.85]);
      } else if (f.p.y <= gy) {
        g.ui.toast('That is a field. Aim for the wet part.', true);
        this.fishing = null;
      }
    } else if (f.s === 'wait') {
      const nib = f.t > f.next - 1.6 && f.t < f.next;
      f.p.y = WATER_Y + Math.sin(g.time * 2.2) * 0.012 - (nib && Math.sin(g.time * 14) > 0.4 ? 0.05 : 0);
      if (f.t > f.next) {
        f.s = 'bite';
        f.t = 0;
        g.audio.play('plop', f.p);
        f.fish = this.pick(f.dep, d.tier);
      }
      if (inp.was('use') && !used) {
        this.fishing = null;
        g.audio.play('reelin', me.pos);
      }
    } else if (f.s === 'bite') {
      f.p.y = WATER_Y - 0.16 + Math.sin(g.time * 20) * 0.03;
      if (inp.was('use')) {
        f.s = 'fight';
        f.t = 0;
        f.ten = 0.35;
        f.dist = Math.hypot(f.p.x - me.pos.x, f.p.z - me.pos.z);
        f.ang = Math.atan2(f.p.x - me.pos.x, f.p.z - me.pos.z);
        f.a0 = f.ang;
        g.audio.play('reelout', me.pos);
      } else if (f.t > 1.25) {
        f.s = 'wait';
        f.t = 0;
        f.next = 3 + Math.random() * 9;
        g.ui.toast('It got away with the bait.');
      }
    } else if (f.s === 'fight') {
      this.busy = 'fight';
      const F = f.fish,
        surge = 0.55 + 0.45 * Math.sin(f.t * (1.1 + F.pull * 0.6)) + (Math.sin(f.t * 0.7 + 2) > 0.75 ? 0.5 : 0),
        tired = Math.max(0.35, 1 - f.t * 0.035),
        str = F.pull * Math.sqrt(F.kg / 2 + 0.4) * surge * tired,
        reel = inp.is('use');
      if (reel) {
        f.dist -= dt * R.reel * clamp(1.5 - str * 0.55, 0.12, 1.5);
        f.ten += (dt * (0.22 + str * 0.62)) / R.line;
        if (Math.random() < dt * 14) g.audio.play('tick', me.pos, 0.4);
      } else {
        f.dist += dt * str * 0.7;
        f.ten -= dt * 0.85;
        if (str > 1 && Math.random() < dt * 9) g.audio.play('tick', me.pos, 0.25);
      }
      f.ten = clamp(f.ten, 0, 1.05);
      f.ang = f.a0 + Math.sin(f.t * 0.9) * 0.35 * tired;
      f.p.set(me.pos.x + Math.sin(f.ang) * f.dist, WATER_Y - 0.05, me.pos.z + Math.cos(f.ang) * f.dist);
      if (Math.random() < dt * 3 * str) {
        g.puff(f.p.x, WATER_Y + 0.05, f.p.z, 5, [0.75, 0.82, 0.85]);
        g.audio.play('splash', f.p, 0.25);
      }
      this.bend = f.ten;
      g.ui.tension(f.ten, F.kg);
      if (f.ten >= 1) {
        g.audio.play('snap', me.pos);
        g.ui.toast('Snap. There goes the line, and the fish.', true);
        this.end();
        return;
      }
      if (f.dist < 2.6) {
        g.ses.act('pocket', {}).then(() => g.ses.do('caught', { d: F.d, kg: F.kg }));
        g.audio.play('splash', f.p, 0.6);
        this.end();
        return;
      }
      if (f.dist > 46) {
        g.ui.toast('It took all the line and kept going.', true);
        this.end();
        return;
      }
    }
    if (!this.fishing) {
      this.end();
      return;
    }
    if (f.s !== 'fight') {
      this.busy = null;
      this.bend = f.s === 'bite' ? 0.4 : 0;
      g.ui.tension(null);
      if (Math.hypot(f.p.x - me.pos.x, f.p.z - me.pos.z) > 44) {
        this.end();
        return;
      }
    }
    this.bob.visible = true;
    this.bob.position.copy(f.p);
    this.draw(this.tip((this._t ??= new THREE.Vector3())), f.p, f.s === 'fight' ? 0.02 : 0.9);
  }
  draw(a, b, sag) {
    const p = this.line.geometry.attributes.position;
    for (let i = 0; i < 12; i++) {
      const k = i / 11;
      p.setXYZ(i, a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k - Math.sin(k * Math.PI) * sag, a.z + (b.z - a.z) * k);
    }
    p.needsUpdate = true;
    this.line.visible = true;
  }
  end() {
    this.fishing = null;
    this.busy = null;
    this.bend = 0;
    this.line.visible = this.bob.visible = false;
    this.game.ui.tension(null);
  }
  pick(dep, tier) {
    const w = {
      fish_perch: 5,
      fish_roach: 5 - tier,
      fish_bream: dep > 1.2 ? 1 + tier * 1.6 : 0.4,
      fish_pike: dep > 2 ? tier * tier * 0.75 : 0.1,
      fish_boot: 0.5,
    };
    let s = 0;
    for (const k in w) s += w[k];
    let r = Math.random() * s,
      d = 'fish_perch';
    for (const k in w) {
      r -= w[k];
      if (r <= 0) {
        d = k;
        break;
      }
    }
    const D = ITEMS[d],
      q = Math.random() ** 1.6,
      kg = Math.round((D.fish[0] + (D.fish[1] - D.fish[0]) * q) * 10) / 10;
    return { d, kg, pull: D.pull };
  }
}
