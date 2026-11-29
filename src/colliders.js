// Simple solid shapes the player bumps into: vertical cylinders (spires, island
// bodies, mushroom stems) and spheres (planets). Bucketed in a grid for speed.
const GRID = 250;
const hash = new Map();
export const shapes = [];

function insert(s, minX, maxX, minZ, maxZ) {
  shapes.push(s);
  for (let gx = Math.floor(minX / GRID); gx <= Math.floor(maxX / GRID); gx++) {
    for (let gz = Math.floor(minZ / GRID); gz <= Math.floor(maxZ / GRID); gz++) {
      const k = gx * 73856093 ^ gz * 19349663;
      let b = hash.get(k);
      if (!b) hash.set(k, (b = []));
      b.push(s);
    }
  }
}

export function addCylinder(x, z, r, y0, y1) {
  insert({ type: 'cyl', x, z, r, y0, y1 }, x - r, x + r, z - r, z + r);
}

export function addSphere(x, y, z, r) {
  insert({ type: 'sph', x, y, z, r }, x - r, x + r, z - r, z + r);
}

export function shapesNear(x, z) {
  return hash.get(Math.floor(x / GRID) * 73856093 ^ Math.floor(z / GRID) * 19349663);
}

// Pushes `pos` out of any shape. Returns the push normal (or null) so the
// caller can kill velocity going into it.
const n = { x: 0, y: 0, z: 0 };
export function resolveShapes(pos, pad) {
  const list = shapesNear(pos.x, pos.z);
  if (!list) return null;
  let hit = null;
  for (const s of list) {
    if (s.type === 'cyl') {
      if (pos.y < s.y0 - pad || pos.y > s.y1 + pad) continue;
      const dx = pos.x - s.x, dz = pos.z - s.z;
      const d = Math.hypot(dx, dz);
      const R = s.r + pad;
      if (d >= R) continue;
      // Exit through the nearest face: side, top or bottom.
      const side = R - d, top = s.y1 + pad - pos.y, bot = pos.y - (s.y0 - pad);
      if (top < side && top < bot) { pos.y = s.y1 + pad; n.x = 0; n.y = 1; n.z = 0; }
      else if (bot < side) { pos.y = s.y0 - pad; n.x = 0; n.y = -1; n.z = 0; }
      else {
        const ux = d > 1e-3 ? dx / d : 1, uz = d > 1e-3 ? dz / d : 0;
        pos.x = s.x + ux * R; pos.z = s.z + uz * R;
        n.x = ux; n.y = 0; n.z = uz;
      }
      hit = n;
    } else {
      const dx = pos.x - s.x, dy = pos.y - s.y, dz = pos.z - s.z;
      const d = Math.hypot(dx, dy, dz);
      const R = s.r + pad;
      if (d >= R) continue;
      n.x = dx / d; n.y = dy / d; n.z = dz / d;
      pos.x = s.x + n.x * R; pos.y = s.y + n.y * R; pos.z = s.z + n.z * R;
      hit = n;
    }
  }
  return hit;
}
