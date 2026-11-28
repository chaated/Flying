// Speed-sensation effects: world-space speed streaks, water spray, and shock
// rings for Surge / breaking the sound barrier.
import * as THREE from 'three';
import { WATER_LEVEL } from './world.js';

export function createEffects(scene) {
  // ---- Speed streaks: static world points rendered as lines stretched along velocity.
  const N = 520;
  const pts = new Float32Array(N * 3);
  const linePos = new Float32Array(N * 6);
  const lineCol = new Float32Array(N * 6);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(linePos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(lineCol, 3));
  const mat = new THREE.LineBasicMaterial({
    vertexColors: true, transparent: true, opacity: 0, depthWrite: false,
    blending: THREE.AdditiveBlending, fog: false,
  });
  const streaks = new THREE.LineSegments(geo, mat);
  streaks.frustumCulled = false;
  scene.add(streaks);

  const tmp = new THREE.Vector3(), side = new THREE.Vector3(), upv = new THREE.Vector3();
  let seeded = false;
  function respawn(i, origin, dir, near) {
    side.set(dir.z, 0, -dir.x);
    if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
    side.normalize();
    upv.crossVectors(side, dir).normalize();
    const ang = Math.random() * Math.PI * 2;
    const rad = 5 + Math.pow(Math.random(), 0.7) * 70;
    const ahead = near ? Math.random() * 500 : 250 + Math.random() * 300;
    tmp.copy(origin).addScaledVector(dir, ahead)
      .addScaledVector(side, Math.cos(ang) * rad)
      .addScaledVector(upv, Math.sin(ang) * rad);
    pts[i * 3] = tmp.x; pts[i * 3 + 1] = tmp.y; pts[i * 3 + 2] = tmp.z;
  }

  // ---- Water spray particles.
  const S = 700;
  const sprayPos = new Float32Array(S * 3);
  const sprayVel = new Float32Array(S * 3);
  const sprayLife = new Float32Array(S);
  const sprayGeo = new THREE.BufferGeometry();
  sprayGeo.setAttribute('position', new THREE.BufferAttribute(sprayPos, 3));
  const sprayMat = new THREE.PointsMaterial({ color: 0xe8f6ff, size: 1.6, transparent: true, opacity: 0.8, depthWrite: false });
  const spray = new THREE.Points(sprayGeo, sprayMat);
  spray.frustumCulled = false;
  scene.add(spray);
  let sprayIdx = 0;
  for (let i = 0; i < S; i++) sprayPos[i * 3 + 1] = -9999;

  // ---- Surge shock rings.
  const shockGeo = new THREE.TorusGeometry(1, 0.035, 4, 48);
  const shocks = [];
  function surgeBurst(pos, quat) {
    const m = new THREE.Mesh(shockGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.1, 1.5, 2.0), transparent: true, depthWrite: false, fog: false }));
    m.position.copy(pos);
    m.quaternion.copy(quat);
    m.userData.age = 0;
    scene.add(m);
    shocks.push(m);
  }

  function update(dt, camera, player) {
    const s = player.state;
    const speed = s.speed;
    const dir = s.moveDir;

    // Streaks
    if (!seeded) { for (let i = 0; i < N; i++) respawn(i, camera.position, dir, true); seeded = true; }
    const intensity = THREE.MathUtils.smoothstep(speed, 140, 700);
    mat.opacity = 0.15 + intensity * 0.75;
    streaks.visible = speed > 60;
    const len = Math.min(0.05, 6 / Math.max(speed, 1)) * speed * (0.6 + intensity);
    for (let i = 0; i < N; i++) {
      tmp.set(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]).sub(camera.position);
      const along = tmp.dot(dir);
      if (along < -10 || along > 650 || tmp.lengthSq() > 700 * 700) {
        respawn(i, camera.position, dir, false);
      }
      const o = i * 6;
      const x = pts[i * 3], y = pts[i * 3 + 1], z = pts[i * 3 + 2];
      linePos[o] = x; linePos[o + 1] = y; linePos[o + 2] = z;
      linePos[o + 3] = x - dir.x * len; linePos[o + 4] = y - dir.y * len; linePos[o + 5] = z - dir.z * len;
      const b = 0.55 + (i % 7) * 0.06;
      lineCol[o] = b; lineCol[o + 1] = b; lineCol[o + 2] = b * 1.05;
      lineCol[o + 3] = 0; lineCol[o + 4] = 0; lineCol[o + 5] = 0;
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;

    // Spray
    if (s.nearWater && speed > 60) {
      const rate = Math.min(1, speed / 500) * (1 - (s.pos.y - WATER_LEVEL) / 14);
      const count = Math.floor(rate * 900 * dt) + 1;
      for (let c = 0; c < count; c++) {
        const i = sprayIdx; sprayIdx = (sprayIdx + 1) % S;
        sprayPos[i * 3] = s.pos.x + (Math.random() - 0.5) * 4;
        sprayPos[i * 3 + 1] = WATER_LEVEL + 0.3;
        sprayPos[i * 3 + 2] = s.pos.z + (Math.random() - 0.5) * 4;
        const spread = speed * 0.06;
        sprayVel[i * 3] = dir.x * speed * 0.35 + (Math.random() - 0.5) * spread;
        sprayVel[i * 3 + 1] = 8 + Math.random() * (10 + speed * 0.04);
        sprayVel[i * 3 + 2] = dir.z * speed * 0.35 + (Math.random() - 0.5) * spread;
        sprayLife[i] = 1.2;
      }
    }
    for (let i = 0; i < S; i++) {
      if (sprayLife[i] <= 0) continue;
      sprayLife[i] -= dt;
      sprayVel[i * 3 + 1] -= 25 * dt;
      sprayVel[i * 3] *= 1 - 1.5 * dt; sprayVel[i * 3 + 2] *= 1 - 1.5 * dt;
      sprayPos[i * 3] += sprayVel[i * 3] * dt;
      sprayPos[i * 3 + 1] += sprayVel[i * 3 + 1] * dt;
      sprayPos[i * 3 + 2] += sprayVel[i * 3 + 2] * dt;
      if (sprayLife[i] <= 0 || sprayPos[i * 3 + 1] < WATER_LEVEL) { sprayLife[i] = 0; sprayPos[i * 3 + 1] = -9999; }
    }
    sprayGeo.attributes.position.needsUpdate = true;

    // Shocks
    for (let k = shocks.length - 1; k >= 0; k--) {
      const m = shocks[k];
      m.userData.age += dt;
      const a = m.userData.age / 0.7;
      // Ride along with the flyer so the camera never passes through it.
      m.position.copy(s.pos).addScaledVector(s.fwd, 2 - a * 6);
      m.quaternion.copy(s.quat);
      const r = 2 + a * 26;
      m.scale.set(r, r, 1);
      m.material.opacity = Math.max(0, 0.9 * (1 - a));
      if (a >= 1) { scene.remove(m); m.material.dispose(); shocks.splice(k, 1); }
    }
  }

  return { update, surgeBurst };
}
