// World generation: height field, biomes (forest / water / city / mountains),
// terrain mesh, water, sky dome and lighting.
import * as THREE from 'three';
import { ImprovedNoise } from 'three/examples/jsm/math/ImprovedNoise.js';

export const WORLD_SIZE = 16000;          // metres, square world
export const HALF = WORLD_SIZE / 2;
export const WATER_LEVEL = 0;
export const TERRAIN_SEGMENTS = 640;      // 25 m grid
export const CELL = WORLD_SIZE / TERRAIN_SEGMENTS;

export const CITY = { x: 2600, z: -1800, half: 820, h: 22, spacing: 180, street: 60 };
export const LAKE = { x: 1700, z: 3500, r: 750 };

export const FOG_COLOR = new THREE.Color(0xa9c6dc);
export const SUN_DIR = new THREE.Vector3(-0.45, 0.62, -0.64).normalize();

const perlin = new ImprovedNoise();

export const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const lerp = (a, b, t) => a + (b - a) * t;

export function fbm(x, z, octaves, seed) {
  let amp = 1, freq = 1, sum = 0, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * perlin.noise(x * freq, z * freq, seed + i * 17.31);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

// Seeded PRNG so the world is the same every run.
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function riverX(z) {
  return -2000 + 700 * Math.sin(z * 0.00045) + 250 * Math.sin(z * 0.0011 + 1);
}

export function cityMask(x, z) {
  const d = Math.max(Math.abs(x - CITY.x), Math.abs(z - CITY.z)) - CITY.half;
  return 1 - smoothstep(0, 450, d);
}

export function forestDensity(x, z) {
  return smoothstep(-0.12, 0.22, fbm(x * 0.0007, z * 0.0007, 3, 42.0));
}

// Analytic height. The rendered terrain + collision use a sampled grid of this.
export function computeHeight(x, z) {
  let h = 55 + fbm(x * 0.00045, z * 0.00045, 5, 1.3) * 190;
  h += Math.abs(fbm(x * 0.0013, z * 0.0013, 3, 7.7)) * 45;

  // Mountain ring around the world edge.
  const e = Math.max(Math.abs(x), Math.abs(z)) / HALF;
  const m = smoothstep(0.58, 0.93, e);
  if (m > 0) {
    const ridge = 1 - Math.abs(fbm(x * 0.0008, z * 0.0008, 5, 3.1));
    h += m * (450 + ridge * ridge * 1250);
  }

  // River valley.
  const rd = Math.abs(x - riverX(z));
  h = lerp(-14, h, smoothstep(40, 380, rd));

  // Lake with a wobbly shoreline.
  const ld = Math.hypot(x - LAKE.x, z - LAKE.z) + fbm(x * 0.002, z * 0.002, 2, 9.0) * 260;
  h = lerp(-18, h, smoothstep(LAKE.r * 0.7, LAKE.r + 260, ld));

  // Flatten for the city.
  h = lerp(h, CITY.h, cityMask(x, z));
  return h;
}

// ---------------------------------------------------------------------------
// Height grid (shared by terrain mesh, collision, vegetation, course).
// ---------------------------------------------------------------------------
const N = TERRAIN_SEGMENTS + 1;
export const heights = new Float32Array(N * N);
for (let j = 0; j < N; j++) {
  const z = -HALF + j * CELL;
  for (let i = 0; i < N; i++) {
    heights[j * N + i] = computeHeight(-HALF + i * CELL, z);
  }
}

// Height exactly matching the rendered triangles.
export function groundHeight(x, z) {
  const fx = (x + HALF) / CELL, fz = (z + HALF) / CELL;
  let i = Math.floor(fx), j = Math.floor(fz);
  if (i < 0 || j < 0 || i >= TERRAIN_SEGMENTS || j >= TERRAIN_SEGMENTS) {
    return computeHeight(x, z);
  }
  const u = fx - i, v = fz - j;
  const h00 = heights[j * N + i], h10 = heights[j * N + i + 1];
  const h01 = heights[(j + 1) * N + i], h11 = heights[(j + 1) * N + i + 1];
  // Matches the triangle split of our index buffer (a-b-d / b-c-d diagonal).
  if (u + v <= 1) return h00 + (h10 - h00) * u + (h01 - h00) * v;
  return h11 + (h01 - h11) * (1 - u) + (h10 - h11) * (1 - v);
}

export function surfaceHeight(x, z) {
  return Math.max(groundHeight(x, z), WATER_LEVEL);
}

export function slopeAt(x, z) {
  const d = 12;
  const dx = groundHeight(x + d, z) - groundHeight(x - d, z);
  const dz = groundHeight(x, z + d) - groundHeight(x, z - d);
  return Math.hypot(dx, dz) / (2 * d);
}

// ---------------------------------------------------------------------------
// Meshes
// ---------------------------------------------------------------------------
const C = (hex) => new THREE.Color(hex);
const PAL = {
  sandWet: C(0x8d7d5a), sand: C(0xd2c08a), grassA: C(0x6f9a3c), grassB: C(0x4d7a2c),
  forestFloor: C(0x2f4d1f), rock: C(0x7a7368), rockDark: C(0x5a554e), snow: C(0xf4f7fb),
  city: C(0x6c6c68),
};

function buildTerrain() {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(N * N * 3);
  const col = new Float32Array(N * N * 3);
  const c = new THREE.Color();
  const tmp = new THREE.Color();
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const k = j * N + i;
      const x = -HALF + i * CELL, z = -HALF + j * CELL, h = heights[k];
      pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;

      const hl = heights[j * N + Math.max(0, i - 1)], hr = heights[j * N + Math.min(N - 1, i + 1)];
      const hd = heights[Math.max(0, j - 1) * N + i], hu = heights[Math.min(N - 1, j + 1) * N + i];
      const slope = Math.hypot(hr - hl, hu - hd) / (2 * CELL);
      const moist = fbm(x * 0.0021, z * 0.0021, 2, 77) * 0.5 + 0.5;

      c.copy(PAL.grassA).lerp(PAL.grassB, moist);
      c.lerp(PAL.forestFloor, forestDensity(x, z) * 0.65);
      if (h < 6) c.lerp(PAL.sand, smoothstep(6, 1, h));
      if (h < 0) c.copy(PAL.sandWet).lerp(PAL.rockDark, smoothstep(0, -18, h));
      const rockT = smoothstep(0.55, 0.95, slope) + smoothstep(420, 700, h) * 0.7;
      if (rockT > 0) c.lerp(tmp.copy(PAL.rock).lerp(PAL.rockDark, moist), Math.min(1, rockT));
      const snowT = smoothstep(820, 1000, h + moist * 120) * (1 - smoothstep(0.9, 1.4, slope));
      if (snowT > 0) c.lerp(PAL.snow, snowT);
      const cm = cityMask(x, z);
      if (cm > 0) c.lerp(PAL.city, smoothstep(0.3, 0.9, cm));
      const jitter = 0.94 + Math.random() * 0.1;
      col[k * 3] = c.r * jitter; col[k * 3 + 1] = c.g * jitter; col[k * 3 + 2] = c.b * jitter;
    }
  }
  const idx = new Uint32Array(TERRAIN_SEGMENTS * TERRAIN_SEGMENTS * 6);
  let p = 0;
  for (let j = 0; j < TERRAIN_SEGMENTS; j++) {
    for (let i = 0; i < TERRAIN_SEGMENTS; i++) {
      const a = j * N + i, b = a + 1, d = a + N, e = d + 1;
      idx[p++] = a; idx[p++] = d; idx[p++] = b;
      idx[p++] = b; idx[p++] = d; idx[p++] = e;
    }
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'terrain';
  return mesh;
}

function makeWaterNormalTexture() {
  // Tileable bumpy normal map, generated from a sum of periodic waves.
  const S = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(S, S);
  const r = rng(99);
  const waves = [];
  for (let w = 0; w < 14; w++) {
    waves.push({ kx: Math.round((r() - 0.5) * 16), ky: Math.round((r() - 0.5) * 16), ph: r() * 6.28, a: 0.4 + r() });
  }
  const hgt = (x, y) => {
    let s = 0;
    for (const w of waves) s += w.a * Math.sin(((w.kx * x + w.ky * y) / S) * Math.PI * 2 + w.ph);
    return s;
  };
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = hgt(x + 1, y) - hgt(x - 1, y);
      const dy = hgt(x, y + 1) - hgt(x, y - 1);
      const n = new THREE.Vector3(-dx * 0.6, -dy * 0.6, 1).normalize();
      const o = (y * S + x) * 4;
      img.data[o] = (n.x * 0.5 + 0.5) * 255;
      img.data[o + 1] = (n.y * 0.5 + 0.5) * 255;
      img.data[o + 2] = (n.z * 0.5 + 0.5) * 255;
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(220, 220);
  return tex;
}

function buildWater() {
  const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const normalMap = makeWaterNormalTexture();
  const mat = new THREE.MeshStandardMaterial({
    color: 0x1d5a78, roughness: 0.08, metalness: 0.35,
    normalMap, normalScale: new THREE.Vector2(0.35, 0.35),
    transparent: true, opacity: 0.88,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = WATER_LEVEL;
  mesh.name = 'water';
  mesh.userData.normalMap = normalMap;
  return mesh;
}

function buildSky() {
  const geo = new THREE.SphereGeometry(30000, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      horizon: { value: FOG_COLOR.clone() },
      zenith: { value: new THREE.Color(0x2f6fb6) },
      sunDir: { value: SUN_DIR.clone() },
    },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 horizon; uniform vec3 zenith; uniform vec3 sunDir;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float t = pow(clamp(d.y, 0.0, 1.0), 0.45);
        vec3 col = mix(horizon, zenith, t);
        col = mix(col, horizon * 0.85, smoothstep(0.0, -0.25, d.y));
        float s = max(dot(d, sunDir), 0.0);
        col += vec3(1.0, 0.92, 0.75) * (pow(s, 900.0) * 6.0 + pow(s, 24.0) * 0.25);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  mesh.name = 'sky';
  return mesh;
}

function buildClouds() {
  const r = rng(1234);
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const count = 1100;
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x8899aa, emissiveIntensity: 0.35, flatShading: true });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  let n = 0;
  while (n < count) {
    const cx = (r() - 0.5) * WORLD_SIZE * 1.1, cz = (r() - 0.5) * WORLD_SIZE * 1.1;
    const cy = 850 + r() * 500;
    const puffs = 6 + Math.floor(r() * 8);
    const stretch = 1 + r() * 1.5;
    for (let k = 0; k < puffs && n < count; k++, n++) {
      const rad = 40 + r() * 90;
      p.set(cx + (r() - 0.5) * 260 * stretch, cy + (r() - 0.3) * 50, cz + (r() - 0.5) * 160);
      s.set(rad * 1.4, rad * 0.75, rad);
      q.setFromEuler(new THREE.Euler(0, r() * 6.28, 0));
      m.compose(p, q, s);
      mesh.setMatrixAt(n, m);
    }
  }
  mesh.computeBoundingSphere();
  mesh.name = 'clouds';
  return mesh;
}

export function buildWorld(scene, renderer) {
  scene.fog = new THREE.Fog(FOG_COLOR, 1800, 10500);
  scene.background = FOG_COLOR.clone();

  const sky = buildSky();
  scene.add(sky);

  // Environment map from the sky for nice water / glass reflections.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.add(buildSky());
  scene.environment = pmrem.fromScene(envScene, 0, 1, 60000).texture;
  scene.environmentIntensity = 0.6;

  const hemi = new THREE.HemisphereLight(0xcfe6ff, 0x4b5a32, 1.25);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.4);
  sun.position.copy(SUN_DIR).multiplyScalar(1000);
  scene.add(sun);

  const terrain = buildTerrain();
  scene.add(terrain);
  const water = buildWater();
  scene.add(water);
  const clouds = buildClouds();
  scene.add(clouds);

  return {
    sky, terrain, water, clouds,
    update(dt, t, camera) {
      sky.position.copy(camera.position);
      water.userData.normalMap.offset.set(t * 0.004, t * 0.0025);
    },
  };
}
