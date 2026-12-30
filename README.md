# POTHOLM

*A small life on bad roads.* A first-person co-op life-sim for up to eight friends, in the browser.

You each get a worn-out house on Potholm Lane and a Sputta 900 that mostly starts. Haul parcels, mow lawns, fell
birches, drag scrap, fish and drive a taxi. Buy a better mower, a sofa, a barbecue, and sooner or later a car that
is not held together by hope.

| | |
| --- | --- |
| ![Main menu](docs/menu.jpg) | ![Behind the wheel](docs/drive.jpg) |
| ![Your first car](docs/car.jpg) | ![Main Street](docs/town.jpg) |

There is no server to run. One player hosts in their own browser, the others connect straight to them over WebRTC,
and the game itself is a static site that fits on GitHub Pages. Every texture, model, sound and tune is made in code
when the game starts, so the first download is about 2 MB.

## Put it online

1. Create a repository on GitHub and push this folder to its `main` branch.

   ```
   git remote add origin https://github.com/YOU/REPO.git
   git push -u origin main
   ```

2. On GitHub open **Settings → Pages** and set **Source** to **GitHub Actions**.
3. Open the **Actions** tab and wait for *Build and deploy to GitHub Pages* to turn green. If it ran before you did
   step 2, press **Re-run all jobs**.
4. The game is at `https://YOU.github.io/REPO/`. Any repository name works, nothing in the build depends on it.

Every push to `main` runs the fast tests, builds and publishes. Players who have the game open get an "update
available" prompt. All players in a party need the same build; if somebody has an older one, the game tells them.

## Play with friends

1. **Create party**, then **Copy invite link** (or read out the five-letter code).
2. Friends open the link, or choose **Join party** and type the code.
3. Everybody picks a name, a jacket and a house. The host presses start. Friends can also join later.

Things worth knowing:

- The world is saved in the **host's** browser: every minute, when the tab is hidden and when the host leaves.
  Next time, the same person should host. Clearing site data deletes the save, so export it now and then under
  **Settings → Saved world**. Importing works from the main menu, on any computer.
- If a guest drops out, they come back to the same house, money and cars, as long as they use the same browser.
- If the host leaves, the world is saved and everybody returns to the menu.
- The host can switch to another tab; the party goes on. Closing the laptop lid ends it.
- Your key stays with you. To let a friend drive your car, press **P** and lend it. The same panel is for giving
  money, giving a car away, and letting somebody decorate your house.

## Controls

Keyboard and mouse on a computer. Every key except the mouse look can be changed under **Controls**.

| On foot | | In a car | |
| --- | --- | --- | --- |
| W A S D | Walk | W / S | Throttle / brake |
| Mouse | Look | A / D | Steer |
| Left button | Interact, use the tool in hand | E / Q | Shift up / down (R N 1 2 3 4 5, or P R N D) |
| Right button | Throw, cancel | Space | Handbrake |
| Space | Jump | I | Hold to start the engine, tap to stop it. It keeps running if you get out |
| Shift | Run | L | Headlights |
| C | Crouch | H | Horn |
| E, 1 to 8 | Pocket a tool, take it out | N | Radio |
| G | Put down | Mouse | Look around, click knobs, doors and the key |
| R, wheel | Turn what you are placing | K | Back on the wheels, or towed home |
| F | Get in | F | Get out |
| B | Decorate mode at home (X packs, V sells) | Tab | Map and jobs |
| L | Torch, once you own one | T / P / Esc | Chat / party / menu |

First ten minutes: start the Sputta (hold **I**, then **E** for first gear), drive to the depot in town, take a parcel
round, load the boxes into the boot, and buy a reel mower with the money.

## Run it on your computer

Needs Node 22 or newer.

```
npm install
npm run dev        # http://localhost:5173
npm run build      # writes dist/
npm run preview    # serves dist/ locally
```

### Debug mode

Add `?debug` to the address. Esc then has a **Debug** button: teleport, money, time, weather, spawn cars and items,
wear parts out. The overlay shows frame rate, draw calls, ping and traffic; **F3** toggles it in any mode. When the
host has debug mode on, everybody in the party can use it.

## When friends cannot connect: TURN

Finding each other goes through public [Nostr](https://nostr.com) relays, using
[Trystero](https://github.com/dmotz/trystero). After that, browsers talk directly. That works on most home
connections. It can fail when both sides sit behind strict routers: some mobile networks, offices, universities. The
sign is the message that your two networks will not talk to each other directly, for the same person every time.

The fix is a TURN server, a relay both sides can reach. None is included, because somebody has to pay for the
traffic. A party of eight sends very little: about 10 kB/s from the host in our test with eight idle players, more
when everybody drives. To add one:

1. Get one: run [coturn](https://github.com/coturn/coturn) on any small server, or use a hosted TURN service.
2. Put it into `src/net/config.js`:

   ```js
   export const TURN_SERVERS = [
     { urls: 'turn:turn.example.com:3478', username: 'potholm', credential: 'something' },
     { urls: 'turns:turn.example.com:443?transport=tcp', username: 'potholm', credential: 'something' },
   ];
   ```

3. Push. The browser still prefers the direct route and uses TURN only when it must.

Whatever you write there is public, as is everything on a static site. Use credentials that are good for nothing else
and set a quota. The same file has `RELAY_URLS`, in case you would rather use your own Nostr relays.

## Tests

```
npm test                 # roads, handling and game rules, plain Node, about ten seconds
npx playwright install chromium
npm run dev -- --port 5199     # in a second terminal, for the next three
npm run test:solo        # plays every job, buys, furnishes, repairs, sleeps, saves
npm run test:party       # three browsers in one party: late join, passenger, drop-outs, host leaving
npm run test:crowd       # eight browsers in one party, and a ninth that is turned away
npm run test:pwa         # production build under a sub-path: offline, install, update prompt
npm run test:perf        # frame cost with eight players in view
```

The party tests start their own little relay, so they need no internet. To test a build instead of the dev server,
run `npm run build && node tests/serve.mjs dist 4180` and put `URL=http://127.0.0.1:4180/potholm/` in front.

## Change things

| What | Where |
| --- | --- |
| All prices, wages for goods, items, furniture | `src/data/items.js` |
| Cars: engine, gears, weight, grip, shape, colours, price | `src/data/cars.js` |
| Job rules and pay | `src/game/jobs.js` |
| Roads, plots, shops, landmarks | `src/world/layout.js` |
| Radio tunes | `src/audio/tunes.js` |
| TURN and relays | `src/net/config.js` |

[DESIGN.md](DESIGN.md) explains how it all fits together and why.

## Known limits

- Desktop only. Phones and tablets get a friendly note.
- The host's browser is the referee, so the host could cheat. It is a game for friends.
- There is no host migration: when the host leaves, the party ends (saved).
- One saved world per browser. Export it to keep more than one.
- Car damage is dents, paint and engine trouble. Panels do not come off.
- Chrome, Edge and other Chromium browsers are what it was tested in. Firefox and Safari have everything the game
  needs, but were not tried.
- With the picture hidden for a long time, some laptops put the browser to sleep. If the host's machine sleeps, the
  guests are disconnected and can rejoin when it wakes up.
