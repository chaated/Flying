# SkyRush

A psychedelic open-world flying game about going **fast**. Fly as a retro
rocket-pack astronaut through a 16 × 16 km world of neon contour-lined hills, plasma seas,
floating islands, ringed planets, giant glowing mushrooms, crystal spires and a
floating cave, and race a ring course in the style of skyriding races.

Built with [Three.js](https://threejs.org/) + [Vite](https://vite.dev/). Everything
(world, shaders, effects, sound effects *and the music*) is generated in code, so there are
no asset files.

## Run it

```bash
npm install
npm run dev      # open the printed URL (http://localhost:5173)
```

`npm run build` writes a static build to `dist/` that you can host anywhere.

**Play in the browser:** https://chaated.github.io/Flying/. Every push to the main branch
redeploys it through `.github/workflows/deploy.yml` (GitHub Pages, with Source set to "GitHub Actions").
A desktop browser with a mouse is needed; there are no touch controls yet.

**Project status:** playable prototype. There's one open world, one 27-ring course, one ability
(Surge), keyboard and mouse controls, and a procedural soundtrack. It hasn't been tested on
real GPUs yet. That's the top item in [ROADMAP.md](ROADMAP.md).

## Documentation

| File | For |
| --- | --- |
| [README.md](README.md) | What the game is, running it, controls, code map |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How it works: startup, frame loop, world gen, shaders, collision, hero rig, audio, how-tos |
| [ROADMAP.md](ROADMAP.md) | Priorities: planned features, abilities, controller support, known tech debt |
| [CLAUDE.md](CLAUDE.md) | Project rules, commands and gotchas for AI agents and new contributors |

## Development & testing

```bash
npx playwright install chromium   # once, on a new machine
npm test              # build + headless load + autopilot flies the whole course (no errors, no collisions)
npm run screenshots   # tour of every set piece + hero poses → artifacts/screenshots/
npm run music         # offline soundtrack render + loudness / clipping / harmony checks → artifacts/soundtrack.wav
```

The tools run headless Chromium with software WebGL, so they're good for checking that
things work and how they look, but not for measuring performance.

## Controls

| Input | Action |
| --- | --- |
| Mouse | Steer (pointer is locked; Esc to pause) |
| W | Fly forward (cruise ≈ 1,080 km/h) |
| S | Brake / slow to a hover |
| A / D | Strafe |
| Space / Ctrl (or C, Q) | Up / down |
| **Shift / E / right mouse** | **Surge**: big speed boost, 3 charges, one recharges every 5 s |
| R | Restart the course |
| I | Invert mouse Y |
| M | Mute everything |
| N | Music on / off |
| Arrow keys | Steer without the mouse |

## The course

- Fly through the green **START** ring to start the timer. The **gold** ring is your
  next ring, the **blue** one is the ring after it, and the **magenta** one is the finish.
- The gold arrow above your character always points at the next ring. The minimap
  shows the whole route.
- Each ring you pass gives you back one Surge charge.
- Diving builds speed and climbing costs some. Surge stacks on top of that, so
  diving while Surging gets you well past Mach 2.
- Your best time is saved in your browser.

The route:

1. From the start you thread the gap between a ringed planet and its rings.
2. You dive to skim the plasma lake, fly under a floating island and through a falling column of light.
3. Into the floating cave: a twisting tunnel opens into a giant crystal geode, then a second tunnel takes you out.
4. You follow the plasma river, then punch through another planet's rings.
5. A slalom through the crystal spires, then low under the caps of the giant mushrooms.
6. The finish is in the gap of the ring around the last floating island, and it ends with fireworks.

## Code map

| File | What it does |
| --- | --- |
| `src/shaders.js` | Shared shader library (palette, noise, fog) and every custom material: terrain, sea, crystal, mushroom, island, planet, saturn ring, light column, cave |
| `src/world.js` | Height field (river, lake, mesas, spiky mountain rim), terrain, plasma sea, nebula sky with ringed planets |
| `src/layout.js` | Positions of the set pieces (planets, hero islands, cave path) and the course route |
| `src/features.js` | Crystal clusters, giant mushrooms, floating islands, planets, crystal spires, spinning floaters, torus knots |
| `src/cave.js` | The tunnel → geode → tunnel cave: geometry and its collision |
| `src/colliders.js` | Cylinder and sphere obstacles in a spatial grid |
| `src/course.js` | Ring highlighting, pass detection, timer, guide arrow |
| `src/player.js` | Flight model (`TUNING` holds every speed/handling constant), collisions, chase camera |
| `src/hero.js` | The rocket-pack astronaut: procedural model, jointed rig, jet flames, and the pose logic for hover, cruise, turns, braking and Surge |
| `src/effects.js` | Speed streaks, rainbow trail, plasma spray, Surge and sonic-boom shock rings |
| `src/explosions.js` | GPU particle fireworks (ambient, ring bursts, finish finale) |
| `src/audio.js` | Procedural WebAudio sound effects: wind, Surge, sonic boom, ring chimes (tuned to the current chord) |
| `src/music.js` | Generative space-psych soundtrack (see below) |
| `src/minimap.js` | Top-down map |
| `src/main.js` | Bootstrap, HUD, game loop, bloom |
| `tools/` | Test and inspection scripts behind `npm test`, `npm run screenshots` and `npm run music` |

To change the course, edit `buildCourse` in `layout.js`. Scenery is placed so it
stays clear of the route automatically. To change the look, the colour and
pattern rules are in `shaders.js`.

## The soundtrack

`src/music.js` is a small synth studio and sequencer written in Web Audio. It uses no samples.

- **Instruments:** detuned-saw pads, a square/saw arpeggio, a saw + sine-sub bass,
  synthesized kick, snare, hats and crash, FM "star twinkle" bells, and a gliding
  vibrato lead.
- **Effects:** a convolution reverb whose impulse is generated noise, a
  stereo ping-pong delay, a 4-stage sweeping phaser, and kick-driven pumping on the pads.
- **Song:** 116 BPM in D minor, with a 32-bar A A B A form. The B section
  borrows Gm9 → E♭maj7♯11 → B♭maj9 → A7sus4 for a trippy lift. The lead melody is
  composed fresh every time it comes around, and it avoids clashing with the chord.
- **Reactive:** intensity follows your speed. Hovering gives you pads and a sparse
  arp. Cruising adds hats, bass and the kick, and flat-out racing gives you the full groove with
  snare fills. Inside the cave the mix goes muffled and echoey and the bells multiply.
  Ring chimes are tuned to whatever chord is playing.

See [ROADMAP.md](ROADMAP.md) for planned work, priorities and known tech debt, and
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how everything fits together.
