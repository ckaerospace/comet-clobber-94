# Comet Clobber '94

**COMET CLOBBER!** is a browser remake that plays like the 1994 Windows classic. It runs on desktop, iPhone and Android, installs as a PWA and works offline.

> A tribute to a 1994 Windows game. Not affiliated.

* The rules, constants and level progression follow the original. See [docs/mechanics.md](docs/mechanics.md) for the source citations.
* All art is new: `tools/render_sprites.py` ray-traces the ships, saucer, pests, rocks, explosions and backdrop with numpy. All sounds are synthesised live with WebAudio.
* The game is a static site with no build step, in `public/`.

## Play

| | |
|---|---|
| Player 1 | ← → rotate, ↑ thrust, Space fire, Right Ctrl special (solo: also A/D/W, ↓/Shift) |
| Player 2 | A D rotate, S thrust, Left Shift fire, Left Ctrl special |
| Player 3 | Numpad 4 6 rotate, 8 thrust, 0 fire, 2 special |
| Player 4 | J L rotate, I thrust, K fire, U special |
| Game | Enter start, 1–4 start with N players, P / Esc pause |
| Touch | Drag on the left half to steer (the ship turns toward the stick; push to the rim to thrust). FIRE and the four special buttons sit on the right. True multitouch. |
| Gamepad | Stick or d-pad rotates, up / RT thrusts, A fires, B special, Start pauses |

## Phone multiplayer

Up to 4 people can share one match, each on their own phone. One phone hosts and runs the game. The others join with a short room code.

The existing static site stays the frontend. Live sessions also need the small relay in `relay/server.mjs`. That relay only forwards messages; it does not simulate the game. It is ready to deploy later as a Render web service (`node relay/server.mjs`, listening on `0.0.0.0:$PORT`). Do not point the live site at a relay until that service exists.

Set the relay address in `public/js/config.js` (`RELAY_URL`, a `wss://` URL). Until then, Host and Join explain that online play is not set up, and same-device play is unchanged.

Local online try-out:

```sh
npm run dev            # static site on :8080 and relay on :8787
# then open http://localhost:8080/?relay=ws://127.0.0.1:8787
```

## Develop

```sh
npm install
npx playwright install --with-deps chromium webkit
npm run serve          # http://localhost:8080
npm run relay          # local relay on :8787
npx playwright test    # iPhone 14 (WebKit), Pixel 7 (Chromium), desktop 1440x900
npm run test:relay     # relay host/join/drop checks
BASE_URL=https://… npx playwright test   # smoke-test a deployment
python3 tools/render_sprites.py          # re-render all art into public/assets
```

When you change any cached file, bump `VERSION` in `public/sw.js`.

## Licence

The code and art in this repository are MIT licensed. The original game belongs to its author. This project contains none of its files.
