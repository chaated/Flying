// World generation: height field, terrain, plasma sea, cosmic sky.
import * as THREE from 'three';
import { ImprovedNoise } from 'three/examples/jsm/math/ImprovedNoise.js';
import { U, COMMON, makeMaterial } from './shaders.js';

export const WORLD_SIZE = 16000;
export const HALF = WORLD_SIZE / 2;
export const WATER_LEVEL = 0;
export const TERRAIN_SEGMENTS = 640;
export const CELL = WORLD_SIZE / TERRAIN_SEGMENTS;

export const SPIRES = { x: 2500, z: -2000, r: 850 };
export const LAKE = { x: 1700, z: 3500, r: 750 };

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
    norm += amp; amp *= 0.5; freq *= 2.03;
  }
  return sum / norm;
}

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

export function shroomDensity(x, z) {
  return smoothstep(0.05, 0.3, fbm(x * 0.0006, z * 0.0006, 3, 42.0));
}

export function computeHeight(x, z) {
  let h = 60 + fbm(x * 0.00045, z * 0.00045, 5, 1.3) * 200;
  // Weird terraced mesas.
  const mesa = fbm(x * 0.0009, z * 0.0009, 3, 5.5);
  if (mesa > 0.18) h += Math.min(1, (mesa - 0.18) * 9) * 110;

  // Rim of jagged alien peaks.
  const e = Math.max(Math.abs(x), Math.abs(z)) / HALF;
  const m = smoothstep(0.58, 0.93, e);
  if (m > 0) {
    const ridge = 1 - Math.abs(fbm(x * 0.0009, z * 0.0009, 5, 3.1));
    h += m * (400 + Math.pow(ridge, 4) * 1900);
  }

  const rd = Math.abs(x - riverX(z));
  h = lerp(-14, h, smoothstep(40, 380, rd));

  const ld = Math.hypot(x - LAKE.x, z - LAKE.z) + fbm(x * 0.002, z * 0.002, 2, 9.0) * 260;
  h = lerp(-18, h, smoothstep(LAKE.r * 0.7, LAKE.r + 260, ld));

  // Gentle bowl under the crystal spires.
  const sd = Math.hypot(x - SPIRES.x, z - SPIRES.z);
  h = lerp(h, 30, 1 - smoothstep(SPIRES.r * 0.6, SPIRES.r * 1.4, sd));
  return h;
}

const N = TERRAIN_SEGMENTS + 1;
export const heights = new Float32Array(N * N);
for (let j = 0; j < N; j++) {
  const z = -HALF + j * CELL;
  for (let i = 0; i < N; i++) heights[j * N + i] = computeHeight(-HALF + i * CELL, z);
}

export function groundHeight(x, z) {
  const fx = (x + HALF) / CELL, fz = (z + HALF) / CELL;
  const i = Math.floor(fx), j = Math.floor(fz);
  if (i < 0 || j < 0 || i >= TERRAIN_SEGMENTS || j >= TERRAIN_SEGMENTS) return computeHeight(x, z);
  const u = fx - i, v = fz - j;
  const h00 = heights[j * N + i], h10 = heights[j * N + i + 1];
  const h01 = heights[(j + 1) * N + i], h11 = heights[(j + 1) * N + i + 1];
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

function buildTerrain() {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(N * N * 3);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const k = j * N + i;
      pos[k * 3] = -HALF + i * CELL; pos[k * 3 + 1] = heights[k]; pos[k * 3 + 2] = -HALF + j * CELL;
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
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(N * N * 2), 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, makeMaterial('terrain'));
  mesh.name = 'terrain';
  return mesh;
}

function buildSea() {
  const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, 1, 1).rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, makeMaterial('sea'));
  mesh.position.y = WATER_LEVEL;
  mesh.name = 'sea';
  return mesh;
}

function buildSky() {
  const geo = new THREE.SphereGeometry(30000, 48, 24);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { ...U },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */`
      ${COMMON}
      varying vec3 vDir;

      vec4 ringedPlanet(vec3 d, vec3 C, float r, vec3 rn, float r1, float r2, float hue, vec3 col) {
        // Returns rgb + coverage. Planet sits at unit distance along C.
        float tP = 1e9;
        float b = dot(d, C);
        float disc = b * b - (1.0 - r * r);
        vec3 outc = col; float cov = 0.0;
        if (disc > 0.0 && b > 0.0) {
          tP = b - sqrt(disc);
          vec3 n = normalize(d * tP - C);
          float sw = fbm3(vec3(n.x * 3.0, n.y * 12.0 + fbm3(n * 3.0 + uTime * 0.03) * 2.5, n.z * 3.0));
          vec3 pc = pal(n.y * 1.5 + sw * 1.3 + hue) * (0.05 + 0.5 * max(dot(n, uLight), 0.0));
          pc += pal(hue + 0.5) * pow(1.0 - max(dot(n, -d), 0.0), 3.0) * 1.0;
          outc = pc; cov = 1.0;
        }
        float dn = dot(d, rn);
        if (abs(dn) > 1e-4) {
          float tR = dot(C, rn) / dn;
          if (tR > 0.0 && tR < tP) {
            float rr = (length(d * tR - C) / r - r1) / (r2 - r1);
            if (rr > 0.0 && rr < 1.0) {
              float bands = 0.5 + 0.5 * sin(rr * 60.0 + sin(rr * 11.0) * 3.0);
              float gap = smoothstep(0.0, 0.02, abs(rr - 0.6) - 0.03);
              float a = bands * gap * smoothstep(0.0, 0.05, rr) * smoothstep(1.0, 0.92, rr) * 0.9;
              outc = mix(outc, pal(rr + hue + 0.2) * (0.2 + bands * 0.6), a);
              cov = max(cov, a);
            }
          }
        }
        return vec4(outc, cov);
      }

      void main() {
        vec3 d = normalize(vDir);
        float up = max(d.y, 0.0);
        vec3 zenith = vec3(0.002, 0.0, 0.008);
        vec3 col = mix(uFogColor, zenith, pow(up, 0.45));
        col = mix(col, uFogColor * 0.7, smoothstep(0.0, -0.3, d.y));

        // Nebula
        vec3 q = d * 2.2 + vec3(0.0, 0.0, uTime * 0.004);
        float n = fbm3(q + fbm3(q * 1.5) * 1.2);
        float neb = pow(smoothstep(0.35, 0.85, n), 1.6);
        col += pal(n * 1.6 + 0.65 + uTime * 0.006) * neb * 0.45 * smoothstep(-0.15, 0.25, d.y);
        float n2 = fbm3(d * 5.0 - 7.0);
        col += pal(n2 + 0.1) * pow(smoothstep(0.55, 0.9, n2), 2.0) * 0.25 * smoothstep(-0.1, 0.4, d.y);

        // Stars
        vec3 g = floor(d * 420.0);
        float s = hash13(g);
        if (s > 0.996) {
          float tw = 0.6 + 0.4 * sin(uTime * (2.0 + s * 9.0) + s * 100.0);
          vec3 f = fract(d * 420.0) - 0.5;
          col += (pal(s * 10.0) * 0.5 + 0.7) * tw * smoothstep(0.4, 0.0, length(f)) * 2.0 * smoothstep(-0.05, 0.15, d.y);
        }

        // Big ringed planet + a small moon in the sky.
        vec4 P = ringedPlanet(d, normalize(vec3(-0.55, 0.38, -0.75)), 0.16,
                              normalize(vec3(0.25, 1.0, 0.35)), 1.35, 2.5, 0.75, col);
        col = mix(col, P.rgb, P.a);
        vec4 M = ringedPlanet(d, normalize(vec3(0.7, 0.22, 0.6)), 0.045,
                              normalize(vec3(1.0, 0.3, -0.4)), 1.5, 2.2, 0.15, col);
        col = mix(col, M.rgb, M.a);

        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  mesh.name = 'sky';
  return mesh;
}

export function buildWorld(scene) {
  scene.background = U.uFogColor.value.clone();
  const sky = buildSky();
  scene.add(sky);

  // Lights only matter for the hero (standard materials); everything else is custom-shaded.
  scene.add(new THREE.HemisphereLight(0xc090ff, 0x281848, 0.7));
  const key = new THREE.DirectionalLight(0xfff0ff, 1.6);
  key.position.set(0.35, 0.8, 0.25).multiplyScalar(100);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x40ffe0, 1.6);
  rim.position.set(-0.5, 0.2, -0.8).multiplyScalar(100);
  scene.add(rim);

  const terrain = buildTerrain();
  scene.add(terrain);
  const sea = buildSea();
  scene.add(sea);

  return {
    sky, terrain, sea,
    update(dt, t, camera) {
      U.uTime.value = t;
      sky.position.copy(camera.position);
    },
  };
}
