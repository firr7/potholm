# POTHOLM: design notes

*A small life on bad roads.* First-person co-op life-sim for the browser. This file records how the
game is put together and which decisions were made along the way. The README covers running it.

## 1. Architecture

```
 input ─► local player / own car simulation (60 Hz, Rapier + own tyre model)
              │  pose stream (15 Hz, unreliable, peer-to-peer)
              ▼
 every peer ◄─────────────► every peer         (cars, players, loose items being simulated)

 UI / interaction ─► act(name, args) ─► HOST rules (src/game/host.js) ─► state patches ─► every client mirror ─► views
```

* **One code path.** The host runs `Host` (rules + authoritative state). Everybody, the host included,
  runs `Client` (mirror + views + input). Solo is a host with no network attached.
* **Pure modules** (`core/math`, `world/layout`, `world/terrain`, `sim/vehicle`, `game/host`, `data/*`)
  never import Three.js or touch the DOM, so they run in Node for fast tests.
* **No assets.** Textures are painted into one texture array at load, models are built by a small mesh
  builder (`gfx/geo.js`), sound is synthesised. The world is generated from code and identical on every peer.

| Folder | Holds |
| --- | --- |
| `core/` | maths, input, settings, fixed-step ticker (keeps running in hidden tabs through a worker) |
| `gfx/` | texture painter, mesh builder, the shared "retro Lambert" material, sky, grass, particles |
| `world/` | map layout data, terrain + roads, buildings, interiors, trees |
| `sim/` | Rapier wrapper, vehicle, player controller, loose items |
| `game/` | state schema, host rules, client mirror, interaction, jobs |
| `view/` | car, player, item and house visuals |
| `net/` | Trystero transport, message codec, ICE/TURN config |
| `data/` | prices, cars, items, furniture: everything you would tweak for balance |
| `ui/`, `audio/` | paper UI, synth audio |

`tests/` plays the game (Node for rules and handling, real browsers for the rest), `tools/` holds screenshot and viewer helpers.

## 2. Who owns what

| Thing | Authority |
| --- | --- |
| Money, ownership, inventory, jobs, houses, furniture, doors, time, weather, save | Host |
| A car with a driver | The driver's browser. Others interpolate it 120 ms in the past |
| A parked car / loose item | The peer named in `sim` (nearest player; claimed on contact). Host by default |
| Own body | Own browser |

## 3. Network messages

Trystero gives room discovery and one reliable ordered channel per peer. On top of the same
`RTCPeerConnection` we negotiate a second channel (`ordered:false, maxRetransmits:0`) for poses, and fall
back to the reliable one if that fails.

| Msg | From → to | Payload |
| --- | --- | --- |
| `hello` | guest → all | `{v: build version, pid, name, color}`; only a host answers |
| `welcome` | host → guest | `{pid, state: full snapshot, phase}` |
| `refuse` | host → guest | `{why: 'version' \| 'full' \| 'dup', v}` |
| `act` | guest → host | `{n: action name, a: args, i: seq}` |
| `res` | host → guest | `{i, ok, msg}` toast/receipt for that action |
| `patch` | host → all | `{c: {collection: {id: changedFields \| null}}}` every 100 ms when something changed |
| `ev` | host → all | one-shot events: sounds, chat lines, tree falling, job slips |
| `pose` | any → all (unreliable) | binary: player pose, plus state of every car / loose item this peer simulates |
| `mesh` | guest → host | list of peers it can reach; the host relays `pose` for pairs that cannot connect |
| `bye` | host → all | host left on purpose; world was saved |

The exact byte layout of `pose` is `encodePose` / `decodePose` in `src/net/pose.js`. A player on foot is about 35 bytes,
a car about 60. In the eight-player test the host sent about 10 kB/s in total with everybody standing around.

## 4. State and save format

The state is a JSON tree of flat collections: `meta, players, houses, cars, items, furn, jobs, trees`.
Save = that tree plus a header in `localStorage` (`potholm.save.main`), written every 60 s, on pause, when the
tab is hidden and when the host leaves. Export/import is the same JSON as a file.
Players are keyed by a persistent random id kept in each browser, which is how a returning guest gets
house, money and items back.

## 5. Map (2048 × 2048 m, x east, z south)

```
          forest + timber road            lookout + mast (hill climb)
  village ─────── north road ──────────────┐
     │        \  crooked mile (twisty)      │  farm + windmill (gravel)
  west road     \                           │
     │   lake     \───────────── TOWN (main street, 7 shops)
     │   (pier, dirt shore track)           │
  quarry + scrapyard ── south road ─ bridge ┘
```

Roads are splines with a width, surface and smoothing length. Their height profile is the smoothed
terrain, banked from curvature, pinned to whatever road they join; the terrain is then blended to the
road. Wheels query the analytic road surface, not a mesh, so tarmac is smooth and gravel is bumpy on purpose.

## 6. Decisions log

**Setting and money**
- Marks ("mk"), start with 20. A three-parcel run pays about 95 to 110 mk including the bonus and takes six to eight
  minutes at first, so the first real tool (reel mower, 65 mk) comes after one run. After that, honest work brings
  roughly 15 to 20 mk a minute; a used Bergman at about 1400 mk is an hour and a half away, less with a friend.
- Pay is split between everybody who took part in a job. Mowing splits by squares cut, the rest evenly.
- One day lasts 40 real minutes. When everybody is in bed, it is seven the next morning.

**Driving**
- Own tyre, clutch and engine model on a Rapier body with four ray struts. Rapier's built-in vehicle controller has no
  clutch, no wheelspin and no load transfer worth the name.
- The wheels ask an analytic road surface for height, not a mesh. Smooth tarmac, bumpy gravel, no seams to trip on.
- Side roads bend their surface into the bigger road over the last six metres. Before that every junction had a step of
  up to 16 cm that you felt but could not see. `tests/roads.mjs` compares the drawn surface with the felt one.
- Past about seven degrees of slide the car resists spinning further. Without this, keyboard steering made every
  handbrake turn a full spin. With it, slides start easily and can be caught (tests/drive.mjs checks this).
- The gearbox is sequential with an automatic clutch. It slips the clutch for you at low speed, so nobody needs
  a clutch key; pulling away in fourth just bogs.
- Anybody may sit in any car, but starting it needs the owner's key: lend it in the Party panel. Taking parts out of
  a friend's engine is allowed. That is between you and your friend.

**Networking**
- Trystero over public Nostr relays for finding each other, then WebRTC only. No server of ours anywhere.
- Trystero's own channel is reliable and ordered, which makes fast movement stutter after a lost packet. Poses
  therefore use a second, unordered channel without retransmits on the same connection.
- If two guests cannot reach each other but both reach the host, the host passes their movement on.
- A hidden tab stops `requestAnimationFrame` and slows timers to one a second. The simulation is driven from a worker
  while the tab is hidden, so the party survives the host reading mail.
- No host migration. The save lives with the host, and a copy that forks is worse than a clear "saved, see you".
- The build id is part of the handshake. Different builds have different worlds and rules, so they do not mix.

**Look**
- One material for nearly everything: Lambert light, one 128 x 128 texture array, baked sky and lamp light per vertex,
  light grading and dithering in the same shader. No post-processing pass, which integrated graphics would pay for.
- Low sun all day. Noon is where low-poly looks worst, so the sun never climbs above about 48 degrees.
- No flat colours: even a mug handle samples a texture. Worn edges come from vertex shading, not from more triangles.
- A soft dark patch under every car and person. With a sun this low the real shadow falls far to the side, and cars looked
  as if they were floating.
- Haze hides the draw distance. From the Lookout the view opens up to more than twice the usual distance; the hill
  is bare on the valley side so there is something to see.

**Performance**
- Static world merged per 128 m tile, trees and grass instanced, far trees are crossed cards, interiors only near.
- Colliders for trees exist only within a few metres of somebody. All 14 000 at once cost 1.8 ms per physics step,
  now it is 0.4 ms.
- Measured: edge smoothing (MSAA) was the largest single cost, so only High has it. The sky is drawn last and your own
  cabin first, the ground reads only the textures that show, noise comes from a table, and headlight maths is skipped
  while nothing is lit.
- "Lower it when slow" reduces the resolution step by step when the frame time stays high, and raises it again. It
  undoes a step that did not help and does not retry a height that proved too much, so it cannot flip back and forth.
- Even frames matter more than cheap ones. Redrawing shadows every other frame saved time and looked like stutter.
- Rapier's character controller sometimes returns no movement for a single step on flat floors; `me.js` asks twice.

**Installable site**
- Everything is in the first download (about 2 MB compressed), so the service worker stores all of it and solo works
  offline from the second visit. Updates wait for a click, because a reload in the middle of a drive is rude.

**Changed from the first plan**
- Ctrl and Alt cannot be bound: Ctrl+W closes the tab.
- The first car ride was meant to have a tutorial. It became a short card with the keys, shown the first
  times you sit in a car; it can be turned off.
- The lookout was a flat hilltop with trees around it and no view. It now has a real edge to the west and a tower with stairs.
