# CLAUDE.md

Guidance for AI agents (and humans) working on this repo. Read this first, then
`docs/ARCHITECTURE.md` for how the game is put together, and `ROADMAP.md` for priorities.

## What this is

**SkyRush** is a psychedelic open-world flying game in the browser (Three.js + Vite, plain JS).
You're a retro rocket-pack astronaut flying absurdly fast through a neon world and racing a
27-ring course modelled on WoW skyriding races: a guide arrow to the next ring, and a speed-boost
ability called Surge.

## Project rules (from the owner)

1. **No asset files.** Models, textures, sounds and music are all generated in code. Don't add
   `.png/.glb/.wav/.mp3` etc. to the game. Generated test output goes in `artifacts/`, which is gitignored.
2. **Speed is the core appeal.** Changes shouldn't make flying feel slower or more sluggish.
3. **Rule of cool.** A psychedelic, neon, dark-with-glow look. If something looks bad, remove it rather than
   keeping it for completeness.
4. Keep `ROADMAP.md` current: tick items off, add discovered tech debt. Keep `README.md` and
   `docs/ARCHITECTURE.md` accurate when you change structure, controls or conventions.

## Commands

```bash
npm install
npm run dev            # play at http://localhost:5173
npm run build          # static build in dist/
npm test               # build + headless load + autopilot flies the whole course (must pass)
npm run screenshots    # artifacts/screenshots/*.png, a tour of every set piece + hero poses
npm run music          # offline soundtrack render + checks → artifacts/soundtrack.wav
```

The tools need Playwright's Chromium (`npx playwright install chromium` on a new machine).
Rendering is software (SwiftShader, about 1 FPS), so **screenshots are for judging look, not
performance**. Nobody has tested on a real GPU yet (see ROADMAP P0).

## Before you call a change done

- `npm test` passes. It catches console errors, a course that can't be completed, and scenery
  blocking the racing line.
- **Visual changes:** run `npm run screenshots` and actually look at the images.
- **Audio changes:** run `npm run music` and check levels, clipping and the chord checks.
- **Handling or course changes:** the autopilot in `tools/check.mjs` may need its braking thresholds adjusted.

## Where things live (short version)

| Want to change… | Look in |
| --- | --- |
| Handling / speeds / Surge | `TUNING` in `src/player.js` |
| The course route, planets, hero islands, cave path | `src/layout.js` |
| Terrain shape, river, lake, sky | `src/world.js` |
| Scenery placement (islands, spires, crystals, mushrooms) | `src/features.js` |
| Any surface's look/colours | `BODIES` in `src/shaders.js` |
| The astronaut model and its animation | `src/hero.js` |
| Rings, timer, guide arrow | `src/course.js` |
| Music | `src/music.js` |
| SFX | `src/audio.js` |
| HUD / menu markup and style | `index.html`, `src/style.css`, HUD code in `src/main.js` |

## Gotchas

- **Importing `src/world.js` generates the whole height field** (a side effect at module load).
  Anything that needs ground heights imports it. Use `groundHeight()`, which matches the
  rendered triangles exactly, not `computeHeight()`.
- **Brightness:** world shaders output linear HDR into a bloom + Neutral tone mapping pipeline.
  Base colours must stay very dark (≈0.01–0.05) or the screen washes out. This happened
  several times during development. Glow comes from values > 1.
- **Scenery placement depends on the course.** Moving rings in `layout.js` rearranges the
  islands, spires and mushrooms.
- **The cave has special collision** (`resolveCave` keeps you inside the tunnels). The player's
  `inCave` flag also tightens the camera and muffles the music.
- **Facing is -Z** and Y is up. The player uses Euler order `'YXZ'`; pitch is clamped to ±1.5.
- **Three.js r187 API:** `iridescenceThicknessRange` is replaced by
  `iridescenceThicknessMinimum/Maximum`. Watch the console for deprecation warnings;
  `npm test` fails on console warnings.
- **Test hooks:** `window.__game` and `window.__camOverride` are used by `tools/`. Don't remove them
  without updating the tools.
- **The best-time `localStorage` key** is `skyrush.best.cosmic1`. Bump it if the course changes meaningfully.

## Git

Work on feature branches. Commit messages explain the *why*. Don't commit `artifacts/`, `dist/`
or `node_modules/`.
