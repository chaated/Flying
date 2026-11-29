// GPU particle explosions: positions are computed in the vertex shader from
// spawn time + velocity, so the CPU only writes particles when they spawn.
import * as THREE from 'three';
import { U } from './shaders.js';

const MAX = 60000;

export function createExplosions(scene) {
  const origin = new Float32Array(MAX * 3);
  const vel = new Float32Array(MAX * 3);
  const color = new Float32Array(MAX * 3);
  const meta = new Float32Array(MAX * 4); // birth, life, size, drag
  for (let i = 0; i < MAX; i++) meta[i * 4] = -1e6;
  const geo = new THREE.BufferGeometry();
  const aO = new THREE.BufferAttribute(origin, 3).setUsage(THREE.DynamicDrawUsage);
  const aV = new THREE.BufferAttribute(vel, 3).setUsage(THREE.DynamicDrawUsage);
  const aC = new THREE.BufferAttribute(color, 3).setUsage(THREE.DynamicDrawUsage);
  const aM = new THREE.BufferAttribute(meta, 4).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', aO);
  geo.setAttribute('aVel', aV);
  geo.setAttribute('aColor', aC);
  geo.setAttribute('aMeta', aM);

  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: U.uTime, uScale: { value: 900 } },
    vertexShader: /* glsl */`
      uniform float uTime; uniform float uScale;
      attribute vec3 aVel; attribute vec3 aColor; attribute vec4 aMeta;
      varying vec3 vCol; varying float vA;
      void main() {
        float age = uTime - aMeta.x;
        float life = aMeta.y;
        if (age < 0.0 || age > life) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
        float k = aMeta.w;
        vec3 p = position + aVel * (1.0 - exp(-k * age)) / k;
        p.y -= 9.0 * age * age;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float t = age / life;
        vA = (1.0 - t) * (1.0 - t);
        vCol = aColor * 0.55 * (1.0 + 1.2 * (1.0 - smoothstep(0.0, 0.12, t)));
        gl_PointSize = aMeta.z * uScale / max(1.0, -mv.z) * (1.0 - 0.5 * t);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vCol; varying float vA;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c);
        float a = smoothstep(0.5, 0.0, d);
        gl_FragColor = vec4(vCol * a * vA, 1.0);
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);

  // Expanding shock spheres.
  const shockGeo = new THREE.SphereGeometry(1, 32, 16);
  const shocks = [];

  let head = 0;
  let dirtyFrom = MAX, dirtyTo = 0;
  const col = new THREE.Color();

  function emit(p, v, c, life, size, drag) {
    const i = head;
    head = (head + 1) % MAX;
    origin[i * 3] = p.x; origin[i * 3 + 1] = p.y; origin[i * 3 + 2] = p.z;
    vel[i * 3] = v.x; vel[i * 3 + 1] = v.y; vel[i * 3 + 2] = v.z;
    color[i * 3] = c.r; color[i * 3 + 1] = c.g; color[i * 3 + 2] = c.b;
    meta[i * 4] = U.uTime.value; meta[i * 4 + 1] = life; meta[i * 4 + 2] = size; meta[i * 4 + 3] = drag;
    dirtyFrom = Math.min(dirtyFrom, i); dirtyTo = Math.max(dirtyTo, i);
    if (head === 0) { dirtyFrom = 0; dirtyTo = MAX - 1; }
  }

  const v = new THREE.Vector3();
  // A psychedelic firework: a few shells of particles in shifting hues.
  function explode(pos, scale = 1, hue = Math.random(), opts = {}) {
    const count = Math.floor((opts.count ?? 900) * Math.min(2, scale));
    const speed = 120 * scale;
    const shells = 3;
    for (let i = 0; i < count; i++) {
      const shell = i % shells;
      v.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1);
      if (v.lengthSq() > 1 || v.lengthSq() < 1e-4) { i--; continue; }
      v.normalize().multiplyScalar(speed * (0.55 + shell * 0.25) * (0.85 + Math.random() * 0.3));
      col.setHSL((hue + shell * 0.18 + Math.random() * 0.06) % 1, 1, 0.6);
      emit(pos, v, col, 1.6 + Math.random() * 1.4 + shell * 0.3, (2 + Math.random() * 3) * scale, 1.6);
    }
    if (opts.shock !== false) {
      const m = new THREE.Mesh(shockGeo, new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { uCol: { value: new THREE.Color().setHSL(hue, 1, 0.6) }, uA: { value: 1 } },
        vertexShader: `varying vec3 vN; varying vec3 vV;
          void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vN = normalize(mat3(modelMatrix)*normal); vV = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }`,
        fragmentShader: `uniform vec3 uCol; uniform float uA; varying vec3 vN; varying vec3 vV;
          void main(){ float f = pow(1.0 - abs(dot(normalize(vN), vV)), 3.0); gl_FragColor = vec4(uCol * f * 0.9 * uA * uA, 1.0); }`,
      }));
      m.position.copy(pos);
      m.userData = { age: 0, size: 90 * scale, life: 0.8 };
      scene.add(m);
      shocks.push(m);
    }
  }

  // Ambient fireworks out in the world.
  let ambientT = 1.5;
  const tmp = new THREE.Vector3();
  function update(dt, playerPos, playerFwd) {
    if (dirtyTo >= dirtyFrom) {
      for (const a of [aO, aV, aC]) { a.clearUpdateRanges(); a.addUpdateRange(dirtyFrom * 3, (dirtyTo - dirtyFrom + 1) * 3); a.needsUpdate = true; }
      aM.clearUpdateRanges(); aM.addUpdateRange(dirtyFrom * 4, (dirtyTo - dirtyFrom + 1) * 4); aM.needsUpdate = true;
      dirtyFrom = MAX; dirtyTo = 0;
    }
    ambientT -= dt;
    if (ambientT <= 0) {
      ambientT = 0.9 + Math.random() * 2.0;
      const dist = 900 + Math.random() * 2600;
      tmp.set(Math.random() - 0.5, 0, Math.random() - 0.5).multiplyScalar(1.6).add(playerFwd).normalize();
      tmp.multiplyScalar(dist).add(playerPos);
      tmp.y = Math.max(tmp.y, 0) + 300 + Math.random() * 900;
      explode(tmp.clone(), 2.5 + Math.random() * 3, Math.random(), { count: 700 });
    }
    for (let k = shocks.length - 1; k >= 0; k--) {
      const m = shocks[k];
      m.userData.age += dt;
      const t = m.userData.age / m.userData.life;
      m.scale.setScalar(m.userData.size * (0.15 + Math.pow(t, 0.5)));
      m.material.uniforms.uA.value = Math.max(0, 1 - t);
      if (t >= 1) { scene.remove(m); m.material.dispose(); shocks.splice(k, 1); }
    }
  }

  return { explode, update };
}
