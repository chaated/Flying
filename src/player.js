// Flight model, hero model, chase camera. Tuned for speed: cruise ~1100 km/h,
// dives build speed, Surge stacks on top.
import * as THREE from 'three';
import { groundHeight, WATER_LEVEL, HALF } from './world.js';
import { collidersNear } from './city.js';

export const TUNING = {
  cruise: 300,          // m/s with W held on the level
  accel: 220,           // m/s^2 toward cruise
  hoverDecel: 1.6,      // how fast you slow to a hover with no throttle
  brake: 3.5,
  overDrag: 0.45,       // how quickly excess speed bleeds off
  gravityAssist: 14,    // m/s^2 * -sin(pitch): dive to gain speed
  maxSpeed: 1400,
  strafe: 70,
  vertical: 70,
  surgeImpulse: 420,
  surgeCharges: 3,
  surgeRecharge: 5.0,   // seconds per charge
  mouseSens: 0.0022,
};

function buildHero() {
  const g = new THREE.Group();
  const suit = new THREE.MeshStandardMaterial({ color: 0x1f4fbf, roughness: 0.45, metalness: 0.1 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xe0b48f, roughness: 0.7 });
  const accent = new THREE.MeshStandardMaterial({ color: 0xd62a2a, roughness: 0.5 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xf2c230, roughness: 0.3, metalness: 0.6 });

  // Body lies along -Z (forward), as if flying horizontally.
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.8, 4, 10), suit);
  torso.rotation.x = Math.PI / 2;
  g.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 10), skin);
  head.position.set(0, 0.1, -0.78);
  g.add(head);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.23, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x1a1410 }));
  hair.position.copy(head.position).add(new THREE.Vector3(0, 0.02, 0.02));
  hair.rotation.x = -0.6;
  g.add(hair);
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.05, 6, 16), gold);
  belt.position.z = 0.32;
  g.add(belt);
  const emblem = new THREE.Mesh(new THREE.CircleGeometry(0.16, 5), gold);
  emblem.position.set(0, -0.33, -0.25);
  emblem.rotation.x = Math.PI / 2;
  g.add(emblem);
  // Arms stretched forward (one fist forward, classic pose).
  const armGeo = new THREE.CapsuleGeometry(0.09, 0.7, 4, 8);
  const armL = new THREE.Mesh(armGeo, suit);
  armL.rotation.x = Math.PI / 2;
  armL.position.set(-0.22, 0.05, -1.05);
  const armR = new THREE.Mesh(armGeo, suit);
  armR.rotation.x = Math.PI / 2;
  armR.position.set(0.3, -0.05, -0.4);
  armR.rotation.z = 0.3;
  const fist = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), accent);
  fist.position.set(-0.22, 0.05, -1.5);
  g.add(armL, armR, fist);
  // Legs trailing.
  const legGeo = new THREE.CapsuleGeometry(0.12, 0.85, 4, 8);
  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(legGeo, suit);
    leg.rotation.x = Math.PI / 2;
    leg.position.set(s * 0.14, -0.02, 1.05);
    g.add(leg);
    const boot = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.25, 4, 8), accent);
    boot.rotation.x = Math.PI / 2;
    boot.position.set(s * 0.14, -0.02, 1.6);
    g.add(boot);
  }
  // Cape: a subdivided plane that ripples.
  const capeGeo = new THREE.PlaneGeometry(0.9, 1.9, 6, 14);
  capeGeo.rotateX(-Math.PI / 2);
  capeGeo.translate(0, 0, 0.95);
  const cape = new THREE.Mesh(capeGeo, new THREE.MeshStandardMaterial({ color: 0xc81e1e, side: THREE.DoubleSide, roughness: 0.8 }));
  cape.position.set(0, 0.3, -0.45);
  cape.userData.base = capeGeo.attributes.position.array.slice();
  g.add(cape);
  g.userData.cape = cape;
  g.scale.setScalar(1.25);
  return g;
}

export function createPlayer(scene, camera) {
  const hero = buildHero();
  scene.add(hero);

  const s = {
    pos: new THREE.Vector3(),
    prevPos: new THREE.Vector3(),
    yaw: 0, pitch: 0, roll: 0,
    speed: 0,
    moveDir: new THREE.Vector3(0, 0, -1),
    lateral: new THREE.Vector3(),
    charges: TUNING.surgeCharges,
    rechargeT: 0,
    surgeT: 0,          // >0 right after a surge (for effects)
    surgeKick: 0,
    impact: 0,
    altitude: 0,
    nearWater: false,
    yawRate: 0,
    invertY: false,
    fwd: new THREE.Vector3(),
    quat: new THREE.Quaternion(),
  };

  const keys = new Set();
  let mdx = 0, mdy = 0;
  let surgeQueued = false;
  addEventListener('keydown', (e) => {
    keys.add(e.code);
    if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyE') && !e.repeat) surgeQueued = true;
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());
  addEventListener('mousemove', (e) => {
    if (document.pointerLockElement) { mdx += e.movementX; mdy += e.movementY; }
  });
  addEventListener('mousedown', (e) => {
    if (document.pointerLockElement && e.button === 2) surgeQueued = true;
  });
  addEventListener('contextmenu', (e) => e.preventDefault());

  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const right = new THREE.Vector3(), up = new THREE.Vector3();
  const camQ = new THREE.Quaternion();
  const camOffset = new THREE.Vector3();
  const lookAt = new THREE.Vector3();
  const step = new THREE.Vector3();
  let onSurge = null, onImpact = null;

  function place({ pos, yaw, pitch }) {
    s.pos.copy(pos); s.prevPos.copy(pos);
    s.yaw = yaw; s.pitch = pitch; s.roll = 0;
    s.speed = 0; s.lateral.set(0, 0, 0);
    s.charges = TUNING.surgeCharges; s.rechargeT = 0;
    euler.set(pitch, yaw, 0);
    s.quat.setFromEuler(euler);
    s.moveDir.set(0, 0, -1).applyQuaternion(s.quat);
    camQ.copy(s.quat);
  }

  function surge() {
    if (s.charges < 1) return false;
    s.charges -= 1;
    s.speed = Math.min(TUNING.maxSpeed, Math.max(s.speed, 120) + TUNING.surgeImpulse);
    s.surgeT = 1;
    s.surgeKick = 1;
    s.moveDir.copy(s.fwd);
    onSurge && onSurge();
    return true;
  }

  function addCharge(n = 1) {
    s.charges = Math.min(TUNING.surgeCharges, s.charges + n);
  }

  function resolveCollisions() {
    // Terrain / water surface.
    const g = groundHeight(s.pos.x, s.pos.z);
    const floor = g + 2.2;
    if (s.pos.y < floor) {
      const pen = floor - s.pos.y;
      s.pos.y = floor;
      if (s.moveDir.y < 0) {
        // Scrape: lose speed proportional to how steeply we hit.
        const steep = -s.moveDir.y;
        s.speed *= 1 - Math.min(0.6, steep * 0.7);
        s.moveDir.y = 0; s.moveDir.normalize();
        if (steep > 0.25 && s.speed > 60) s.impact = Math.max(s.impact, steep);
      }
      if (pen > 0.5 && s.speed > 200) s.impact = Math.max(s.impact, 0.15);
    }
    if (s.pos.y < WATER_LEVEL + 1.0) s.pos.y = WATER_LEVEL + 1.0;
    if (s.pos.y > 4000) s.pos.y = 4000;
    // World bounds.
    const lim = HALF - 200;
    if (Math.abs(s.pos.x) > lim) { s.pos.x = Math.sign(s.pos.x) * lim; s.moveDir.x *= -0.2; }
    if (Math.abs(s.pos.z) > lim) { s.pos.z = Math.sign(s.pos.z) * lim; s.moveDir.z *= -0.2; }

    // Buildings / bridge.
    const list = collidersNear(s.pos.x, s.pos.z);
    if (!list) return;
    const R = 1.6;
    for (const b of list) {
      if (s.pos.x < b.minX - R || s.pos.x > b.maxX + R || s.pos.z < b.minZ - R || s.pos.z > b.maxZ + R || s.pos.y < b.minY - R || s.pos.y > b.maxY + R) continue;
      const pens = [
        [s.pos.x - (b.minX - R), 'x', -1], [(b.maxX + R) - s.pos.x, 'x', 1],
        [s.pos.z - (b.minZ - R), 'z', -1], [(b.maxZ + R) - s.pos.z, 'z', 1],
        [s.pos.y - (b.minY - R), 'y', -1], [(b.maxY + R) - s.pos.y, 'y', 1],
      ];
      pens.sort((a, c) => a[0] - c[0]);
      const [d, axis, sign] = pens[0];
      s.pos[axis] += sign * d;
      const into = -s.moveDir[axis] * sign;
      if (into > 0) {
        s.moveDir[axis] = 0;
        if (s.moveDir.lengthSq() < 1e-4) s.moveDir.set(0, 1, 0);
        s.moveDir.normalize();
        s.speed *= 1 - Math.min(0.85, into);
        if (into > 0.2 && s.speed > 30) s.impact = Math.max(s.impact, into);
      }
    }
  }

  function update(dt, active) {
    s.prevPos.copy(s.pos);

    // --- Orientation from mouse ---
    const sens = TUNING.mouseSens;
    const dyaw = active ? -mdx * sens : 0;
    s.yaw += dyaw;
    s.pitch += active ? (s.invertY ? mdy : -mdy) * sens : 0;
    if (active) {
      // Arrow keys as a backup for steering.
      if (keys.has('ArrowLeft')) s.yaw += 1.8 * dt;
      if (keys.has('ArrowRight')) s.yaw -= 1.8 * dt;
      if (keys.has('ArrowUp')) s.pitch += 1.4 * dt;
      if (keys.has('ArrowDown')) s.pitch -= 1.4 * dt;
    }
    mdx = mdy = 0;
    s.pitch = THREE.MathUtils.clamp(s.pitch, -1.5, 1.5);
    s.yawRate = THREE.MathUtils.lerp(s.yawRate, dyaw / Math.max(dt, 1e-3), 1 - Math.exp(-10 * dt));

    euler.set(s.pitch, s.yaw, 0);
    s.quat.setFromEuler(euler);
    s.fwd.set(0, 0, -1).applyQuaternion(s.quat);
    right.set(1, 0, 0).applyQuaternion(s.quat);
    up.set(0, 1, 0);

    // --- Throttle ---
    const k = (c) => active && keys.has(c);
    const throttle = k('KeyW');
    const brake = k('KeyS');
    if (throttle) {
      if (s.speed < TUNING.cruise) s.speed = Math.min(TUNING.cruise, s.speed + TUNING.accel * dt);
    } else if (!brake) {
      s.speed -= s.speed * TUNING.hoverDecel * dt * (s.speed > TUNING.cruise ? 0.35 : 1);
    }
    if (brake) s.speed -= s.speed * TUNING.brake * dt + 30 * dt;
    if (s.speed > TUNING.cruise) {
      const drag = TUNING.overDrag * (s.surgeT > 0 ? 0.25 : 1);
      s.speed -= (s.speed - TUNING.cruise) * drag * dt;
    }
    // Diving converts altitude to speed; climbing costs a bit.
    if (s.speed > 20) s.speed += TUNING.gravityAssist * -s.fwd.y * dt * (s.fwd.y < 0 ? 2.2 : 1);
    s.speed = THREE.MathUtils.clamp(s.speed, 0, TUNING.maxSpeed);

    if (surgeQueued) { if (active) surge(); surgeQueued = false; }

    // Velocity direction follows facing with a tiny bit of slip for feel.
    s.moveDir.lerp(s.fwd, 1 - Math.exp(-9 * dt)).normalize();

    // Strafe & vertical.
    const strafe = (k('KeyD') ? 1 : 0) - (k('KeyA') ? 1 : 0);
    const vert = (k('Space') ? 1 : 0) - (k('ControlLeft') || k('KeyC') || k('KeyQ') ? 1 : 0);
    const targetLat = new THREE.Vector3()
      .addScaledVector(right, strafe * TUNING.strafe * (1 + s.speed / 600))
      .addScaledVector(up, vert * TUNING.vertical * (1 + s.speed / 600));
    s.lateral.lerp(targetLat, 1 - Math.exp(-5 * dt));

    // --- Integrate with substeps so we can't tunnel through buildings ---
    step.copy(s.moveDir).multiplyScalar(s.speed * dt).addScaledVector(s.lateral, dt);
    const n = Math.max(1, Math.ceil(step.length() / 6));
    step.divideScalar(n);
    for (let i = 0; i < n; i++) {
      s.pos.add(step);
      resolveCollisions();
    }

    // Recharge surge.
    if (s.charges < TUNING.surgeCharges) {
      s.rechargeT += dt;
      if (s.rechargeT >= TUNING.surgeRecharge) { s.rechargeT = 0; s.charges++; }
    } else s.rechargeT = 0;
    s.surgeT = Math.max(0, s.surgeT - dt / 2.2);
    s.surgeKick = Math.max(0, s.surgeKick - dt * 2.5);
    if (s.impact > 0) { onImpact && onImpact(s.impact); }
    const impactNow = s.impact;
    s.impact = 0;

    const g = groundHeight(s.pos.x, s.pos.z);
    s.altitude = s.pos.y - Math.max(g, WATER_LEVEL);
    s.nearWater = g < WATER_LEVEL - 1 && s.pos.y - WATER_LEVEL < 14;

    // --- Hero pose ---
    const targetRoll = THREE.MathUtils.clamp(s.yawRate * 0.35, -1.1, 1.1) - strafe * 0.35;
    s.roll = THREE.MathUtils.lerp(s.roll, targetRoll, 1 - Math.exp(-6 * dt));
    hero.position.copy(s.pos);
    // At low speed stand more upright (hover pose).
    const hover = 1 - THREE.MathUtils.smoothstep(s.speed, 15, 90);
    euler.set(s.pitch + hover * 1.25, s.yaw, s.roll);
    hero.quaternion.setFromEuler(euler);
    animateCape(hero.userData.cape, s.speed, performance.now() / 1000);

    // --- Chase camera ---
    camQ.slerp(s.quat, 1 - Math.exp(-7 * dt));
    const speedT = Math.min(1, s.speed / 900);
    camOffset.set(0, 3.8 + speedT * 0.6, 10 + speedT * 3.5 + s.surgeKick * 4);
    camOffset.applyQuaternion(camQ);
    camera.position.copy(s.pos).add(camOffset);
    // Keep the camera above ground.
    const cg = groundHeight(camera.position.x, camera.position.z) + 1.5;
    if (camera.position.y < Math.max(cg, WATER_LEVEL + 1)) camera.position.y = Math.max(cg, WATER_LEVEL + 1);
    lookAt.set(0, 1.4, -30).applyQuaternion(camQ).add(s.pos);
    camera.up.set(0, 1, 0);
    camera.lookAt(lookAt);
    camera.rotateZ(s.roll * 0.18);

    // Shake at speed / on impact.
    const shake = Math.max(0, (s.speed - 380) / 1000) * 0.12 + impactNow * 0.6 + s.surgeKick * 0.05;
    if (shake > 0) {
      camera.rotateX((Math.random() - 0.5) * shake * 0.05);
      camera.rotateY((Math.random() - 0.5) * shake * 0.05);
    }

    const fovTarget = 72 + 38 * THREE.MathUtils.smoothstep(s.speed, 60, 1000) + s.surgeKick * 10;
    camera.fov = THREE.MathUtils.lerp(camera.fov, fovTarget, 1 - Math.exp(-4 * dt));
    camera.updateProjectionMatrix();
  }

  return {
    state: s, hero, place, update, addCharge,
    set onSurge(f) { onSurge = f; },
    set onImpact(f) { onImpact = f; },
    keys,
  };
}

function animateCape(cape, speed, t) {
  const pos = cape.geometry.attributes.position;
  const base = cape.userData.base;
  const amp = 0.05 + Math.min(1, speed / 300) * 0.12;
  const freq = 6 + Math.min(1, speed / 400) * 22;
  for (let i = 0; i < pos.count; i++) {
    const z = base[i * 3 + 2];
    const along = Math.max(0, z);
    pos.array[i * 3 + 1] = base[i * 3 + 1] + Math.sin(t * freq - along * 5 + base[i * 3] * 3) * amp * along
      - (1 - Math.min(1, speed / 60)) * along * 0.9;
  }
  pos.needsUpdate = true;
  cape.geometry.computeVertexNormals();
}
