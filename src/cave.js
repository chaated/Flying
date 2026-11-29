// The floating cave: a twisting tunnel into a giant crystal geode and out
// through a second tunnel. Rock shell outside, psychedelic tunnel inside.
import * as THREE from 'three';
import { makeMaterial } from './shaders.js';
import { CAVE } from './layout.js';
import { rng } from './world.js';

const R = CAVE.radius;
const R_OUT = R + 38;
const G = CAVE.geode;
const G_OUT = G.r + 55;

// ---------------------------------------------------------------------------
// Collision helpers
function sampleCurve(curve, n) {
  const pts = [];
  for (let i = 0; i <= n; i++) pts.push(curve.getPoint(i / n));
  return pts;
}
const tubes = [
  { pts: sampleCurve(CAVE.curve1, 300), openStart: true, openEnd: false },
  { pts: sampleCurve(CAVE.curve2, 300), openStart: false, openEnd: true },
];
for (const t of tubes) {
  t.box = new THREE.Box3().setFromPoints(t.pts).expandByScalar(R_OUT + 20);
}
const caveBox = new THREE.Box3().union(tubes[0].box).union(tubes[1].box)
  .union(new THREE.Box3().setFromCenterAndSize(G.c, new THREE.Vector3(1, 1, 1).multiplyScalar(G_OUT * 2 + 40)));

const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpP = new THREE.Vector3();
// Nearest point on a sampled tube; t in [0,1], plus whether projection hit an end.
function nearestOnTube(tube, p, out) {
  const pts = tube.pts;
  let bi = 0, bd = Infinity;
  for (let i = 0; i < pts.length; i += 3) {
    const d = pts[i].distanceToSquared(p);
    if (d < bd) { bd = d; bi = i; }
  }
  let best = Infinity;
  const lo = Math.max(0, bi - 4), hi = Math.min(pts.length - 1, bi + 4);
  for (let i = lo; i < hi; i++) {
    tmpA.copy(pts[i]);
    tmpB.copy(pts[i + 1]).sub(tmpA);
    const raw = tmpP.copy(p).sub(tmpA).dot(tmpB) / tmpB.lengthSq();
    const s = Math.max(0, Math.min(1, raw));
    const q = tmpA.addScaledVector(tmpB, s);
    const d = q.distanceTo(p);
    if (d < best) {
      best = d;
      out.point.copy(q);
      out.t = (i + s) / (pts.length - 1);
      out.beyond = (i === 0 && raw < 0) || (i === pts.length - 2 && raw > 1);
    }
  }
  out.dist = best;
  return out;
}

const info = [{ point: new THREE.Vector3() }, { point: new THREE.Vector3() }];

// Returns new "inside the cave" state. Mutates pos. `hitOut` gets a normal on contact.
export function resolveCave(pos, wasInside, pad, hitOut) {
  if (!caveBox.containsPoint(pos)) return false;
  const a = nearestOnTube(tubes[0], pos, info[0]);
  const b = nearestOnTube(tubes[1], pos, info[1]);
  const gd = pos.distanceTo(G.c);
  const inT = [!a.beyond && a.dist < R, !b.beyond && b.dist < R];
  const inG = gd < G.r;
  const count = (inT[0] ? 1 : 0) + (inT[1] ? 1 : 0) + (inG ? 1 : 0);
  const inside = count > 0;
  hitOut.hit = false;

  const pushToRadius = (center, radius, outward) => {
    const dir = tmpP.copy(pos).sub(center);
    const len = dir.length() || 1;
    dir.divideScalar(len);
    pos.copy(center).addScaledVector(dir, radius);
    hitOut.hit = true;
    hitOut.normal.copy(dir).multiplyScalar(outward ? 1 : -1);
  };

  if (wasInside) {
    if (count === 1) {
      // Keep away from the single wall we're near.
      if (inT[0] && a.dist > R - pad) pushToRadius(a.point, R - pad, false);
      else if (inT[1] && b.dist > R - pad) pushToRadius(b.point, R - pad, false);
      else if (inG && gd > G.r - pad) pushToRadius(G.c, G.r - pad, false);
      return true;
    }
    if (inside) return true;
    // Left every volume: only allowed out of the two open mouths.
    if ((a.beyond && a.t < 0.5 && a.dist < R * 1.3) || (b.beyond && b.t > 0.5 && b.dist < R * 1.3)) return false;
    // Otherwise push back into whichever volume is closest.
    const da = a.dist - R, db = b.dist - R, dg = gd - G.r;
    if (dg <= da && dg <= db) pushToRadius(G.c, G.r - pad, false);
    else if (da <= db) pushToRadius(a.point, R - pad, false);
    else pushToRadius(b.point, R - pad, false);
    return true;
  }

  // Coming from outside.
  if (inside) {
    const viaMouth = (inT[0] && a.t < 0.04) || (inT[1] && b.t > 0.96);
    if (viaMouth) return true;
  }
  // Solid rock shell.
  if (gd < G_OUT) { pushToRadius(G.c, G_OUT + pad, true); return false; }
  if (!a.beyond && a.dist < R_OUT && !(a.t < 0.04 && a.dist < R)) { pushToRadius(a.point, R_OUT + pad, true); return false; }
  if (!b.beyond && b.dist < R_OUT && !(b.t > 0.96 && b.dist < R)) { pushToRadius(b.point, R_OUT + pad, true); return false; }
  return false;
}

// ---------------------------------------------------------------------------
// Visuals
function crossingT(curve, from, to) {
  // Binary search for where the curve crosses the geode sphere.
  let lo = from, hi = to;
  const inside = (t) => curve.getPoint(t).distanceTo(G.c) < G.r;
  const loIn = inside(lo);
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (inside(mid) === loIn) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

function subCurve(curve, t0, t1, n = 80) {
  const pts = [];
  for (let i = 0; i <= n; i++) pts.push(curve.getPoint(t0 + (t1 - t0) * i / n));
  return new THREE.CatmullRomCurve3(pts);
}

function lumpy(geo, amp, freq, seed) {
  const pos = geo.attributes.position;
  const nrm = geo.attributes.normal;
  const r = rng(seed);
  const ph = [r() * 10, r() * 10, r() * 10];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n = Math.sin(x * freq + ph[0]) * Math.sin(y * freq * 1.3 + ph[1]) * Math.sin(z * freq * 0.9 + ph[2])
      + 0.5 * Math.sin(x * freq * 2.7 + y * freq * 1.9 + ph[2]);
    const d = amp * (0.6 + 0.4 * n);
    pos.setXYZ(i, x + nrm.getX(i) * d, y + nrm.getY(i) * d, z + nrm.getZ(i) * d);
  }
  geo.computeVertexNormals();
  return geo;
}

function sphereWithHoles(radius, holes, detail, inward) {
  const geo = new THREE.IcosahedronGeometry(radius, detail);
  const pos = geo.attributes.position;
  const keep = [];
  const c = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    c.set(0, 0, 0);
    for (let k = 0; k < 3; k++) c.add(new THREE.Vector3().fromBufferAttribute(pos, i + k));
    c.normalize();
    let ok = true;
    for (const h of holes) if (c.dot(h.dir) > h.cos) { ok = false; break; }
    if (ok) for (let k = 0; k < 3; k++) keep.push(pos.getX(i + k), pos.getY(i + k), pos.getZ(i + k));
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(keep, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(keep.length / 3 * 2), 2));
  out.computeVertexNormals();
  if (inward) {
    const nr = out.attributes.normal;
    for (let i = 0; i < nr.count; i++) nr.setXYZ(i, -nr.getX(i), -nr.getY(i), -nr.getZ(i));
  }
  return out;
}

export function buildCave(scene) {
  const group = new THREE.Group();
  group.name = 'cave';
  const t1 = crossingT(CAVE.curve1, 0, 1);
  const t2 = crossingT(CAVE.curve2, 0, 1);
  const segs = [subCurve(CAVE.curve1, 0, t1), subCurve(CAVE.curve2, t2, 1)];

  const holeDirs = [CAVE.curve1.getPoint(t1), CAVE.curve2.getPoint(t2)].map((p) => p.clone().sub(G.c).normalize());

  segs.forEach((curve, i) => {
    const len = curve.getLength();
    const inner = new THREE.TubeGeometry(curve, 220, R, 28, false);
    const innerMat = makeMaterial('caveInner', { side: THREE.BackSide, uniforms: { uAlong: len / 9 } });
    group.add(new THREE.Mesh(inner, innerMat));

    const outer = lumpy(new THREE.TubeGeometry(curve, 120, R_OUT, 20, false), 22, 0.02, 11 + i);
    group.add(new THREE.Mesh(outer, makeMaterial('rock', { uniforms: { uHue: 0.7 + i * 0.1 } })));

    // Glowing rim + rock cap at the open mouth.
    const mouthT = i === 0 ? 0 : 1;
    const mp = curve.getPoint(mouthT);
    const tan = curve.getTangent(mouthT);
    const cap = new THREE.Mesh(new THREE.RingGeometry(R, R_OUT + 30, 40, 1),
      makeMaterial('rock', { side: THREE.DoubleSide, uniforms: { uHue: 0.75 } }));
    cap.position.copy(mp);
    cap.lookAt(mp.clone().add(tan));
    group.add(cap);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R + 2, 4, 10, 64), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 2.2, 2.0) }));
    rim.position.copy(mp);
    rim.lookAt(mp.clone().add(tan));
    group.add(rim);
  });

  // Geode: lumpy rock outside, crystal-lined inside, holes where the tunnels join.
  const holesOuter = holeDirs.map((dir) => ({ dir, cos: Math.cos(Math.asin(Math.min(0.99, (R_OUT + 6) / G_OUT))) }));
  const holesInner = holeDirs.map((dir) => ({ dir, cos: Math.cos(Math.asin(Math.min(0.99, (R + 2) / G.r))) }));
  const shell = sphereWithHoles(G_OUT, holesOuter, 5, false);
  lumpy(shell, 30, 0.012, 5);
  const shellMesh = new THREE.Mesh(shell, makeMaterial('rock', { side: THREE.DoubleSide, uniforms: { uHue: 0.8 } }));
  shellMesh.position.copy(G.c);
  group.add(shellMesh);

  const innerG = sphereWithHoles(G.r, holesInner, 5, true);
  const innerMesh = new THREE.Mesh(innerG, makeMaterial('rock', { side: THREE.DoubleSide, uniforms: { uHue: 0.6 } }));
  innerMesh.position.copy(G.c);
  group.add(innerMesh);
  // Fill the gap between inner sphere and outer shell around each hole.
  holeDirs.forEach((dir) => {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(R + 2, R + 2, G_OUT - G.r + 40, 28, 1, true),
      makeMaterial('caveInner', { side: THREE.BackSide, uniforms: { uAlong: 6 } }));
    const mid = G.c.clone().addScaledVector(dir, (G.r + G_OUT) / 2);
    ring.position.copy(mid);
    ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    group.add(ring);
  });

  // Giant crystals growing inward from the geode wall.
  const r = rng(77);
  const crystalGeo = crystalGeometry();
  const count = 260;
  const inst = new THREE.InstancedMesh(crystalGeo, makeMaterial('crystal', { uniforms: { uGlow: 0.55 } }), count);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(), jitter = new THREE.Vector3();
  let placed = 0;
  while (placed < count) {
    dir.set(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1).normalize();
    if (holeDirs.some((h) => h.dot(dir) > 0.8)) continue;
    // Keep the middle of the chamber (where the ring is) clear.
    jitter.set(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(0.6);
    const inward = dir.clone().negate().add(jitter).normalize();
    p.copy(G.c).addScaledVector(dir, G.r + 5);
    q.setFromUnitVectors(up, inward);
    const len = 30 + r() * 110;
    s.set(len * 0.28, len, len * 0.28);
    m.compose(p, q, s);
    inst.setMatrixAt(placed, m);
    inst.setColorAt(placed, new THREE.Color().setHSL(r(), 0.6, 0.7));
    placed++;
  }
  inst.computeBoundingSphere();
  group.add(inst);

  // Crystal spikes on the outside of the tunnels.
  const spikes = new THREE.InstancedMesh(crystalGeo, makeMaterial('crystal', { uniforms: { uGlow: 1.0, uHue: 0.3 } }), 160);
  for (let i = 0; i < 160; i++) {
    const curve = segs[i % 2];
    const t = 0.05 + r() * 0.9;
    const c = curve.getPoint(t);
    const tan = curve.getTangent(t);
    const nrm = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).cross(tan).normalize();
    p.copy(c).addScaledVector(nrm, R_OUT + 5);
    q.setFromUnitVectors(up, nrm.add(tan.multiplyScalar((r() - 0.5) * 0.8)).normalize());
    const len = 25 + r() * 80;
    s.set(len * 0.3, len, len * 0.3);
    m.compose(p, q, s);
    spikes.setMatrixAt(i, m);
    spikes.setColorAt(i, new THREE.Color().setHSL(r(), 0.7, 0.7));
  }
  spikes.computeBoundingSphere();
  group.add(spikes);

  scene.add(group);
  return group;
}

// A hexagonal crystal with a pointed tip; base at y=0, tip at y=1.
export function crystalGeometry() {
  const pts = [new THREE.Vector2(0, -0.05), new THREE.Vector2(0.42, 0), new THREE.Vector2(0.5, 0.7), new THREE.Vector2(0, 1)];
  const g = new THREE.LatheGeometry(pts, 6).toNonIndexed();
  g.computeVertexNormals();
  return g;
}
