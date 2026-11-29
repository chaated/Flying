// The ring course: highlighting (next + the one after), pass detection, timing
// and the WoW-style guide arrow above the flyer.
import * as THREE from 'three';
import { groundHeight } from './world.js';
import { COURSE } from './layout.js';

export function buildCourse(scene) {
  const rings = COURSE.map(({ pos, radius }) => ({ pos: pos.clone(), radius }));
  rings.forEach((r, i) => {
    const prev = rings[Math.max(0, i - 1)].pos, next = rings[Math.min(rings.length - 1, i + 1)].pos;
    const a = i > 0 ? r.pos.clone().sub(prev).normalize() : new THREE.Vector3();
    const b = i < rings.length - 1 ? next.clone().sub(r.pos).normalize() : new THREE.Vector3();
    r.normal = a.add(b).normalize();
  });

  const group = new THREE.Group();
  group.name = 'course';
  const torus = new THREE.TorusGeometry(1, 0.07, 12, 72);
  const gyro = new THREE.TorusGeometry(1.18, 0.022, 6, 72);
  const COLORS = {
    next: new THREE.Color(4.0, 2.4, 0.2),
    after: new THREE.Color(0.2, 1.6, 3.2),
    idle: new THREE.Color(0.6, 0.35, 0.9),
    start: new THREE.Color(0.3, 4.0, 0.8),
    finish: new THREE.Color(4.0, 0.4, 3.0),
  };
  for (const r of rings) {
    const mat = new THREE.MeshBasicMaterial({ color: COLORS.idle.clone(), transparent: true, opacity: 0.5 });
    const mesh = new THREE.Mesh(torus, mat);
    const g1 = new THREE.Mesh(gyro, mat);
    const g2 = new THREE.Mesh(gyro, mat);
    g2.scale.setScalar(1.1);
    mesh.add(g1, g2);
    mesh.position.copy(r.pos);
    mesh.scale.setScalar(r.radius);
    mesh.lookAt(r.pos.clone().add(r.normal));
    group.add(mesh);
    Object.assign(r, { mesh, mat, g1, g2, spin: Math.random() * 6 });
  }
  scene.add(group);

  // Guide arrow: flat chevron, lives above the player and points at the next ring.
  const arrow = new THREE.Group();
  const arrowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.0, 0.1), transparent: true, opacity: 0.9 });
  const shape = new THREE.Shape();
  shape.moveTo(0, 1.5); shape.lineTo(0.95, 0.2); shape.lineTo(0.35, 0.2); shape.lineTo(0.35, -1.1);
  shape.lineTo(-0.35, -1.1); shape.lineTo(-0.35, 0.2); shape.lineTo(-0.95, 0.2); shape.closePath();
  const arrowGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.14, bevelEnabled: false });
  arrowGeo.translate(0, 0, -0.07).rotateX(Math.PI / 2);
  arrow.add(new THREE.Mesh(arrowGeo, arrowMat));
  scene.add(arrow);

  const state = {
    rings, next: 0, running: false, finished: false, time: 0, splits: [],
    best: loadBest(), onPass: null, onFinish: null, onStart: null,
  };

  function restyle() {
    rings.forEach((r, i) => {
      let c, o, vis = true;
      if (i < state.next) vis = false;
      else if (i === state.next) { c = i === 0 ? COLORS.start : i === rings.length - 1 ? COLORS.finish : COLORS.next; o = 1; }
      else if (i === state.next + 1) { c = i === rings.length - 1 ? COLORS.finish : COLORS.after; o = 0.9; }
      else { c = COLORS.idle; o = 0.35; }
      if (state.finished) { vis = true; c = COLORS.idle; o = 0.3; }
      r.mesh.visible = vis;
      r.g1.visible = r.g2.visible = vis && o >= 0.9;
      if (c) { r.mat.color.copy(c); r.mat.opacity = o; }
    });
  }

  function reset() {
    state.next = 0; state.running = false; state.finished = false; state.time = 0; state.splits = [];
    restyle();
  }
  reset();

  const tmp = new THREE.Vector3(), hit = new THREE.Vector3();
  function checkPass(prevPos, pos) {
    if (state.finished) return;
    const r = rings[state.next];
    const d0 = tmp.copy(prevPos).sub(r.pos).dot(r.normal);
    const d1 = tmp.copy(pos).sub(r.pos).dot(r.normal);
    if (d0 <= 0 && d1 > 0) {
      hit.copy(prevPos).lerp(pos, d0 / (d0 - d1));
      if (hit.distanceTo(r.pos) <= r.radius * 1.12) passRing(r);
    } else if (pos.distanceTo(r.pos) < r.radius * 0.5) {
      passRing(r);
    }
  }

  function passRing(r) {
    const i = state.next;
    if (i === 0) { state.running = true; state.time = 0; state.onStart && state.onStart(r); }
    state.splits.push(state.time);
    state.next++;
    if (state.next >= rings.length) {
      state.running = false; state.finished = true;
      const t = state.time;
      const isBest = state.best == null || t < state.best;
      if (isBest) { state.best = t; saveBest(t); }
      state.onFinish && state.onFinish(t, isBest, r);
    } else if (i > 0) {
      state.onPass && state.onPass(r, i, rings.length);
    }
    restyle();
  }

  function update(dt, t, playerPos, prevPos) {
    if (state.running) state.time += dt;
    checkPass(prevPos, playerPos);

    for (let i = state.next; i < Math.min(rings.length, state.next + 2); i++) {
      const r = rings[i];
      r.spin += dt;
      r.g1.rotation.set(r.spin * 1.3, r.spin * 0.7, 0);
      r.g2.rotation.set(0, r.spin * -1.1, r.spin * 0.5);
      if (i === state.next) r.mesh.scale.setScalar(r.radius * (1 + Math.sin(t * 6) * 0.04));
    }

    if (state.finished) { arrow.visible = false; return; }
    arrow.visible = true;
    arrow.position.copy(playerPos).y += 2.4;
    const target = rings[state.next].pos;
    arrow.lookAt(target);
    arrow.scale.setScalar(playerPos.distanceTo(target) < 60 ? 0.8 : 1.4);
  }

  function startTransform() {
    const r0 = rings[0];
    const p = r0.pos.clone().addScaledVector(r0.normal, -420);
    p.y = Math.max(p.y, groundHeight(p.x, p.z) + 60);
    const look = r0.pos.clone().sub(p).normalize();
    return { pos: p, yaw: Math.atan2(-look.x, -look.z), pitch: Math.asin(look.y) };
  }

  return Object.assign(state, {
    update, reset, startTransform,
    distanceToNext: (p) => (state.finished ? 0 : p.distanceTo(rings[state.next].pos)),
  });
}

const KEY = 'skyrush.best.cosmic1';
function loadBest() {
  try { const v = parseFloat(localStorage.getItem(KEY)); return isFinite(v) ? v : null; } catch { return null; }
}
function saveBest(t) {
  try { localStorage.setItem(KEY, String(t)); } catch { /* ignore */ }
}
