// Flight model and chase camera (the hero model lives in hero.js). Tuned for speed: cruise ~1100 km/h,
// dives build speed, Surge stacks on top.
import * as THREE from 'three';
import { groundHeight, WATER_LEVEL, HALF } from './world.js';
import { resolveShapes } from './colliders.js';
import { resolveCave } from './cave.js';
import { createHero } from './hero.js';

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

export function createPlayer(scene, camera, renderer) {
  const hero = createHero(scene, renderer);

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
    inCave: false,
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
    s.speed = 0; s.lateral.set(0, 0, 0); s.inCave = false;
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

  const caveHit = { hit: false, normal: new THREE.Vector3() };
  const hitN = new THREE.Vector3();

  // Slide along a surface with normal n (pointing out of the obstacle).
  function slide(nx, ny, nz) {
    hitN.set(nx, ny, nz);
    const into = -s.moveDir.dot(hitN);
    if (into <= 0) return;
    s.moveDir.addScaledVector(hitN, into);
    if (s.moveDir.lengthSq() < 1e-4) s.moveDir.copy(hitN);
    s.moveDir.normalize();
    s.speed *= 1 - Math.min(0.8, into * 0.9);
    if (into > 0.2 && s.speed > 30) s.impact = Math.max(s.impact, into);
  }

  function resolveCollisions() {
    // The floating cave (tunnel walls from inside, rock from outside).
    s.inCave = resolveCave(s.pos, s.inCave, 3, caveHit);
    if (caveHit.hit) slide(caveHit.normal.x, caveHit.normal.y, caveHit.normal.z);

    // Terrain / sea surface.
    const g = groundHeight(s.pos.x, s.pos.z);
    const floor = g + 2.2;
    if (s.pos.y < floor) {
      s.pos.y = floor;
      if (s.moveDir.y < 0) {
        const steep = -s.moveDir.y;
        s.speed *= 1 - Math.min(0.6, steep * 0.7);
        s.moveDir.y = 0; s.moveDir.normalize();
        if (steep > 0.25 && s.speed > 60) s.impact = Math.max(s.impact, steep);
      }
    }
    if (s.pos.y < WATER_LEVEL + 1.0) s.pos.y = WATER_LEVEL + 1.0;
    if (s.pos.y > 5000) s.pos.y = 5000;
    const lim = HALF - 200;
    if (Math.abs(s.pos.x) > lim) { s.pos.x = Math.sign(s.pos.x) * lim; s.moveDir.x *= -0.2; }
    if (Math.abs(s.pos.z) > lim) { s.pos.z = Math.sign(s.pos.z) * lim; s.moveDir.z *= -0.2; }

    // Spires, mushrooms, islands, planets.
    const n = resolveShapes(s.pos, 1.8);
    if (n) slide(n.x, n.y, n.z);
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
    hero.root.position.copy(s.pos);
    // Hovering: stay level whatever the camera is doing. Flying: follow the pitch.
    const flyT = THREE.MathUtils.smoothstep(s.speed, 15, 140);
    euler.set(s.pitch * flyT, s.yaw, s.roll);
    hero.root.quaternion.setFromEuler(euler);
    hero.update(dt, s, { throttle, brake, strafe, vert });

    // --- Chase camera ---
    camQ.slerp(s.quat, 1 - Math.exp(-7 * dt));
    const speedT = Math.min(1, s.speed / 900);
    // Pull the camera in tight inside the cave so it can't clip through the walls.
    s.camTight = THREE.MathUtils.lerp(s.camTight ?? 0, s.inCave ? 1 : 0, 1 - Math.exp(-4 * dt));
    const ct = 1 - s.camTight * 0.4;
    camOffset.set(0, (3.1 + speedT * 0.7) * ct, (7.8 + speedT * 4.5 + s.surgeKick * 4) * ct);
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
