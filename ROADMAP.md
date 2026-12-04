# SkyRush roadmap

This file tracks what's left to build, fix and clean up, in priority order. Tick items off
as they land, and add new ones where they fit.

**Priority key**

- **P0**: blocks a good first-play experience. Do these first.
- **P1**: the next big wins for fun and feel.
- **P2**: worthwhile, but after P1.
- **Ideas**: parked. Not committed to yet.

---

## P0: verify on real hardware & fix what that turns up

All visual and performance tuning so far was done in a headless software renderer,
and the soundtrack was checked by analysing an offline render, not by ear in-game.
Real-machine testing comes before anything else.

- [ ] **Play on real GPUs** (a mid-range laptop with integrated graphics, and a gaming desktop) and record FPS
      at the start, the mushroom field, the crystal spires and inside the cave.
- [ ] **Add a graphics quality setting** (Low / Medium / High), driven by whatever the FPS
      numbers show. Likely knobs:
  - render pixel ratio (currently capped at 1.5)
  - bloom on or off
  - fog distance and draw distance
  - noise detail in the sea, terrain and sky shaders (`fbm3` runs per pixel, and the sea nests it)
  - particle counts (explosions emit up to ~1,800 particles each; there are 1,400 floaters)
  - island mesh detail (46 islands at icosahedron detail 5, about 20k triangles each)
- [ ] **Check brightness and contrast on a normal monitor.** The look was tuned from screenshots, and the
      bloom threshold and fog color in `src/shaders.js` / `src/main.js` may need another pass.
- [ ] **Check mouse feel**: sensitivity, the pitch clamp, and how hard turns are inside the
      cave tunnel. Pointer lock was never exercised in testing.
- [ ] **Show loading progress.** World generation runs on the main thread and takes several seconds
      (about 6–10 s in software rendering). At minimum, show progress; see "Move world gen to a Worker" under tech debt.
- [ ] **Browser coverage**: Chrome, Firefox, Safari. Watch for audio autoplay rules, pointer lock
      quirks, and top-level `await` support.

## P1: gameplay & feel

### Controls
- [ ] **Gamepad support** through the Gamepad API:
  - left stick steers (pitch/yaw), right stick strafes and climbs
  - right trigger is throttle, left trigger is brake, A or right bumper is Surge
  - add dead zones and a response curve, plus a stick-sensitivity setting
  - polling can live in `player.js` next to the keyboard input
- [ ] **Settings menu**: mouse sensitivity, invert Y (currently only the `I` key), FOV range,
      music and SFX volume sliders, graphics quality. Save it all in `localStorage`.
- [ ] **Key rebinding** (follows naturally from the settings menu).
- [ ] **Touch / mobile controls** (virtual stick plus a Surge button). Lower priority than gamepad.

### Abilities
Surge is the only ability right now (3 charges, 5 s recharge, and every ring refunds a charge).
Candidates, roughly in order of how much fun each adds for the effort:
- [ ] **Barrel roll / dodge**: a quick sideways dash with a spin animation and a short
      collision grace period.
- [ ] **Sky Slam**: a fast dive straight down that turns height into speed, with a shockwave
      and an explosion if you pull out close to the ground.
- [ ] **Slipstream**: flying close behind your own ghost (see Racing), or through rings in
      quick succession, builds a meter that boosts top speed.
- [ ] **Overdrive**: a long-cooldown ultimate. Several seconds of unlimited Surge, with
      the music jumping to its peak section and the screen going extra psychedelic.
- [ ] **Grapple / slingshot**: hook onto planets or islands and swing around them.
- [ ] Ability bar UI to go with these. Decide whether abilities share one "vigor" pool (like WoW
      skyriding) or each has its own cooldown.

### Racing
- [ ] **Ghost replay** of your best run. Record position and rotation every 0.1 s and play
      it back as a translucent astronaut.
- [ ] **Split times** at every ring, compared to your best: green or red delta in the HUD.
- [ ] **Medals** (bronze / silver / gold / "rule of cool"), with par times per course.
- [ ] **Countdown start** as an option (3-2-1-GO), as an alternative to flying through the START ring.
- [ ] **Missed-ring feedback**: if you pass a ring without going through it, flash a "MISSED"
      marker and offer to auto-respawn at the last ring you made.
- [ ] **More courses**. `src/layout.js` holds a single course. Move courses into data
      (a list of points plus set-piece references) so several can coexist, then add a
      course select screen. Ideas: a cave-only time trial, a planet-ring gauntlet,
      a crystal spire slalom, a long "grand tour".

### Open world
- [ ] **Things to find while free-flying**: collectible orbs, hidden rings, secret caves.
- [ ] **Random world events** beyond fireworks: meteor showers, a giant space whale
      drifting past, aurora storms.
- [ ] **Teleport to a course start** from the map, instead of only via `R`.

## P2: content & polish

- [ ] **More biomes** (the original brief said biomes can change later). The world is shaped
      by `computeHeight` in `world.js`, the feature placement in `features.js` and the shader
      colours in `shaders.js`. Candidates: crystal desert, inverted sky-ocean, gas-giant
      cloudscape, neon city ruins.
- [ ] **Hero customization**: suit, visor and jet colors, and alternative helmets. `hero.js`
      is procedural, so this is mostly exposing parameters.
- [ ] **More hero animation**: a landing / perching pose, a loop-the-loop flourish, a celebratory
      spin on finishing, and the head tracking the next ring.
- [ ] **Music**: more song sections or keys per biome or course; a finish "victory" phrase;
      a riser that builds as you approach the last ring; per-course tempo. Optionally a
      stinger on Surge that's locked to the beat.
- [ ] **Sound effects**: whoosh-bys when passing close to objects (Doppler), cave
      echo on effects, a distinct sound for each ability.
- [ ] **Speed feel**: a radial blur or chromatic aberration pass at very high speed. Make the contrails
      easier to see in the chase view (they mostly show when turning).
- [ ] **Minimap**: player-centred rotating mode and zoom; show the cave route more clearly.
- [ ] **Photo mode** (freeze time, free camera). The screenshot hook in `main.js` could become this.
- [x] **Deploy**: a GitHub Pages workflow so the game is playable from a link
      (https://chaated.github.io/Flying/, `.github/workflows/deploy.yml`).

---

## Tech debt & known issues

### Correctness / gameplay
- [ ] **Collision shapes are approximations.** Island bodies are vertical cylinders, so the
      tapered rock underneath isn't solid near its tip and the cylinder sticks out past it
      in other places. Crystals, floaters and torus knots have no collision at all, so you
      fly through them. Planet rings are pass-through on purpose. Decide per feature what
      should be solid.
- [ ] **Ring detection only checks the next ring.** Skipped rings force you to backtrack; that's
      fine for now, but it should get the missed-ring UX above.
- [ ] **Escape pauses by releasing pointer lock**, and there's no real pause menu. The
      music keeps playing while paused (probably fine; make it a setting).
- [ ] **Music timing can drift when frames run long.** The sequencer schedules notes 180 ms ahead from a
      `setInterval` on the main thread. Heavy frames can starve it (seen in software rendering).
      Fix: use an `AudioWorklet` or a Worker-driven clock, or a longer lookahead.

### Code health
- [x] **Automated end-to-end checks.** `npm test` (load + autopilot course run),
      `npm run screenshots` and `npm run music` (offline render + harmony checks) live in `tools/`.
- [ ] **No CI yet.** Run `npm test` and `npm run music` on every push in GitHub Actions. Playwright
      needs `npx playwright install --with-deps chromium`, and software WebGL makes `npm test` take about a minute.
- [ ] **Hard-coded tool data.** `tools/screenshots.mjs` hard-codes ring indices per set piece, and the
      autopilot's braking thresholds assume the current `TUNING`. Derive them from `layout.js` instead.
- [ ] **No linter or formatter.** Add ESLint and Prettier.
- [ ] **Move world gen to a Worker.** The heightfield, tree/crystal/mushroom placement and
      collision data are generated synchronously at startup. Do it in a Web Worker
      (or cache it), and transfer the typed arrays back.
- [ ] **Move `crystalGeometry` to a shared module.** It lives in `cave.js` but `features.js`
      imports it from there; it belongs in a shared geometry module.
- [ ] **Remove hardcoded values.** The HUD surge pip divides by a literal `5`
      (`main.js`) instead of `TUNING.surgeRecharge`. Look for similar duplicated constants.
- [ ] **Allocations in the per-frame hot paths.** `player.update` makes a new `Vector3` for
      strafe every frame, the contrails `clone()` a point every frame, and every explosion
      creates a new `ShaderMaterial` for its shock sphere. Pool and reuse these.
- [ ] **Too many draw calls.** 46 island meshes, 4 planets plus their rings, and the cave pieces are
      all separate draw calls. Merge or instance them where it's easy.
- [ ] **Bundle size.** three.js alone is over 500 kB minified (Vite warns). Consider manual chunking
      and/or importing only the needed three.js modules.
- [ ] **Remove or gate the debug hook.** `window.__game` and `window.__camOverride` are always on.
      Keep them behind a `?debug` URL flag (and have `tools/` load the page with `?debug`).
- [ ] **Tune the shaders in one place.** Colour and brightness constants are scattered across the
      shader bodies in `shaders.js`, `world.js` (sky) and `hero.js` (flames). Pull the
      main ones into named uniforms or constants so the look can be retuned in one place.
