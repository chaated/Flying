// The ring course: ring placement, highlighting (next + the one after), pass
// detection, timing and the WoW-style guide arrow above the flyer.
import * as THREE from 'three';
import { surfaceHeight, groundHeight, riverX, CITY } from './world.js';
import { BRIDGE_Z } from './city.js';

// [x, z, heightAboveSurface | {y: absolute}, radius?]
const C = CITY;
const ave = C.z;                       // main east-west avenue
const southSt = C.z - 3 * C.spacing;   // street the course turns onto
const eastAve = C.x + 2 * C.spacing;   // north-south avenue
const DEF = [
  // Forest descent from the northern foothills toward the lake.
  [0, 5000, 70, 30],
  [350, 4550, 38],
  [800, 4150, 32],
  // Skim the lake.
  [1250, 3800, 22],
  [1700, 3450, 20],
  [2150, 3050, 24],
  // Over the ridge, then a big high ring to dive from.
  [2050, 2300, 70],
  [1300, 1600, 260, 34],
  [-100, 1300, 120, 28],
  // Down into the river canyon and follow it south.
  [riverX(1000), 1000, 24],
  [riverX(300), 300, 22],
  [riverX(-400), -400, 22],
  [riverX(BRIDGE_Z), BRIDGE_Z, { y: 28 }, 20],   // under the bridge
  // Long straight east (boost lane!) to the city.
  [-1500, -1350, 45],
  [-400, -1600, 32],
  [700, -1750, 40],
  // City: down the main avenue, south, then west between the towers.
  [1900, ave, { y: C.h + 32 }, 21],
  [2350, ave, { y: C.h + 28 }, 20],
  [2780, ave, { y: C.h + 40 }, 20],
  [eastAve, C.z - 260, { y: C.h + 38 }, 20],
  [eastAve - 120, southSt, { y: C.h + 34 }, 20],
  [2400, southSt, { y: C.h + 30 }, 20],
  [1950, southSt, { y: C.h + 55 }, 22],
  // Out over the southern forest to the finish.
  [1400, -2900, 55],
  [650, -3450, 32],
  [-150, -3250, 45],
  [-850, -2600, 80, 32],
];

export function buildCourse(scene) {
  const rings = DEF.map(([x, z, hgt, radius = 24]) => {
    const y = typeof hgt === 'object' ? hgt.y : surfaceHeight(x, z) + Math.max(hgt, radius + 6);
    return { pos: new THREE.Vector3(x, y, z), radius };
  });
  // Orient each ring along the path (average of in/out directions).
  rings.forEach((r, i) => {
    const prev = rings[Math.max(0, i - 1)].pos, next = rings[Math.min(rings.length - 1, i + 1)].pos;
    const a = i > 0 ? r.pos.clone().sub(prev).normalize() : new THREE.Vector3();
    const b = i < rings.length - 1 ? next.clone().sub(r.pos).normalize() : new THREE.Vector3();
    r.normal = a.add(b).normalize();
  });

  const group = new THREE.Group();
  group.name = 'course';
  const torus = new THREE.TorusGeometry(1, 0.075, 10, 56);
  const inner = new THREE.TorusGeometry(0.86, 0.018, 6, 56);
  const COLORS = {
    next: new THREE.Color(1.9, 1.25, 0.12),
    after: new THREE.Color(0.25, 0.75, 1.7),
    idle: new THREE.Color(0.45, 0.55, 0.75),
    start: new THREE.Color(0.25, 1.9, 0.45),
    finish: new THREE.Color(1.9, 0.35, 1.4),
  };
  for (const r of rings) {
    const mat = new THREE.MeshBasicMaterial({ color: COLORS.idle.clone(), transparent: true, opacity: 0.5, fog: false });
    const mesh = new THREE.Mesh(torus, mat);
    const glow = new THREE.Mesh(inner, mat);
    mesh.add(glow);
    mesh.position.copy(r.pos);
    mesh.scale.setScalar(r.radius);
    mesh.lookAt(r.pos.clone().add(r.normal));
    group.add(mesh);
    r.mesh = mesh;
    r.mat = mat;
    r.pulse = 0;
  }
  scene.add(group);

  // Guide arrow (lives above the player, points at the next ring).
  const arrow = new THREE.Group();
  const arrowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.25, 0.8, 0.08), fog: false, transparent: true, opacity: 0.9 });
  // Flat chevron arrow lying in the plane we look down on, tip toward +Z.
  const shape = new THREE.Shape();
  shape.moveTo(0, 1.5);
  shape.lineTo(0.95, 0.2);
  shape.lineTo(0.35, 0.2);
  shape.lineTo(0.35, -1.1);
  shape.lineTo(-0.35, -1.1);
  shape.lineTo(-0.35, 0.2);
  shape.lineTo(-0.95, 0.2);
  shape.closePath();
  const arrowGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.14, bevelEnabled: false });
  arrowGeo.translate(0, 0, -0.07).rotateX(Math.PI / 2); // shape +Y -> world +Z
  const arrowMesh = new THREE.Mesh(arrowGeo, arrowMat);
  arrow.add(arrowMesh);
  scene.add(arrow);

  // Burst effect when a ring is collected.
  const bursts = [];
  const burstGeo = new THREE.TorusGeometry(1, 0.04, 6, 48);

  const state = {
    rings,
    next: 0,
    running: false,
    finished: false,
    time: 0,
    lastTime: null,
    splits: [],
    best: loadBest(),
    onPass: null,
    onFinish: null,
    onStart: null,
  };

  function restyle() {
    rings.forEach((r, i) => {
      let c, o, vis = true;
      if (i < state.next) { vis = false; }
      else if (i === state.next) { c = i === 0 ? COLORS.start : i === rings.length - 1 ? COLORS.finish : COLORS.next; o = 1; }
      else if (i === state.next + 1) { c = i === rings.length - 1 ? COLORS.finish : COLORS.after; o = 0.85; }
      else { c = COLORS.idle; o = 0.28; }
      if (state.finished) { vis = true; c = COLORS.idle; o = 0.22; }
      r.mesh.visible = vis;
      if (c) { r.mat.color.copy(c); r.mat.opacity = o; }
    });
  }

  function reset() {
    state.next = 0;
    state.running = false;
    state.finished = false;
    state.time = 0;
    state.splits = [];
    restyle();
  }
  reset();

  const tmp = new THREE.Vector3(), hit = new THREE.Vector3(), seg = new THREE.Vector3();

  function checkPass(prevPos, pos) {
    if (state.finished) return;
    const r = rings[state.next];
    const d0 = tmp.copy(prevPos).sub(r.pos).dot(r.normal);
    const d1 = tmp.copy(pos).sub(r.pos).dot(r.normal);
    if (d0 <= 0 && d1 > 0) {
      const t = d0 / (d0 - d1);
      hit.copy(prevPos).lerp(pos, t);
      if (hit.distanceTo(r.pos) <= r.radius * 1.12) passRing(r);
    } else if (pos.distanceTo(r.pos) < r.radius * 0.5) {
      passRing(r); // very generous fallback for grazing the centre
    }
  }

  function passRing(r) {
    const i = state.next;
    const b = new THREE.Mesh(burstGeo, new THREE.MeshBasicMaterial({ color: r.mat.color.clone(), transparent: true, fog: false }));
    b.position.copy(r.pos);
    b.quaternion.copy(r.mesh.quaternion);
    b.scale.setScalar(r.radius);
    b.userData = { age: 0, r: r.radius };
    group.add(b);
    bursts.push(b);

    if (i === 0) {
      state.running = true;
      state.time = 0;
      state.onStart && state.onStart();
    }
    state.splits.push(state.time);
    state.next++;
    if (state.next >= rings.length) {
      state.running = false;
      state.finished = true;
      const t = state.time;
      const isBest = state.best == null || t < state.best;
      if (isBest) { state.best = t; saveBest(t); }
      state.lastTime = t;
      state.onFinish && state.onFinish(t, isBest);
    } else if (i > 0) {
      state.onPass && state.onPass(i, rings.length);
    }
    restyle();
  }

  const arrowTarget = new THREE.Vector3();
  function update(dt, t, playerPos, prevPos) {
    if (state.running) state.time += dt;
    checkPass(prevPos, playerPos);

    // Pulse next ring.
    if (!state.finished && rings[state.next]) {
      const r = rings[state.next];
      r.mesh.scale.setScalar(r.radius * (1 + Math.sin(t * 6) * 0.03));
    }
    for (let k = bursts.length - 1; k >= 0; k--) {
      const b = bursts[k];
      b.userData.age += dt;
      const a = b.userData.age / 0.6;
      b.scale.setScalar(b.userData.r * (1 + a * 1.8));
      b.material.opacity = Math.max(0, 1 - a);
      if (a >= 1) { group.remove(b); b.material.dispose(); bursts.splice(k, 1); }
    }

    // Arrow.
    if (state.finished) { arrow.visible = false; return; }
    arrow.visible = true;
    arrow.position.copy(playerPos).y += 2.4;
    arrowTarget.copy(rings[state.next].pos);
    arrow.lookAt(arrowTarget);
    const dist = playerPos.distanceTo(arrowTarget);
    arrow.scale.setScalar(dist < 60 ? 0.8 : 1.4);
  }

  // Spawn: behind the start ring, facing it.
  function startTransform() {
    const r0 = rings[0];
    const dir = r0.normal.clone();
    const p = r0.pos.clone().addScaledVector(dir, -420);
    p.y = Math.max(p.y, groundHeight(p.x, p.z) + 60);
    const look = r0.pos.clone().sub(p).normalize();
    return { pos: p, yaw: Math.atan2(-look.x, -look.z), pitch: Math.asin(look.y) };
  }

  return Object.assign(state, { update, reset, startTransform, distanceToNext: (p) => state.finished ? 0 : p.distanceTo(rings[state.next].pos) });
}

function loadBest() {
  try { const v = parseFloat(localStorage.getItem('skyrush.best.course1')); return isFinite(v) ? v : null; } catch { return null; }
}
function saveBest(t) {
  try { localStorage.setItem('skyrush.best.course1', String(t)); } catch { /* ignore */ }
}
