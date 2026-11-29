// The psychedelic set dressing: crystal clusters, giant mushrooms, floating
// islands (with saturn rings and lightfalls), ringed planets, crystal spires,
// spinning floaters and giant torus knots.
import * as THREE from 'three';
import { makeMaterial } from './shaders.js';
import {
  HALF, WATER_LEVEL, SPIRES, groundHeight, slopeAt, shroomDensity, rng, riverX,
} from './world.js';
import { PLANETS, HERO_ISLANDS, CAVE, distToCourse, distToCourseXZ, courseNearXZ } from './layout.js';
import { addCylinder, addSphere } from './colliders.js';
import { crystalGeometry } from './cave.js';

const r = rng(4242);
const crystalGeo = crystalGeometry();

// Instance buckets filled by the builders below, turned into InstancedMeshes at the end.
const crystals = [];   // {p, q, s, hue}
const shrooms = [];    // {x, y, z, h, rot}

const up = new THREE.Vector3(0, 1, 0);

function addCrystalCluster(x, y, z, size, tiltMax = 0.5) {
  const n = 3 + Math.floor(r() * 5);
  const hue = r();
  for (let i = 0; i < n; i++) {
    const len = size * (0.4 + r() * 0.8) * (i === 0 ? 1.4 : 1);
    const dir = new THREE.Vector3((r() - 0.5) * 2 * tiltMax, 1, (r() - 0.5) * 2 * tiltMax).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(up, dir);
    const off = i === 0 ? 0 : size * 0.25;
    const a = r() * Math.PI * 2;
    crystals.push({
      p: new THREE.Vector3(x + Math.cos(a) * off, y - size * 0.05, z + Math.sin(a) * off),
      q, s: new THREE.Vector3(len * 0.32, len, len * 0.32), hue: hue + (r() - 0.5) * 0.15,
    });
  }
}

// ---------------------------------------------------------------------------
// Islands
function islandGeometry(R, depth, seed) {
  const g = new THREE.IcosahedronGeometry(1, 5);
  const pos = g.attributes.position;
  const rr = rng(seed);
  const ph = [rr() * 9, rr() * 9, rr() * 9, rr() * 9];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const ang = Math.atan2(z, x);
    const edge = 1 + 0.16 * Math.sin(ang * 3 + ph[0]) + 0.08 * Math.sin(ang * 7 + ph[1]);
    let ny;
    if (y >= 0) {
      ny = y * R * 0.1 + Math.sin(x * 9 + ph[2]) * Math.sin(z * 9) * R * 0.015;
    } else {
      const t = Math.pow(-y, 0.75);
      const drip = 1 + 0.35 * Math.sin(ang * 5 + ph[3]) * Math.sin(-y * 6 + ph[0]);
      ny = -t * depth * R * drip;
    }
    pos.setXYZ(i, x * R * edge, ny, z * R * edge);
  }
  g.computeVertexNormals();
  return g;
}

function buildIsland(scene, isl) {
  const depth = isl.depth ?? (0.6 + r() * 0.5);
  const geo = islandGeometry(isl.r, depth, Math.floor(isl.x * 7 + isl.z));
  const mesh = new THREE.Mesh(geo, makeMaterial('island', { uniforms: { uHue: isl.hue, uTopY: 0 } }));
  mesh.position.set(isl.x, isl.y, isl.z);
  scene.add(mesh);
  addCylinder(isl.x, isl.z, isl.r * 0.9, isl.y - depth * isl.r * 0.55, isl.y + isl.r * 0.06);

  // Stuff on top.
  const n = Math.floor(isl.r / 35);
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * isl.r * 0.8;
    const x = isl.x + Math.cos(a) * d, z = isl.z + Math.sin(a) * d;
    if (r() < 0.55) addCrystalCluster(x, isl.y + isl.r * 0.05, z, 12 + r() * 30);
    else shrooms.push({ x, y: isl.y + isl.r * 0.04, z, h: 25 + r() * 45, rot: r() * 6.28 });
  }
  // A monster crystal in the middle of the bigger islands.
  if (isl.r > 200) addCrystalCluster(isl.x, isl.y + isl.r * 0.08, isl.z, isl.r * 0.35, 0.25);

  if (isl.saturn) addSaturnRing(scene, new THREE.Vector3(isl.x, isl.y, isl.z), isl.saturn.inner, isl.saturn.outer, isl.saturn.normal, isl.hue + 0.3);
  if (isl.fall) addLightfall(scene, isl.fall[0], isl.y - 10, isl.fall[1], isl.hue + 0.5);
}

function addSaturnRing(scene, c, inner, outer, normal, hue) {
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(inner, outer, 180, 1),
    makeMaterial('saturnRing', {
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uHue: hue, uInner: inner, uOuter: outer },
    }),
  );
  ring.position.copy(c);
  ring.lookAt(c.clone().add(normal));
  scene.add(ring);
  return ring;
}

function addLightfall(scene, x, topY, z, hue) {
  const g = groundHeight(x, z);
  const bottom = Math.max(g, WATER_LEVEL) - 5;
  const H = topY - bottom;
  const geo = new THREE.CylinderGeometry(38, 75, H, 32, 1, true);
  const mesh = new THREE.Mesh(geo, makeMaterial('lightfall', {
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uHue: hue },
  }));
  mesh.position.set(x, bottom + H / 2, z);
  scene.add(mesh);
  // Glow pool where it lands.
  const pool = new THREE.Mesh(new THREE.CircleGeometry(160, 48).rotateX(-Math.PI / 2), makeMaterial('lightfall', {
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uHue: hue + 0.2 },
  }));
  pool.position.set(x, bottom + 6, z);
  scene.add(pool);
}

// ---------------------------------------------------------------------------
function farFromBigThings(p, pad) {
  for (const pl of PLANETS) if (p.distanceTo(pl.c) < pl.ring[1] + pad) return false;
  if (p.distanceTo(CAVE.geode.c) < CAVE.geode.r + 300 + pad) return false;
  for (const c of [CAVE.curve1, CAVE.curve2]) {
    for (let t = 0; t <= 1; t += 0.05) if (c.getPoint(t).distanceTo(p) < 200 + pad) return false;
  }
  return true;
}

export function buildFeatures(scene) {
  const islands = [...HERO_ISLANDS];
  // Random islands.
  let tries = 0;
  while (islands.length < 46 && tries++ < 4000) {
    const R = 70 + Math.pow(r(), 1.5) * 330;
    const x = (r() - 0.5) * HALF * 1.6, z = (r() - 0.5) * HALF * 1.6;
    const g = Math.max(groundHeight(x, z), 0);
    const y = g + 250 + R * 0.8 + r() * 900;
    const p = new THREE.Vector3(x, y, z);
    if (distToCourse(p) < R + 160) continue;
    if (!farFromBigThings(p, R)) continue;
    if (islands.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + R + 150 && Math.abs(o.y - y) < 600)) continue;
    const isl = { x, y, z, r: R, hue: r() };
    if (r() < 0.3 && R > 120) {
      const nrm = new THREE.Vector3(r() - 0.5, 1, r() - 0.5).normalize();
      isl.saturn = { inner: R * 1.5, outer: R * (2.3 + r() * 0.8), normal: nrm };
      if (distToCourse(p) < isl.saturn.outer + 60) delete isl.saturn;
    }
    if (r() < 0.3) {
      const a = r() * 6.28;
      const fx = x + Math.cos(a) * R * 0.6, fz = z + Math.sin(a) * R * 0.6;
      if (distToCourseXZ(fx, fz) > 140) isl.fall = [fx, fz];
    }
    islands.push(isl);
  }
  islands.forEach((isl) => buildIsland(scene, isl));

  // Planets.
  for (const pl of PLANETS) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(pl.r, 96, 48), makeMaterial('planet', { uniforms: { uHue: pl.hue } }));
    m.position.copy(pl.c);
    scene.add(m);
    addSphere(pl.c.x, pl.c.y, pl.c.z, pl.r);
    addSaturnRing(scene, pl.c, pl.ring[0], pl.ring[1], pl.normal, pl.hue + 0.35);
  }

  // Crystal spires.
  const spires = [];
  const SP = 150;
  for (let gz = -SPIRES.r; gz <= SPIRES.r; gz += SP) {
    for (let gx = -SPIRES.r; gx <= SPIRES.r; gx += SP) {
      const x = SPIRES.x + gx + (r() - 0.5) * SP * 0.8, z = SPIRES.z + gz + (r() - 0.5) * SP * 0.8;
      const d = Math.hypot(x - SPIRES.x, z - SPIRES.z) / SPIRES.r;
      if (d > 1) continue;
      const rad = 18 + r() * 34;
      if (distToCourseXZ(x, z) < rad + 55) continue;
      const H = 140 + (1 - d) * 380 * (0.5 + r() * 0.5);
      const y = groundHeight(x, z);
      spires.push({ x, y, z, rad, H, hue: r() });
      addCylinder(x, z, rad * 0.95, y - 10, y + H * 0.8);
    }
  }
  const spireMesh = new THREE.InstancedMesh(crystalGeo, makeMaterial('crystal', { uniforms: { uGlow: 1.2 } }), spires.length);
  {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    spires.forEach((sp, i) => {
      q.setFromAxisAngle(up, r() * 6.28);
      m.compose(p.set(sp.x, sp.y - 5, sp.z), q, s.set(sp.rad * 2, sp.H, sp.rad * 2));
      spireMesh.setMatrixAt(i, m);
      spireMesh.setColorAt(i, new THREE.Color().setHSL(sp.hue, 0.5, 0.75));
      // Smaller crystals around the base.
      for (let k = 0; k < 2; k++) {
        const a = r() * 6.28;
        const cx = sp.x + Math.cos(a) * sp.rad * 1.6, cz = sp.z + Math.sin(a) * sp.rad * 1.6;
        if (distToCourse(new THREE.Vector3(cx, groundHeight(cx, cz), cz)) > 70) addCrystalCluster(cx, groundHeight(cx, cz), cz, 15 + r() * 25);
      }
    });
  }
  spireMesh.computeBoundingSphere();
  scene.add(spireMesh);

  // Crystal clusters + giant mushrooms on the ground.
  for (let i = 0; i < 9000; i++) {
    const x = (r() - 0.5) * HALF * 1.85, z = (r() - 0.5) * HALF * 1.85;
    const g = groundHeight(x, z);
    if (g < 3 || slopeAt(x, z) > 0.9) continue;
    const dens = shroomDensity(x, z);
    const zone = Math.hypot(x - 900, z - 3350) < 1300 ? 1 : 0;  // the mushroom section of the course
    if (r() < Math.max(dens * 0.32, zone * 0.6)) {
      const h = 45 + Math.pow(r(), 1.4) * 140;
      const near = courseNearXZ(x, z);
      const capR = h * 0.5, stemR = h * 0.1;
      // Either well clear of the route, or tall enough to fly under its cap.
      const ok = near.d > capR + 40 || (near.d > stemR + 50 && g + h * 0.66 > near.y + 55);
      if (ok && Math.abs(x - riverX(z)) > 300) shrooms.push({ x, y: g, z, h, rot: r() * 6.28 });
    } else if (r() < 0.28) {
      const size = 10 + Math.pow(r(), 2) * 55;
      if (distToCourse(new THREE.Vector3(x, g, z)) > size * 1.5 + 30) addCrystalCluster(x, g, z, size);
    }
  }

  // ---- Instanced crystals
  const cMesh = new THREE.InstancedMesh(crystalGeo, makeMaterial('crystal', { uniforms: { uGlow: 1.0 } }), crystals.length);
  {
    const m = new THREE.Matrix4(), col = new THREE.Color();
    crystals.forEach((c, i) => {
      m.compose(c.p, c.q, c.s);
      cMesh.setMatrixAt(i, m);
      cMesh.setColorAt(i, col.setHSL(((c.hue % 1) + 1) % 1, 0.6, 0.75));
    });
  }
  cMesh.computeBoundingSphere();
  scene.add(cMesh);

  // ---- Instanced mushrooms
  const stemGeo = new THREE.LatheGeometry([
    new THREE.Vector2(0.13, 0), new THREE.Vector2(0.09, 0.08), new THREE.Vector2(0.07, 0.35),
    new THREE.Vector2(0.075, 0.6), new THREE.Vector2(0.09, 0.72),
  ], 14);
  const capGeo = new THREE.LatheGeometry([
    new THREE.Vector2(0.0001, 1.0), new THREE.Vector2(0.18, 0.98), new THREE.Vector2(0.34, 0.92),
    new THREE.Vector2(0.46, 0.82), new THREE.Vector2(0.52, 0.7), new THREE.Vector2(0.5, 0.64),
    new THREE.Vector2(0.3, 0.66), new THREE.Vector2(0.09, 0.69),
  ], 28);
  const stemMesh = new THREE.InstancedMesh(stemGeo, makeMaterial('mushroomStem'), shrooms.length);
  const capMesh = new THREE.InstancedMesh(capGeo, makeMaterial('mushroomCap', { side: THREE.DoubleSide }), shrooms.length);
  {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    shrooms.forEach((sh, i) => {
      q.setFromEuler(new THREE.Euler((r() - 0.5) * 0.12, sh.rot, (r() - 0.5) * 0.12));
      m.compose(p.set(sh.x, sh.y - 2, sh.z), q, s.setScalar(sh.h));
      stemMesh.setMatrixAt(i, m);
      capMesh.setMatrixAt(i, m);
      addCylinder(sh.x, sh.z, sh.h * 0.09, sh.y - 5, sh.y + sh.h * 0.68);
      addCylinder(sh.x, sh.z, sh.h * 0.5, sh.y + sh.h * 0.66, sh.y + sh.h * 0.98);
    });
  }
  stemMesh.computeBoundingSphere(); capMesh.computeBoundingSphere();
  scene.add(stemMesh, capMesh);

  // ---- Spinning floaters (great for feeling your speed)
  const floatCount = 1400;
  const fMesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), makeMaterial('crystal', { spin: true, uniforms: { uGlow: 1.6 } }), floatCount);
  {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    let i = 0;
    while (i < floatCount) {
      const x = (r() - 0.5) * HALF * 1.7, z = (r() - 0.5) * HALF * 1.7;
      const y = Math.max(groundHeight(x, z), 0) + 40 + Math.pow(r(), 2) * 1300;
      p.set(x, y, z);
      if (distToCourse(p) < 45) continue;
      const sz = 3 + Math.pow(r(), 3) * 22;
      m.compose(p, q, s.set(sz, sz * 1.6, sz));
      fMesh.setMatrixAt(i, m);
      fMesh.setColorAt(i, new THREE.Color().setHSL(r(), 0.7, 0.7));
      i++;
    }
  }
  fMesh.computeBoundingSphere();
  scene.add(fMesh);

  // ---- Giant torus knots as landmarks
  const knots = [];
  for (const [x, y, z, sc, pp, qq] of [[-3600, 1400, -4300, 420, 2, 3], [3900, 1200, 3700, 360, 3, 5], [-4200, 900, 4200, 300, 3, 4]]) {
    const k = new THREE.Mesh(new THREE.TorusKnotGeometry(1, 0.16, 400, 28, pp, qq), makeMaterial('crystal', { uniforms: { uGlow: 1.4, uHue: x * 0.001 } }));
    k.position.set(x, y, z);
    k.scale.setScalar(sc);
    scene.add(k);
    knots.push(k);
  }

  return {
    islandCount: islands.length,
    islands,
    update(dt) {
      for (const k of knots) { k.rotation.y += dt * 0.08; k.rotation.x += dt * 0.03; }
    },
  };
}
