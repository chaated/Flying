// Where the big set pieces are, and the course that strings them together.
// Features (islands, spires, mushrooms) read the course path so they never
// block it.
import * as THREE from 'three';
import { surfaceHeight, riverX, SPIRES } from './world.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ---- Ringed planets you can fly through the rings of.
export const PLANETS = [
  { c: V(0, 620, 4000), r: 230, ring: [400, 780], normal: V(0.3, 0.12, 1).normalize(), hue: 0.05 },
  { c: V(-400, 440, -2350), r: 190, ring: [330, 660], normal: V(0.15, 1, 0.3).normalize(), hue: 0.55 },
  { c: V(-3600, 1500, 1200), r: 520, ring: [800, 1500], normal: V(-0.3, 1, 0.4).normalize(), hue: 0.82 },
  { c: V(4200, 1900, -300), r: 380, ring: [600, 1100], normal: V(0.6, 1, -0.2).normalize(), hue: 0.3 },
];

// ---- Hand-placed islands used by the course.
export const HERO_ISLANDS = [
  { x: 2300, y: 560, z: 2200, r: 380, hue: 0.62, depth: 0.55 },                  // fly under it
  { x: 1550, y: 900, z: 1500, r: 300, hue: 0.12, fall: [1750, 1650] },          // lightfall
  { x: -700, y: 640, z: -3150, r: 260, hue: 0.9, saturn: { inner: 420, outer: 700, normal: V(1, 0.55, 0.1).normalize() } },
];

// ---- The floating cave: tunnel -> geode chamber -> tunnel.
export const CAVE = {
  radius: 58,
  geode: { c: V(0, 560, 200), r: 340 },
  tube1: [V(1180, 430, 1290), V(1000, 450, 1050), V(760, 560, 820), V(470, 520, 560), V(200, 560, 340)],
  tube2: [V(-200, 560, 60), V(-450, 490, -180), V(-700, 430, -330), V(-1000, 380, -420), V(-1320, 330, -520)],
};
CAVE.curve1 = new THREE.CatmullRomCurve3(CAVE.tube1, false, 'centripetal');
CAVE.curve2 = new THREE.CatmullRomCurve3(CAVE.tube2, false, 'centripetal');

const agl = (x, z, h) => surfaceHeight(x, z) + h;

function inSaturnGap(island, from) {
  // A point inside the gap between island and its saturn ring, on the side facing `from`.
  const c = V(island.x, island.y, island.z);
  const n = island.saturn.normal;
  const v = from.clone().sub(c);
  v.addScaledVector(n, -v.dot(n)).normalize();
  return c.addScaledVector(v, island.r + (island.saturn.inner - island.r) * 0.55);
}

// [position, radius]
function buildCourse() {
  const P0 = PLANETS[0], P1 = PLANETS[1];
  const pts = [];
  const add = (p, r = 34) => pts.push({ pos: p, radius: r });

  add(V(0, 700, 5000), 42);                                   // START
  {
    // Through the gap between the first planet and its ring.
    const n = P0.normal; const v = V(0, 1, 0); v.addScaledVector(n, -v.dot(n)).normalize();
    add(P0.c.clone().addScaledVector(v, 315), 40);
  }
  add(V(1250, agl(1250, 3800, 34), 3800));                    // dive to the plasma lake
  add(V(1700, agl(1700, 3450, 30), 3450));
  add(V(2150, agl(2150, 3050, 34), 3050));
  add(V(2300, 250, 2200), 38);                                // under the floating island
  add(V(1750, 330, 1650), 40);                                // through the lightfall
  add(CAVE.curve1.getPoint(0.02), 46);                        // cave mouth
  add(CAVE.curve1.getPoint(0.55), 44);
  add(CAVE.geode.c.clone(), 70);                              // geode chamber
  add(CAVE.curve2.getPoint(0.45), 44);
  add(CAVE.curve2.getPoint(0.98), 46);                        // cave exit
  add(V(riverX(-900), agl(riverX(-900), -900, 30), -900));    // plasma river
  add(V(riverX(-1500), agl(riverX(-1500), -1500, 30), -1500));
  add(V(-1600, agl(-1600, -2000, 60), -2000));
  // Punch through the low planet's ring.
  {
    const n = P1.normal; const v = V(0, 0, 1); v.addScaledVector(n, -v.dot(n)).normalize();
    add(P1.c.clone().addScaledVector(v, (P1.ring[0] + P1.ring[1]) / 2), 42);
  }
  add(V(800, agl(800, -1900, 60), -1900));
  // Crystal spire slalom.
  const S = SPIRES;
  add(V(S.x - 650, agl(S.x - 650, S.z + 150, 70), S.z + 150));
  add(V(S.x - 300, agl(S.x - 300, S.z - 120, 90), S.z - 120));
  add(V(S.x + 80, agl(S.x + 80, S.z + 200, 70), S.z + 200));
  add(V(S.x + 420, agl(S.x + 420, S.z - 60, 100), S.z - 60));
  add(V(S.x + 300, agl(S.x + 300, S.z - 480, 70), S.z - 480));
  add(V(S.x - 150, agl(S.x - 150, S.z - 560, 80), S.z - 560));
  // Low under the giant mushrooms.
  add(V(1400, agl(1400, -3100, 36), -3100));
  add(V(800, agl(800, -3500, 32), -3500));
  add(V(150, agl(150, -3550, 40), -3550));
  // Finish: through the ring around the last island.
  const last = pts[pts.length - 1].pos;
  add(inSaturnGap(HERO_ISLANDS[2], last), 50);
  // Never let a ring dip into the ground or sea.
  for (const p of pts) p.pos.y = Math.max(p.pos.y, surfaceHeight(p.pos.x, p.pos.z) + p.radius + 10);
  return pts;
}

export const COURSE = buildCourse();

// Distance from a point to the course polyline (xz + y), used to keep scenery off the route.
export function distToCourse(p) {
  let best = Infinity;
  const a = new THREE.Vector3(), ab = new THREE.Vector3(), ap = new THREE.Vector3();
  for (let i = 0; i < COURSE.length - 1; i++) {
    a.copy(COURSE[i].pos);
    ab.copy(COURSE[i + 1].pos).sub(a);
    ap.copy(p).sub(a);
    const t = Math.max(0, Math.min(1, ap.dot(ab) / ab.lengthSq()));
    best = Math.min(best, ap.sub(ab.multiplyScalar(t)).length());
  }
  return best;
}

// Same, but only horizontal distance (for tall things like spires and mushrooms).
export function distToCourseXZ(x, z) {
  let best = Infinity;
  for (let i = 0; i < COURSE.length - 1; i++) {
    const a = COURSE[i].pos, b = COURSE[i + 1].pos;
    const abx = b.x - a.x, abz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / (abx * abx + abz * abz || 1)));
    best = Math.min(best, Math.hypot(x - a.x - abx * t, z - a.z - abz * t));
  }
  return best;
}

// Horizontal distance to the course and the course altitude at that spot.
export function courseNearXZ(x, z) {
  let best = Infinity, y = 0;
  for (let i = 0; i < COURSE.length - 1; i++) {
    const a = COURSE[i].pos, b = COURSE[i + 1].pos;
    const abx = b.x - a.x, abz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / (abx * abx + abz * abz || 1)));
    const d = Math.hypot(x - a.x - abx * t, z - a.z - abz * t);
    if (d < best) { best = d; y = a.y + (b.y - a.y) * t; }
  }
  return { d: best, y };
}
