// Forest: tens of thousands of low-poly trees, chunked into instanced meshes per
// 1 km cell so they can be frustum + distance culled cheaply.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  WORLD_SIZE, HALF, groundHeight, slopeAt, cityMask, forestDensity, rng,
} from './world.js';

const CHUNK = 1000;
const CHUNKS = WORLD_SIZE / CHUNK;

function colored(geo, hex) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const c = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  g.deleteAttribute('uv');
  return g;
}

function pineGeometry() {
  const trunk = colored(new THREE.CylinderGeometry(0.06, 0.09, 0.3, 5).translate(0, 0.15, 0), 0x5b3a22);
  const low = colored(new THREE.ConeGeometry(0.42, 0.55, 7).translate(0, 0.45, 0), 0x2e5a2a);
  const top = colored(new THREE.ConeGeometry(0.3, 0.45, 7).translate(0, 0.78, 0), 0x356a30);
  return mergeGeometries([trunk, low, top]);
}

function roundGeometry() {
  const trunk = colored(new THREE.CylinderGeometry(0.07, 0.1, 0.45, 5).translate(0, 0.22, 0), 0x6a4a2c);
  const crown = colored(new THREE.IcosahedronGeometry(0.42, 0).scale(1, 0.9, 1).translate(0, 0.68, 0), 0x4f8a33);
  return mergeGeometries([trunk, crown]);
}

export function buildForest(scene) {
  const r = rng(7);
  const buckets = [];
  for (let i = 0; i < CHUNKS * CHUNKS; i++) buckets.push({ pine: [], round: [] });

  const spacing = 36;
  for (let z = -HALF + spacing; z < HALF - spacing; z += spacing) {
    for (let x = -HALF + spacing; x < HALF - spacing; x += spacing) {
      const px = x + (r() - 0.5) * spacing * 0.95;
      const pz = z + (r() - 0.5) * spacing * 0.95;
      const dens = forestDensity(px, pz);
      // Sparse trees even outside forests, dense inside.
      if (r() > dens * 0.85 + 0.03) continue;
      if (cityMask(px, pz) > 0.02) continue;
      const h = groundHeight(px, pz);
      if (h < 4 || h > 720) continue;
      if (slopeAt(px, pz) > 0.75) continue;
      const pine = h > 260 ? r() < 0.9 : r() < 0.55;
      const size = (pine ? 22 : 17) * (0.7 + r() * 0.7);
      const ci = Math.min(CHUNKS - 1, Math.floor((px + HALF) / CHUNK));
      const cj = Math.min(CHUNKS - 1, Math.floor((pz + HALF) / CHUNK));
      buckets[cj * CHUNKS + ci][pine ? 'pine' : 'round'].push(px, h - 0.5, pz, size, r() * Math.PI * 2, r());
    }
  }

  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const geos = { pine: pineGeometry(), round: roundGeometry() };
  const group = new THREE.Group();
  group.name = 'forest';
  const chunks = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const tint = new THREE.Color();
  let total = 0;

  for (let ci = 0; ci < buckets.length; ci++) {
    for (const kind of ['pine', 'round']) {
      const data = buckets[ci][kind];
      const count = data.length / 6;
      if (!count) continue;
      const mesh = new THREE.InstancedMesh(geos[kind], mat, count);
      for (let i = 0; i < count; i++) {
        const o = i * 6;
        p.set(data[o], data[o + 1], data[o + 2]);
        const sz = data[o + 3];
        s.set(sz * (0.85 + data[o + 5] * 0.3), sz, sz * (0.85 + data[o + 5] * 0.3));
        q.setFromAxisAngle(up, data[o + 4]);
        m.compose(p, q, s);
        mesh.setMatrixAt(i, m);
        const v = 0.75 + data[o + 5] * 0.4;
        tint.setRGB(v * (kind === 'round' ? 1.05 : 0.95), v, v * 0.9);
        mesh.setColorAt(i, tint);
      }
      mesh.computeBoundingSphere();
      group.add(mesh);
      chunks.push(mesh);
      total += count;
    }
  }
  scene.add(group);

  const camXZ = new THREE.Vector2();
  return {
    count: total,
    update(camera, drawDistance) {
      camXZ.set(camera.position.x, camera.position.z);
      const lim = drawDistance + CHUNK;
      for (const c of chunks) {
        const bs = c.boundingSphere.center;
        c.visible = Math.hypot(bs.x - camXZ.x, bs.z - camXZ.y) < lim;
      }
    },
  };
}
