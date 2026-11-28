// The city: a street grid with towers (taller toward the centre), plus a bridge
// over the river. Also provides the axis-aligned boxes used for collision.
import * as THREE from 'three';
import { CITY, rng, riverX, groundHeight } from './world.js';

export const colliders = [];   // {minX,maxX,minY,maxY,minZ,maxZ}
const GRID = 120;
const hash = new Map();

function addCollider(b) {
  colliders.push(b);
  for (let gx = Math.floor(b.minX / GRID); gx <= Math.floor(b.maxX / GRID); gx++) {
    for (let gz = Math.floor(b.minZ / GRID); gz <= Math.floor(b.maxZ / GRID); gz++) {
      const k = gx + ',' + gz;
      if (!hash.has(k)) hash.set(k, []);
      hash.get(k).push(b);
    }
  }
}

export function collidersNear(x, z) {
  return hash.get(Math.floor(x / GRID) + ',' + Math.floor(z / GRID));
}

function windowMaterial() {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.2 });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNrm;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        mat4 bldM = modelMatrix;
        #ifdef USE_INSTANCING
          bldM = modelMatrix * instanceMatrix;
        #endif
        vWPos = (bldM * vec4(transformed, 1.0)).xyz;
        vWNrm = normalize(mat3(bldM) * objectNormal);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNrm;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 an = abs(vWNrm);
        if (an.y < 0.5) {
          float u = an.x > an.z ? vWPos.z : vWPos.x;
          float fx = fract(u / 7.0);
          float fy = fract(vWPos.y / 4.5);
          float win = step(0.18, fx) * step(fx, 0.82) * step(0.22, fy) * step(fy, 0.86);
          float lit = step(0.82, fract(sin(dot(floor(vec2(u / 7.0, vWPos.y / 4.5)), vec2(12.9898, 78.233))) * 43758.5453));
          vec3 glass = mix(vec3(0.10, 0.15, 0.22), vec3(0.75, 0.68, 0.45), lit * 0.5);
          diffuseColor.rgb = mix(diffuseColor.rgb, glass, win * 0.9);
        } else {
          diffuseColor.rgb *= 0.8;
        }`);
  };
  return mat;
}

export function buildCity(scene) {
  const r = rng(2024);
  const group = new THREE.Group();
  group.name = 'city';
  const { x: cx, z: cz, h: ch, spacing, street } = CITY;
  const block = spacing - street;

  // Asphalt base.
  const asphalt = new THREE.Mesh(
    new THREE.PlaneGeometry(CITY.half * 2 + 60, CITY.half * 2 + 60).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: 0x3c3d40 }),
  );
  asphalt.position.set(cx, ch + 0.3, cz);
  group.add(asphalt);

  const boxes = [];   // [x, z, w, d, h, colorHex]
  const slabs = [];
  const maxK = Math.floor((CITY.half - block / 2 - 20) / spacing - 0.5);
  for (let i = -maxK - 1; i <= maxK; i++) {
    for (let j = -maxK - 1; j <= maxK; j++) {
      const bx = cx + (i + 0.5) * spacing, bz = cz + (j + 0.5) * spacing;
      slabs.push([bx, bz]);
      const dist = Math.hypot(bx - cx, bz - cz) / CITY.half;
      if (r() < 0.07 && dist > 0.3) continue; // plaza
      const hMax = 40 + 300 * Math.pow(Math.max(0, 1 - dist), 1.6);
      const split = r() < 0.35 && dist > 0.25 ? 2 : 1;
      const sub = (block - 8 * (split - 1)) / split;
      for (let a = 0; a < split; a++) {
        for (let b = 0; b < split; b++) {
          const ox = bx - block / 2 + sub / 2 + a * (sub + 8);
          const oz = bz - block / 2 + sub / 2 + b * (sub + 8);
          const inset = 4 + r() * 10;
          const w = sub - inset * 2, d = sub - (4 + r() * 10) * 2;
          const h = Math.max(18, hMax * (0.35 + r() * 0.65));
          const palette = [0x9aa3ad, 0xb7b0a2, 0x7d8a96, 0xc9c3b6, 0x6f7f8f, 0xa68f78, 0x8fa4b8];
          boxes.push([ox, oz, w, d, h, palette[Math.floor(r() * palette.length)]]);
          // Setback tower on tall buildings.
          if (h > 140 && r() < 0.7) {
            const h2 = h * (0.25 + r() * 0.35);
            boxes.push([ox, oz, w * 0.6, d * 0.6, h + h2, 0x8c99a8, h]);
          }
        }
      }
    }
  }

  // Sidewalk slabs.
  const slabMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(block, 1, block),
    new THREE.MeshLambertMaterial({ color: 0x9a968c }),
    slabs.length,
  );
  const m = new THREE.Matrix4();
  slabs.forEach(([x, z], i) => { m.makeTranslation(x, ch + 0.5, z); slabMesh.setMatrixAt(i, m); });
  slabMesh.computeBoundingSphere();
  group.add(slabMesh);

  const unit = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const bMesh = new THREE.InstancedMesh(unit, windowMaterial(), boxes.length);
  const col = new THREE.Color();
  boxes.forEach(([x, z, w, d, h, hex, base], i) => {
    const y0 = ch + (base || 0);
    const hh = h - (base || 0);
    m.makeScale(w, hh, d).setPosition(x, y0, z);
    bMesh.setMatrixAt(i, m);
    bMesh.setColorAt(i, col.setHex(hex));
    addCollider({ minX: x - w / 2, maxX: x + w / 2, minY: -100, maxY: y0 + hh, minZ: z - d / 2, maxZ: z + d / 2 });
  });
  bMesh.computeBoundingSphere();
  group.add(bMesh);

  // Rooftop beacons on the tallest towers.
  const beaconGeo = new THREE.SphereGeometry(2.2, 8, 6);
  const beaconMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.4, 0.3) });
  for (const [x, z, , , h] of boxes) {
    if (h > 200) {
      const s = new THREE.Mesh(beaconGeo, beaconMat);
      s.position.set(x, ch + h + 2, z);
      group.add(s);
    }
  }

  buildBridge(group);
  scene.add(group);
  return { group, buildingCount: boxes.length };
}

export const BRIDGE_Z = -1000;

function buildBridge(group) {
  const z = BRIDGE_Z;
  const x = riverX(z);
  const len = 900;
  const deckY = 56;
  const mat = new THREE.MeshStandardMaterial({ color: 0xa04a32, roughness: 0.6, metalness: 0.4 });
  const deck = new THREE.Mesh(new THREE.BoxGeometry(len, 3, 24), mat);
  deck.position.set(x, deckY, z);
  group.add(deck);
  addCollider({ minX: x - len / 2, maxX: x + len / 2, minY: deckY - 1.5, maxY: deckY + 1.5, minZ: z - 12, maxZ: z + 12 });

  // Towers + cables.
  for (const side of [-1, 1]) {
    const tx = x + side * 140;
    const gy = Math.min(groundHeight(tx, z), 0) - 5;
    const towerH = 130;
    for (const s of [-1, 1]) {
      const t = new THREE.Mesh(new THREE.BoxGeometry(6, towerH - gy, 6), mat);
      t.position.set(tx, gy + (towerH - gy) / 2, z + s * 13);
      group.add(t);
      addCollider({ minX: tx - 3, maxX: tx + 3, minY: gy, maxY: towerH, minZ: z + s * 13 - 3, maxZ: z + s * 13 + 3 });
    }
    const top = new THREE.Mesh(new THREE.BoxGeometry(6, 6, 32), mat);
    top.position.set(tx, towerH - 3, z);
    group.add(top);
  }
  const cablePts = [];
  for (const s of [-1, 1]) {
    for (let k = 0; k <= 40; k++) {
      const t = k / 40;
      const cxp = x - 400 + 800 * t;
      const d = Math.abs(cxp - x);
      const y = d < 140 ? deckY + 5 + (130 - deckY - 8) * Math.pow(d / 140, 2) : 127 - (d - 140) / 260 * (127 - deckY);
      cablePts.push(new THREE.Vector3(cxp, y, z + s * 13));
    }
  }
  const cableGeo = new THREE.BufferGeometry().setFromPoints(cablePts);
  const lines = new THREE.Line(cableGeo, new THREE.LineBasicMaterial({ color: 0x552222 }));
  // Two separate cable runs.
  const a = new THREE.Line(new THREE.BufferGeometry().setFromPoints(cablePts.slice(0, 41)), lines.material);
  const b = new THREE.Line(new THREE.BufferGeometry().setFromPoints(cablePts.slice(41)), lines.material);
  group.add(a, b);
  // Bridge pillars in the water.
  for (let k = -3; k <= 3; k++) {
    if (k === 0) continue;
    const px = x + k * 110;
    if (Math.abs(k * 110) === 140) continue;
    const gy = groundHeight(px, z);
    if (gy > deckY - 4) continue;
    const pil = new THREE.Mesh(new THREE.BoxGeometry(5, deckY - gy, 10), mat);
    pil.position.set(px, gy + (deckY - gy) / 2, z);
    group.add(pil);
    addCollider({ minX: px - 2.5, maxX: px + 2.5, minY: gy, maxY: deckY, minZ: z - 5, maxZ: z + 5 });
  }
}
