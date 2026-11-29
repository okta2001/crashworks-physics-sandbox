# Crashworks — Physics Sandbox Yard

[![built for make.fun](https://img.shields.io/badge/built%20for-make.fun-orange)](https://make.fun)

A physics sandbox game that runs entirely in the browser, built on a
hand-rolled rigid-body engine (boxes and circles, stacking, friction,
sleeping, explosions) written for this entry — no libraries, no network.

## Play

Open `game/index.html` in a browser (or `node serve.ts` and visit
http://localhost:8080).

- Pick a part — crate, plank, beam, post, ball, wheel, boulder, TNT or the
  gold crate — and click the yard to drop it in.
- Drag parts around, drop a bomb, flip gravity, or clear the yard and start
  over.
- Load a scene (Tower, Bridge, Pyramid, Empty yard) or take on a goal:
  Topple the Tower, Basket Shot, Bridge Drop.

## Layout

- `game/src/physics.js` — the rigid-body engine (reference-face contact
  clipping, Jacobi impulse iterations, sleeping).
- `game/src/parts.js` — the part catalog and how each part is drawn.
- `game/src/scenes.js` — the yard, the showcase builds and the challenges.
- `game/src/game.js` — rendering, toolbar, tools, explosions and the
  screenshot scenes.
- `main.ts` — hands the game in: copies `game/` and `screenshots/` to the
  output and writes the dossier.
