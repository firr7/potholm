// Start-up, menus and the glue between them and the game.
import { Game } from './game/game.js';
import { Session } from './game/session.js';
import { Host } from './game/host.js';
import { Audio } from './audio/audio.js';
import { ACTIONS, Input, Ticker, keyName, keyOf } from './core/input.js';
import {
  DEFAULTS,
  identity,
  loadSave,
  saveIdentity,
  saveSettings,
  settings,
  wipeSave,
  writeSave,
} from './core/store.js';
import { cleanCode, newCode } from './net/net.js';
import { UI, $, clock, h } from './ui/ui.js';
import { LOGO } from './ui/logo.js';
import { COLORS } from './view/people.js';
import { debugPanel } from './ui/debug.js';

const VERSION = __BUILD__,
  Q = new URLSearchParams(location.search),
  DBG = Q.has('debug');
const me = identity(),
  ui = new UI(),
  audio = new Audio(),
  input = new Input($('#view')),
  game = new Game($('#view'), ui, audio, input);
ui.game = game;
if (Q.has('nolock')) input.fake = true;
let ses = null,
  state = 'load',
  lobbyEl = null;

function screen(el, cls = '') {
  const s = $('#screen');
  s.className = el ? `show ${cls}` : '';
  s.replaceChildren(...(el ? [el] : []));
}
const btn = (t, fn, cls = '') =>
  h(
    'button.btn' + cls,
    {
      onclick: () => {
        audio.start();
        audio.play('ui');
        fn();
      },
    },
    t,
  );
const board = (t, sub, c, fn, o = {}) =>
  h(
    'button.board',
    {
      style: `--c:${c}`,
      ...o,
      onclick: () => {
        audio.start();
        audio.play('ui');
        fn();
      },
    },
    t,
    sub ? h('small', {}, sub) : null,
  );

// ---- menu pages
function menu(msg) {
  state = 'menu';
  $('#hud').hidden = true;
  input.enabled = false;
  input.unlock();
  const save = loadSave(),
    m = save?.state?.meta?.m;
  const logo = h('div', { innerHTML: LOGO });
  screen(
    h(
      'div.menu',
      {},
      logo,
      h('p.strap', {}, 'A small life on bad roads.'),
      h(
        'nav',
        {},
        m
          ? board(
              'Carry on alone',
              `Day ${m.day}, ${clock(m.t)}. ${new Date(save.savedAt).toLocaleDateString()}`,
              '#5b6b4a',
              () => solo(true),
            )
          : null,
        board(
          m ? 'New world, alone' : 'Play solo',
          m ? 'Replaces the saved world' : 'Works offline too',
          '#7a5a38',
          () => (m ? confirmNew(() => solo(false)) : solo(false)),
        ),
        board('Create party', m ? 'Opens your saved world for up to 8' : 'Up to 8 friends, no server', '#8c3a2a', () =>
          m ? partyChoice() : host(null),
        ),
        board('Join party', 'With a code or an invite link', '#2f4a6a', () => joinPage()),
        board('Settings', null, '#5a5248', () => settingsPage(() => menu())),
        board('Controls', null, '#5a5248', () => controlsPage(() => menu())),
      ),
      h('p.foot', {}, `Version ${VERSION}. Your worlds are saved in this browser.`),
    ),
  );
  if (msg) dialog('Back at the crossroads', msg);
}
function dialog(title, text, ...buttons) {
  const s = h(
    'div.sheet.small',
    { role: 'alertdialog' },
    h('h1', {}, title),
    h('p', {}, text),
    h('div.row.end', {}, buttons.length ? buttons : btn('All right', () => menu())),
  );
  screen(s, 'dim');
  return s;
}
const confirmNew = (go) =>
  dialog(
    'Start over?',
    'Your saved world will be replaced as soon as the new one is saved. Export it in Settings first if you want to keep it.',
    btn('Keep the old one', () => menu(), '.quiet'),
    btn('Start a new world', go, '.red'),
  );
const partyChoice = () =>
  dialog(
    'Which world?',
    'A party plays in the host’s world. Friends who come back get their house, money and things again.',
    btn('Back', () => menu(), '.quiet'),
    btn('A new world', () => confirmNew(() => host(null)), '.red'),
    btn('My saved world', () => host(loadSave().state)),
  );
function joinPage(code = '') {
  const f = h('input.txt', {
    value: code,
    maxLength: 7,
    placeholder: 'ABCDE',
    style: 'font:700 34px var(--type);text-transform:uppercase;letter-spacing:.15em;width:230px',
    'aria-label': 'Room code',
  });
  const go = () => {
    const c = cleanCode(f.value.includes('party=') ? new URL(f.value).searchParams.get('party') : f.value);
    if (c.length < 5) {
      ui.toast('A code has five letters or numbers.', true);
      return;
    }
    join(c);
  };
  const s = h(
    'div.sheet.small',
    {},
    h('h1', {}, 'Join a party'),
    h('p', {}, 'Ask the host for the five-character code.'),
    h('div.row', {}, f),
    who(),
    h(
      'div.row.end',
      {},
      btn('Back', () => menu(), '.quiet'),
      btn('Join', go),
    ),
  );
  f.addEventListener('keydown', (e) => e.key === 'Enter' && go());
  screen(s, 'dim');
  f.focus();
}
function who(cb) {
  // name and colour, used before and inside the lobby
  const n = h('input.txt', {
      type: 'text',
      value: me.name,
      maxLength: 16,
      oninput: () => {
        me.name = n.value.trim() || 'Player';
        saveIdentity(me);
        cb?.();
      },
    }),
    sw = h(
      'div.sw',
      {},
      COLORS.map((c, i) =>
        h('button' + (i === me.color ? '.on' : ''), {
          type: 'button',
          style: `--c:${c}`,
          'aria-label': `Jacket colour ${i + 1}`,
          onclick: (e) => {
            me.color = i;
            saveIdentity(me);
            sw.querySelectorAll('button').forEach((b, k) => b.classList.toggle('on', k === i));
            cb?.();
            e.target.blur();
          },
        }),
      ),
    );
  return h('div', {}, h('label.field', {}, 'Your name', n), h('div.field', {}, 'Jacket', sw));
}

// ---- sessions
const handlers = {
  welcome: (again) => {
    if (state === 'game' || state === 'pause') {
      const p = game.me.pos.clone(),
        y = game.me.yaw;
      game.enter(ses);
      if (again) game.me.spawn(p.x, p.y, p.z, y);
      ui.money(ses.self);
      ui.slips();
      ui.pockets();
      return;
    }
    if (ses.S.meta.m.phase === 'play') play();
    else lobby();
  },
  change: (c, id, o, n, v, prev) => {
    if (state === 'lobby') {
      if (c === 'players' || c === 'houses' || c === 'meta') lobby();
      if (c === 'meta' && o.phase === 'play') play();
      return;
    }
    game.changed(c, id, o, n, v, prev);
  },
  gone: (c, id, o) => game.gone(c, id, o),
  pose: (p, d, c) => game.onPose(p, d, c),
  toast: (m, bad) => ui.toast(m, bad),
  ev: (m) => {
    if (m.t === 'note') {
      ui.chat({ m: m.m });
    } else if (m.t === 'chat') ui.chat(m);
    else if (m.t === 'slip') {
      if (state === 'game' || state === 'pause') ui.receipt(m.lines, m.total);
    } else if (m.t === 'money') {
      audio.play('cash');
    } else if (m.t === 'morning') {
      ui.toast(m.m);
      audio.play('morning');
    } else if (m.t === 'sfx') {
      const c = m.c && game.cars.get(m.c);
      audio.play(m.s, c ? c.pos : m.x !== undefined ? { x: m.x, y: game.T.height(m.x, m.z) + 1, z: m.z } : null);
    }
  },
  left: () => state === 'lobby' && lobby(),
  trouble: (e) => {
    if (e.code === 'host-lost') ui.toast('Lost contact with the host. Trying to get back...', true);
    else if (e.code === 'peer-connect-failed')
      ui.toast(
        ses?.isHost
          ? 'Somebody tried to join, but no direct connection was possible. Some networks need a TURN server, see the README.'
          : 'A direct connection failed. Still trying.',
        true,
      );
    else if (e.code === 'relay-failed' && !ses?.S) ui.toast('Having trouble reaching the matchmaking relays.', true);
  },
  end: (msg, why) => {
    stop();
    menu(msg);
    if (why === 'version') checkUpdate();
  },
};
function make() {
  ses?.leave();
  return (ses = window.__ses =
    new Session({
      me: { ...me, tab: (sessionStorage.tab ??= Math.random().toString(36).slice(2, 5)) },
      env: game.env,
      version: VERSION,
      on: handlers,
      dbg: DBG,
    }));
}
function solo(resume) {
  const s = make();
  s.resume = resume;
  s.open(resume ? loadSave().state : null, null);
  s.act('start');
  play();
  s.save();
}
function host(st) {
  const s = make();
  s.resume = !!st;
  s.open(st, (ui.code = newCode()));
  lobby();
}
function join(code) {
  ui.code = code;
  const s = make();
  state = 'joining';
  dialog(
    'Looking for the party',
    `Room ${code}. The first contact can take half a minute.`,
    btn(
      'Cancel',
      () => {
        s.leave();
        menu();
      },
      '.quiet',
    ),
  );
  s.join(code);
  history.replaceState(
    null,
    '',
    location.pathname + location.search.replace(/([?&])party=[^&]*&?/, '$1').replace(/[?&]$/, ''),
  );
}
function stop() {
  if (game.playing) game.exit();
  ui.reset();
  $('#hud').hidden = true;
  input.enabled = false;
  input.unlock();
  $('#receipts').replaceChildren();
}
function play() {
  state = 'game';
  lobbyEl = null;
  ui.reset();
  game.enter(ses);
  $('#hud').hidden = false;
  ui.money(ses.self);
  ui.meta();
  ui.pockets();
  ui.slips();
  screen(null);
  resume();
  if ((ses.isHost && !ses.resume) || (!ses.resume && !ses.self.earned))
    ui.toast(
      `This is ${game.env.plots[Math.max(0, ses.self.h)].name}, and that is your car. The depot in town has work.`,
    );
}
function resume() {
  if (state !== 'game' && state !== 'pause') return;
  state = 'game';
  screen(null);
  ui.panel = null;
  input.enabled = true;
  input.lock();
  audio.start();
}

function lobby() {
  state = 'lobby';
  const S = ses.S,
    isHost = ses.isHost;
  const set = () => ses.act('profile', { n: me.name, c: me.color });
  if (lobbyEl?.isConnected) {
    lobbyEl.list();
    return;
  }
  const list = h('div.list'),
    houses = h('div.sw'),
    foot = h('div.row.end');
  const draw = () => {
    const S = ses.S,
      L = Object.entries(S.players).filter(([, p]) => p.on),
      ready = L.every(([p, q]) => q.rd || p === S.meta.m.host);
    list.replaceChildren(
      ...L.map(([p, q]) =>
        h(
          'div.li',
          {},
          h('span.dot', { style: `--c:${COLORS[q.c]}` }),
          h('b.grow', {}, q.n, p === ses.pid ? ' (you)' : ''),
          h('span', {}, q.h >= 0 ? game.env.plots[q.h].name : 'no house free'),
          h(
            'b',
            { style: `color:${q.rd || p === S.meta.m.host ? 'var(--green)' : 'var(--ink2)'}` },
            p === S.meta.m.host ? 'host' : q.rd ? 'ready' : 'packing',
          ),
        ),
      ),
    );
    houses.replaceChildren(
      ...game.env.plots.map((P, i) => {
        const o = S.houses[i].o;
        return h(
          'button' + (o === ses.pid ? '.on' : ''),
          {
            title: o ? S.players[o]?.n : 'Empty',
            disabled: !!o && o !== ses.pid,
            style: `--c:${o ? COLORS[S.players[o]?.c ?? 8] : '#e2d6b4'};width:42px;height:42px;font-weight:700`,
            onclick: () => ses.do('house', { h: i }),
          },
          String(i + 1),
        );
      }),
    );
    foot.replaceChildren(
      btn(
        'Leave',
        () => {
          ses.leave();
          stop();
          menu();
        },
        '.quiet',
      ),
      isHost
        ? btn(ready ? 'Start' : 'Start anyway', () => ses.do('start'), '.red')
        : btn(
            ses.self.rd ? 'Not ready after all' : 'Ready',
            () => ses.act('profile', { rd: !ses.self.rd }),
            ses.self.rd ? '.quiet' : '',
          ),
    );
  };
  lobbyEl = h(
    'div.sheet',
    {},
    h('h1', {}, isHost ? 'Your party' : `${S.players[S.meta.m.host]?.n ?? 'The host'}’s party`),
    h(
      'p',
      {},
      isHost
        ? 'Send the link or read out the code. Friends can also drop in after you start.'
        : 'The host starts the game. Pick a house while you wait.',
    ),
    h(
      'div.row',
      { style: 'margin-bottom:14px' },
      h('span.code', { id: 'roomcode' }, ses.code),
      h('button.btn', { onclick: (e) => ui.copy(ui.invite(), e.target) }, 'Copy invite link'),
    ),
    h(
      'div.cols',
      {},
      h('div', {}, h('h2', { style: 'margin-top:0' }, 'Who is here'), list),
      h('div', {}, h('h2', { style: 'margin-top:0' }, 'You'), who(set), h('h2', {}, 'House on Potholm Lane'), houses),
    ),
    foot,
  );
  lobbyEl.list = draw;
  draw();
  screen(lobbyEl, 'dim');
}

// ---- pause, settings, controls
function pause() {
  if (state !== 'game') return;
  state = 'pause';
  input.enabled = false;
  if (ses.isHost) ses.save();
  screen(
    h(
      'div.menu',
      {},
      h('div', { innerHTML: LOGO, style: 'width:340px' }),
      h(
        'nav',
        { style: 'margin-top:14px' },
        board('Back to it', null, '#5b6b4a', resume),
        board('Party, money, keys', ses.code ? `Room ${ses.code}` : null, '#8c3a2a', () => {
          state = 'game';
          ui.people();
        }),
        board('Settings', null, '#5a5248', () => settingsPage(backToPause)),
        board('Controls', null, '#5a5248', () => controlsPage(backToPause)),
        DBG
          ? board('Debug', 'Teleport, money, time, cars', '#3f5f6d', () =>
              debugPanel({ game, ses, screen, back: backToPause, resume }),
            )
          : null,
        board(
          ses.isHost ? 'Save and leave' : 'Leave party',
          ses.isHost && ses.code ? 'Everyone goes back to the menu' : null,
          '#7a5a38',
          () => {
            ses.leave();
            stop();
            menu();
          },
        ),
      ),
      h(
        'p.foot',
        {},
        ses.code
          ? 'The world keeps running while this is open.'
          : 'The clock keeps ticking. Potholm does not pause for anyone.',
      ),
    ),
    'dim',
  );
}
const backToPause = () => {
  state = 'game';
  pause();
};
function settingsPage(back) {
  const S = settings,
    ch = () => {
      saveSettings();
      game.world && game.quality();
      audio.volume();
    };
  const range = (k, a, b, s, f = (v) => v) => {
      const o = h('span', { style: 'width:46px;text-align:right' }, f(S[k]));
      return h(
        'span.row',
        {},
        h('input.grow', {
          type: 'range',
          min: a,
          max: b,
          step: s,
          value: S[k],
          oninput: (e) => {
            S[k] = +e.target.value;
            o.textContent = f(S[k]);
          },
          onchange: ch,
        }),
        o,
      );
    },
    chk = (k) =>
      h('input', {
        type: 'checkbox',
        checked: S[k],
        onchange: (e) => {
          S[k] = e.target.checked;
          ch();
        },
      }),
    pc = (v) => `${Math.round(v * 100)}%`;
  const f = (t, e) => h('label.field', {}, t, e);
  const file = h('input', {
    type: 'file',
    accept: '.json,application/json',
    hidden: true,
    onchange: async () => {
      try {
        const o = JSON.parse(await file.files[0].text());
        Host.check(o);
        if (writeSave(o)) ui.toast(`World loaded: day ${o.state.meta.m.day}. Choose "Carry on" in the menu.`);
        else throw new Error('This browser refused to store it.');
      } catch (e) {
        ui.toast(e.message, true);
      }
      file.value = '';
    },
  });
  screen(
    h(
      'div.sheet',
      {},
      h('h1', {}, 'Settings'),
      h(
        'div.cols',
        {},
        h(
          'div',
          {},
          h('h2', {}, 'Picture'),
          f(
            'Quality',
            h(
              'select',
              {
                value: S.quality,
                onchange: (e) => {
                  S.quality = e.target.value;
                  ch();
                  ui.toast('Edge smoothing changes after a reload.');
                },
              },
              ['low', 'medium', 'high'].map((q) =>
                h('option', { value: q, selected: q === S.quality }, q[0].toUpperCase() + q.slice(1)),
              ),
            ),
          ),
          f('Resolution', range('scale', 0.5, 1, 0.05, pc)),
          f('Lower it when slow', chk('autoscale')),
          f('Crunchy colours', range('crunch', 0, 1, 0.1, pc)),
          f('Field of view', range('fov', 60, 95, 1)),
          f('Car mirrors', chk('mirrors')),
          f('Head movement', range('bob', 0, 1, 0.1, pc)),
        ),
        h(
          'div',
          {},
          h('h2', {}, 'Sound and mouse'),
          f('Volume', range('volume', 0, 1, 0.05, pc)),
          f('Radio', range('music', 0, 1, 0.05, pc)),
          f(
            'Mouse speed',
            range('sens', 0.2, 3, 0.05, (v) => v.toFixed(2)),
          ),
          f('Invert up and down', chk('invert')),
          f('Driving hints', chk('hints')),
          h('h2', {}, 'Saved world'),
          h(
            'div.row',
            {},
            btn('Export to file', () => exportSave(), '.blue'),
            state !== 'pause' ? btn('Import', () => file.click(), '.quiet') : null,
            state !== 'pause' && loadSave()
              ? btn(
                  'Delete',
                  () =>
                    dialog(
                      'Delete the saved world?',
                      'This cannot be undone.',
                      btn('Keep it', () => settingsPage(back), '.quiet'),
                      btn(
                        'Delete',
                        () => {
                          wipeSave();
                          settingsPage(back);
                        },
                        '.red',
                      ),
                    ),
                  '.red',
                )
              : null,
            file,
          ),
        ),
      ),
      h(
        'div.row.end',
        {},
        btn(
          'Reset to defaults',
          () => {
            Object.assign(S, DEFAULTS, { keys: S.keys });
            ch();
            settingsPage(back);
          },
          '.quiet',
        ),
        btn('Done', back),
      ),
    ),
    'dim',
  );
}
function exportSave() {
  if (ses?.host && !ses.ended) ses.save();
  const s = loadSave();
  if (!s) {
    ui.toast('There is no saved world yet.', true);
    return;
  }
  const a = h('a', {
    href: URL.createObjectURL(new Blob([JSON.stringify(s)], { type: 'application/json' })),
    download: `potholm-day-${s.state.meta.m.day}.json`,
  });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function controlsPage(back) {
  const rows = Object.keys(ACTIONS).map((a) => {
    const b = h(
      'button',
      {
        onclick: () => {
          b.textContent = 'press a key';
          b.classList.add('wait');
          input.capture = (c) => {
            b.classList.remove('wait');
            if (c !== 'Escape' && !/^Control|^Meta|^Alt/.test(c)) {
              settings.keys[a] = c;
              saveSettings();
            } else if (c !== 'Escape') ui.toast('Ctrl and Alt belong to the browser. Pick another key.', true);
            controlsPage(back);
          };
        },
      },
      keyName(a),
    );
    const n = Object.keys(ACTIONS).filter((q) => keyOf(q) === keyOf(a)).length;
    return h(
      'tr',
      {},
      h('td', {}, ACTIONS[a][1]),
      h('td', {}, n > 1 ? h('small', { style: 'color:var(--red);margin-right:8px' }, 'shared') : null, b),
    );
  });
  const half = Math.ceil(rows.length / 2);
  screen(
    h(
      'div.sheet',
      {},
      h('h1', {}, 'Controls'),
      h(
        'p',
        {},
        'Click a key to change it. Mouse looks around, the number keys take tools out of your pockets, the wheel turns things you place.',
      ),
      h('div.cols', {}, h('table.keys', {}, ...rows.slice(0, half)), h('table.keys', {}, ...rows.slice(half))),
      h(
        'div.row.end',
        {},
        btn(
          'Defaults',
          () => {
            settings.keys = {};
            saveSettings();
            controlsPage(back);
          },
          '.quiet',
        ),
        btn('Done', back),
      ),
    ),
    'dim',
  );
}

// ---- input that is not driving or walking
ui.onPanel = (on) => {
  if (state !== 'game') {
    if (!on && state === 'pause') resume();
    return;
  }
  input.enabled = !on;
  if (on) input.unlock();
  else {
    input.lock();
  }
};
input.onLock = (on) => {
  if (!on && state === 'game' && !ui.panel && $('#chat').hidden && !input.fake) pause();
};
input.onKey = (c, e) => {
  if (state === 'pause' && c === 'Escape') {
    resume();
    return true;
  }
  if (state !== 'game') return false;
  if (ui.panel) {
    if (
      c === 'Escape' ||
      (ui.panel.id === 'map' && c === keyOf('map')) ||
      (ui.panel.id === 'people' && c === keyOf('people'))
    ) {
      ui.close();
      return true;
    }
    return false;
  }
  if (c === 'Escape') {
    if (input.fake || !input.locked) pause();
    return true;
  }
  if (c === keyOf('map')) {
    ui.map();
    return true;
  }
  if (c === keyOf('people')) {
    ui.people();
    return true;
  }
  if (c === keyOf('chat') || c === 'Enter') {
    e.preventDefault();
    chat(true);
    return true;
  }
  if (c === 'F3' || (DBG && c === 'Backquote')) {
    $('#debug').hidden = !$('#debug').hidden;
    return true;
  }
  return false;
};
function chat(on) {
  const f = $('#chat'),
    i = f.firstElementChild;
  f.hidden = !on;
  input.enabled = !on;
  if (on) {
    input.clear();
    i.value = '';
    i.focus();
  } else {
    i.blur();
    if (!input.locked) input.lock();
  }
}
$('#chat').addEventListener('submit', (e) => {
  e.preventDefault();
  const v = $('#chat input').value.trim();
  if (v) ses.act('chat', { m: v });
  chat(false);
});
$('#chat input').addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    e.preventDefault();
    chat(false);
  }
  e.stopPropagation();
});
$('#view').addEventListener('click', () => {
  if (state === 'game' && !ui.panel && !input.locked) input.lock();
});
addEventListener('pagehide', () => ses?.leave());
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    ses?.host && ses.save();
    if (state === 'game' && !ui.panel) pause();
  }
});
addEventListener('beforeunload', (e) => {
  if (ses && !ses.ended && ses.net?.peers.size) e.preventDefault();
});

// ---- installable, offline, and never two versions in one party
let reg = null;
async function sw() {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return;
  try {
    reg = await navigator.serviceWorker.register('./sw.js');
    const offer = (w) => {
      if (!navigator.serviceWorker.controller) return;
      const u = $('#update');
      u.hidden = false;
      const [a, b] = u.querySelectorAll('button');
      a.onclick = () => {
        ses?.leave();
        navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
        w.postMessage('update');
      };
      b.onclick = () => (u.hidden = true);
    };
    const watch = (w) => w?.addEventListener('statechange', () => w.state === 'installed' && offer(w));
    if (reg.waiting) offer(reg.waiting);
    watch(reg.installing);
    reg.addEventListener('updatefound', () => watch(reg.installing));
    if (navigator.serviceWorker.controller) reg.update().catch(() => {});
    setInterval(() => state === 'menu' && reg.update().catch(() => {}), 600000);
  } catch (e) {
    console.warn('offline mode unavailable', e.message);
  }
}
const checkUpdate = () => reg?.update().catch(() => {});

async function boot() {
  const touch = matchMedia('(hover: none) and (pointer: coarse)').matches || Q.has('phone');
  if (touch) {
    screen(
      h(
        'div.phone',
        {},
        h('div', { innerHTML: LOGO }),
        h('h1', {}, 'Best on a desktop'),
        h(
          'p',
          {},
          'Potholm needs a keyboard and a mouse: one hand for the gears, one for the steering. Open this page on a computer and your car will be waiting, probably with a flat battery.',
        ),
      ),
      'dim',
    );
    return;
  }
  const bar = h('i', { style: 'width:0' }),
    t = h('p', {}, 'Looking for the keys');
  screen(h('div', { id: 'load' }, h('div', { innerHTML: LOGO }), t, h('div.bar', {}, bar)));
  sw();
  const t0 = performance.now();
  try {
    await game.load((p, m) => {
      bar.style.width = `${p * 100}%`;
      t.textContent = m;
    });
  } catch (e) {
    console.error(e);
    screen(
      h(
        'div.phone',
        {},
        h('h1', {}, 'This browser cannot draw Potholm'),
        h('p', {}, `It needs WebGL 2 with hardware acceleration switched on. (${e.message})`),
      ),
      'dim',
    );
    return;
  }
  console.info(`Potholm ${VERSION} ready in ${Math.round(performance.now() - t0)} ms`);
  new Ticker(
    (n) => game.frame(n),
    () => game.hidden(),
  );
  if (DBG) {
    $('#debug').hidden = false;
    window.game = game;
    window.app = {
      solo,
      host,
      join,
      menu,
      me,
      input,
      ui,
      get state() {
        return state;
      },
      get ses() {
        return ses;
      },
    };
  }
  const code = Q.get('party');
  if (code) joinPage(cleanCode(code));
  else menu();
  if (code) state = 'menu';
  document.title = 'Potholm';
  window.ready = true;
}
boot();
