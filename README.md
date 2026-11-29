# SkyRush

A psychedelic open-world flying game about going **fast**. Fly as a retro
rocket-pack astronaut through a 16 × 16 km world of neon contour-lined hills, plasma seas,
floating islands, ringed planets, giant glowing mushrooms, crystal spires and a
floating cave, and race a ring course in the style of skyriding races.

Built with [Three.js](https://threejs.org/) + [Vite](https://vite.dev/). Everything
(world, shaders, effects, sounds) is generated in code, so there are no asset files.

## Run it

```bash
npm install
npm run dev      # open the printed URL (http://localhost:5173)
```

`npm run build` writes a static build to `dist/` that you can host anywhere.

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
| M | Mute |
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
| `src/audio.js` | Procedural WebAudio: wind, Surge, sonic boom, chimes |
| `src/minimap.js` | Top-down map |
| `src/main.js` | Bootstrap, HUD, game loop, bloom |

To change the course, edit `buildCourse` in `layout.js`. Scenery is placed so it
stays clear of the route automatically. To change the look, the colour and
pattern rules are in `shaders.js`.
