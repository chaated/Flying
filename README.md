# SkyRush

An open-world flying game about going **fast**: fly like a caped superhero over a
16 × 16 km world of forest, rivers, a lake, a city and snow-capped mountains, and
race a ring course in the style of skyriding races.

Built with [Three.js](https://threejs.org/) + [Vite](https://vite.dev/). Everything
(terrain, trees, city, sounds) is generated in code, so there are no asset files.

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

The route goes from the northern foothills down through the forest, skims across the
lake, climbs to a high ring, dives into the river canyon and follows it under the
bridge, runs a long straight east (a good place to Surge), then threads the city
streets between the towers, and finishes over the southern forest.

## Code map

| File | What it does |
| --- | --- |
| `src/world.js` | Height function and biome layout (river, lake, city area, mountain rim), terrain mesh, water, sky, clouds, lights |
| `src/vegetation.js` | Tens of thousands of instanced trees, split into 1 km chunks for culling |
| `src/city.js` | City grid, towers with a window shader, bridge, collision boxes |
| `src/course.js` | Ring definitions, highlighting, pass detection, timer, guide arrow |
| `src/player.js` | Flight model (`TUNING` holds every speed/handling constant), hero model, chase camera |
| `src/effects.js` | Speed streaks, water spray, Surge and sonic-boom shock rings |
| `src/audio.js` | Procedural WebAudio: wind, Surge, sonic boom, chimes |
| `src/minimap.js` | Top-down map |
| `src/main.js` | Bootstrap, HUD, game loop, bloom |

To add biomes later, change `computeHeight`, the colour rules in `buildTerrain`
(`world.js`) and the tree placement rules in `vegetation.js`. To change the course,
edit the `DEF` list at the top of `course.js`.
