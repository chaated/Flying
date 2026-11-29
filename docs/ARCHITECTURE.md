# SkyRush architecture

This is a guide to how the game is put together, for anyone (human or AI) picking up the
project. The [README](../README.md) covers what the game is and how to run it.
[ROADMAP.md](../ROADMAP.md) covers what's next.

## Big picture

- A browser game in plain ES modules: **Three.js r187** for rendering, **Vite** for the dev
  server and build. There's no framework, no TypeScript and no game engine. The code is about 3.5k lines.
- **Everything is generated in code.** There are no model, texture, image or audio files, and keeping
  it that way is a project rule. Terrain, every material (custom GLSL), the hero model, the
  sound effects and the music are all procedural. The world uses a fixed seed, so it's
  identical every run. Ambient fireworks and the lead melody are random.
- **The design pillars** are *speed* (cruise ≈ 1,080 km/h, Surge past Mach 2, with lots of speed cues)
  and *rule of cool*: psychedelic, neon, dark backgrounds with glowing things. If something looks bad, cut it.

## Startup

`index.html` loads `src/main.js`. It first lets the "Generating world…" text paint, then
dynamically imports the modules. **Importing `world.js` builds the whole height field**
(a 641×641 grid). Startup order:

```
buildWorld(scene)          terrain mesh, plasma sea, sky dome, lights
buildFeatures(scene)       islands, planets, spires, crystals, mushrooms, floaters, knots (+ colliders)
buildCave(scene)           tunnel → geode → tunnel
createExplosions(scene)    GPU particle pool
buildCourse(scene)         rings + guide arrow
createPlayer(scene, camera, renderer)   flight model + hero (hero.js)
createEffects(scene)       streaks, contrails, spray, shock rings
createAudio()              SFX; music.js is created inside audio.init() on the first click
createMinimap(...)
EffectComposer: RenderPass → UnrealBloomPass → OutputPass (NeutralToneMapping)
```

All of this runs synchronously on the main thread, which takes a few seconds. Moving it to
a Worker is on the roadmap.

## The frame loop (`main.js` → `frame()`)

`dt` is capped at 1/20 s. The order matters:

1. `player.update(dt, active)`: input → orientation → speed model → movement in ≤ 6 m substeps
   with collisions → hero pose → chase camera (sets `camera`).
2. `window.__camOverride` (debug/screenshot hook) can replace the camera.
3. Sonic-boom check → `course.update` (timer, ring-pass detection, arrow) → `effects.update` →
   `world.update` (sets the shared shader time `U.uTime`, keeps the sky centred on the camera) →
   `features.update` → `explosions.update` → finale fireworks.
4. Audio: wind follows speed. Music intensity = `speed/380 (+0.12 while racing) (+surge)`, plus a cave flag.
5. HUD (DOM), minimap (2D canvas), then `composer.render()`.

`active` is false while the start overlay is up or pointer lock is released. Input is ignored and
the course timer gets `dt = 0`.

## Coordinates & units

- Metres and seconds. **Y is up.** The world spans `x, z ∈ [-8000, 8000]`, and the sea is at `y = 0`.
- Facing is **-Z** (three.js convention): `yaw = 0` looks toward -Z, and positive pitch is nose up.
- The player orientation is an Euler `(pitch, yaw, roll)` with order `'YXZ'`. Pitch is clamped to ±1.5 rad,
  so there are no loops. This was chosen for controllability.
- The minimap is north-up with -Z at the top.

## World (`world.js`, `layout.js`, `features.js`, `cave.js`)

- **The height field** comes from `computeHeight(x, z)`: fbm hills, terraced mesas, a jagged mountain rim
  past ~60% of the half-size, a carved **river** (`riverX(z)`), a **lake** and a flattened
  bowl for the **crystal spires**. It's sampled into `heights`, and **`groundHeight(x, z)`
  interpolates exactly the rendered triangles**. Use it for anything that must sit on the
  ground or collide with it. `surfaceHeight` = max(ground, sea).
- **`layout.js` is the level design file.** It holds the planets, the three hand-placed "hero" islands,
  the cave path (`CAVE`, two Catmull-Rom curves plus a geode sphere) and the **course**
  (`buildCourse()` returns `{pos, radius}` per ring). Ring heights are clamped so a ring
  never dips into the ground.
- **Scenery avoids the course automatically.** `features.js` asks `distToCourse`,
  `distToCourseXZ` and `courseNearXZ` before placing islands, spires, crystals and mushrooms. Mushrooms
  may overhang the route if their cap is high enough to fly under. If you move the course,
  the scenery rearranges itself. Run `npm test` afterwards.
- **Instancing:** crystals, spires, mushrooms (stem + cap) and floaters are `InstancedMesh`es.
  Islands, planets and the cave are individual meshes.

## Shaders (`shaders.js`)

- `U` holds **shared uniforms**: `uTime`, fog colour/near/far, light direction. Every custom
  material references the same objects, so updating `U.uTime` animates everything.
- `COMMON` is the GLSL shared by all materials: `pal()` (a cosine rainbow palette), `vnoise`/`fbm3`
  (value noise) and `applyFog()`. The custom materials do their own fog; they don't use three.js's.
- `makeMaterial(kind, { uniforms, spin, ...materialParams })` builds a `ShaderMaterial` from
  one shared vertex shader (instancing-aware; `spin: true` rotates each instance in the
  shader) and a fragment body from `BODIES`: `crystal`, `terrain`, `sea`, `mushroomCap`,
  `mushroomStem`, `island`, `planet`, `saturnRing`, `lightfall`, `caveInner`, `rock`.
- **Colour pipeline:** shaders output linear HDR. `OutputPass` applies Neutral tone mapping
  and sRGB conversion. Bloom threshold is 0.8: anything brighter glows. **Keep base colours very
  dark** (≈0.01–0.05 linear) and let lines, rims and highlights exceed 1.0. That contrast is
  the whole look. The sky is a separate `ShaderMaterial` in `world.js` (nebula, stars, two
  analytic ringed planets).
- **Lights only affect the hero** (Standard/Physical materials). World shaders hard-code their
  own lighting from `uLight`.

## Collision

- **Terrain:** clamp to `groundHeight + 2.2` (slide, lose speed by impact angle). The sea surface is a floor.
- **`colliders.js`:** vertical **cylinders** (spires, mushroom stems and caps, island bodies) and
  **spheres** (planets), in a 250 m spatial hash. `resolveShapes(pos, pad)` pushes the player out
  and returns a normal. The player then slides and loses speed.
- **The cave (`cave.js` → `resolveCave`)** has special rules. Inside the tunnel/geode volume the
  player is kept *in*. Leaving is only allowed through the two open mouths. From outside,
  the rock shell is solid except at the mouths. It keeps an `inCave` flag between frames.
  Collision uses the full curves; the rendered tunnels are trimmed where they meet the geode.
- **Not solid** (on purpose or for now): crystals, floaters, torus knots, saturn rings, lightfalls.

## Player & hero (`player.js`, `hero.js`)

- `TUNING` in `player.js` holds every handling constant (cruise 300 m/s, Surge +420 m/s, 3 charges,
  5 s recharge, gravity assist when diving, max 1,400 m/s).
- Speed is a scalar. `moveDir` eases toward the facing direction. Strafe and vertical movement are a separate
  `lateral` velocity. Movement is integrated in substeps of ≤ 6 m so nothing tunnels through walls.
- **Chase camera:** slerps toward the player's orientation (not position), so there's no positional lag at
  high speed. Offset and FOV widen with speed. It pulls in tight inside the cave.
- **`hero.js`:** a procedural rocket-pack astronaut with a jointed rig. The `root` is oriented by the player.
  `body` leans between upright (hover) and flat (flight). Limb joints are posed every frame
  from speed, turn rate, brake, strafe/vertical input and Surge, using damped targets. The jet flames are
  additive cone shaders. `nozzleWorld(i)` gives the contrail anchors. The hero has its own small
  PMREM environment map for chrome and iridescence.

## Course (`course.js`)

- Rings are built from `COURSE` in `layout.js`. Each ring's normal is the average of the directions in and out.
- **A pass** = the segment from last frame's position to this frame's crosses the next ring's plane within 1.12×
  its radius (or you come within 0.5× of the centre). Only the *next* ring counts.
- Ring 0 starts the timer, and the last ring finishes. The best time is stored in `localStorage` under
  `skyrush.best.cosmic1`. Bump the key if the course changes enough that old times are meaningless.
- Callbacks `onStart`, `onPass` and `onFinish` are wired in `main.js` (chimes, Surge refund, fireworks).

## Effects (`effects.js`, `explosions.js`)

- **Speed streaks:** 520 world-space points around the camera, drawn as lines stretched along velocity.
- **Contrails:** two ribbons from the rocket nozzles. They fade near the camera so the chase view stays clear.
- **Spray** over the plasma sea, and **shock rings** that ride along with the player (Surge and sonic boom).
- **`explosions.js`:** a 60k-particle GPU pool. Positions are computed in the vertex shader from
  spawn time and velocity, so the CPU only writes particles when they spawn. Each explosion also makes an additive shock sphere.
  `explode(pos, scale, hue)` is used for ambient fireworks, ring bursts and the finish.

## Audio (`audio.js`, `music.js`)

- The `AudioContext` is created on the first "Click to fly" (autoplay rules). `audio.js` holds the SFX
  (wind, Surge, sonic boom, chimes, impacts) and owns `music.js`.
- **`music.js`** is a lookahead sequencer: `setInterval` 25 ms, scheduling 180 ms ahead in
  16th notes at 116 BPM. The voices are built from oscillators and generated noise. It has busses (pads → phaser,
  arp → delay, drums, bass, lead, bells), a convolution reverb with a generated impulse, a ping-pong
  delay, and kick-driven pumping on the pads.
- **Song:** D minor, a 32-bar `A A B A` form, 2 bars per chord (see `PROG`). Lead phrases are
  composed per 8 bars from `LEAD_SCALE` and avoid minor-9th clashes. Layers come in at
  intensity thresholds (see `playStep`). `setCave` muffles the mix. `chordFreqs()` lets the SFX play
  in key. `music.offline` exposes the scheduler so the song can be rendered with an
  `OfflineAudioContext`, which is how `npm run music` tests it.

## Debug hooks

- `window.__game` → `{ player, course, camera, scene, restart, renderer, worldMod, layoutMod, explosions }`.
  The test tools drive the game through this, for example the autopilot calls `player.update` directly.
- `window.__camOverride = (camera, player) => {...}` replaces the camera each frame (screenshots).
- Both are always on right now. The roadmap has them moving behind a `?debug` flag; update `tools/` if you do that.

## Verifying changes

There are no unit tests. Verification is end-to-end in headless Chromium using a software renderer
(SwiftShader). Expect about 1 FPS and judge visuals, not performance. See `tools/`:

| Command | What it checks |
| --- | --- |
| `npm test` | Builds, loads, no console errors, then the autopilot flies all rings including the cave, with no collisions |
| `npm run screenshots` | Captures every course set piece and hero poses into `artifacts/screenshots/` |
| `npm run music [-- secs]` | Renders the soundtrack offline: loudness, no NaN, no clipping, chord tones, plus `artifacts/soundtrack.wav` |

On a fresh machine, run `npx playwright install chromium` once.

## How to…

- **Tune handling:** change `TUNING` in `player.js`. Then fly it, and run `npm test` (the autopilot
  brakes near rings, so big speed changes may need its thresholds adjusted).
- **Edit the course:** change `buildCourse()` in `layout.js`. Run `npm test` (does the autopilot
  finish with no collisions?) and `npm run screenshots` (the ring indices in that tool are
  hard-coded per set piece, so update them).
- **Add a set piece:** put its position in `layout.js`, build it in `features.js` (or its
  own module like `cave.js`), register colliders, and keep other scenery away from it (`farFromBigThings`).
- **Add a material:** add a `BODIES` entry in `shaders.js` and build it with `makeMaterial`. Use
  `applyFog`, keep the base colour dark and the highlights bright.
- **Add a sound:** add a voice function in `audio.js` (SFX) or `music.js` (musical). Build it from
  oscillators and noise only. For musical SFX, use `music.chordFreqs()` to stay in key.
