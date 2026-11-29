// Small top-down map: pre-rendered terrain + live rings / player.
import { HALF, WORLD_SIZE, groundHeight, WATER_LEVEL, SPIRES } from './world.js';
import { PLANETS, CAVE } from './layout.js';

export function createMinimap(canvas, rings, islands = []) {
  const S = canvas.width;
  const base = document.createElement('canvas');
  base.width = base.height = S;
  const bctx = base.getContext('2d');
  const img = bctx.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const wx = -HALF + (x + 0.5) / S * WORLD_SIZE;
      const wz = -HALF + (y + 0.5) / S * WORLD_SIZE;
      const h = groundHeight(wx, wz);
      let r, g, b;
      if (h < WATER_LEVEL) { r = 255; g = 60; b = 200; }
      else if (Math.hypot(wx - SPIRES.x, wz - SPIRES.z) < SPIRES.r) { r = 70; g = 200; b = 230; }
      else {
        const t = Math.min(1, h / 900);
        r = 40 + t * 120; g = 20 + t * 40; b = 70 + t * 110;
        if (Math.abs((h / 26) % 1) < 0.12) { r += 40; g += 30; b += 60; }
      }
      const shade = 1;
      const o = (y * S + x) * 4;
      img.data[o] = r * shade; img.data[o + 1] = g * shade; img.data[o + 2] = b * shade; img.data[o + 3] = 255;
    }
  }
  bctx.putImageData(img, 0, 0);
  const toM = (v) => (v + HALF) / WORLD_SIZE * S;
  const circle = (x, z, rad, fill, stroke) => {
    bctx.beginPath(); bctx.arc(toM(x), toM(z), Math.max(1.5, rad / WORLD_SIZE * S), 0, Math.PI * 2);
    if (fill) { bctx.fillStyle = fill; bctx.fill(); }
    if (stroke) { bctx.strokeStyle = stroke; bctx.stroke(); }
  };
  for (const isl of islands) circle(isl.x, isl.z, isl.r, 'rgba(120,255,180,0.55)');
  for (const p of PLANETS) { circle(p.c.x, p.c.z, p.r, 'rgba(255,200,80,0.8)'); circle(p.c.x, p.c.z, p.ring[1], null, 'rgba(255,200,80,0.6)'); }
  bctx.strokeStyle = 'rgba(80,255,255,0.9)'; bctx.lineWidth = 3;
  for (const c of [CAVE.curve1, CAVE.curve2]) {
    bctx.beginPath();
    for (let t = 0; t <= 1; t += 0.05) { const p = c.getPoint(t); t ? bctx.lineTo(toM(p.x), toM(p.z)) : bctx.moveTo(toM(p.x), toM(p.z)); }
    bctx.stroke();
  }
  circle(CAVE.geode.c.x, CAVE.geode.c.z, CAVE.geode.r, 'rgba(80,255,255,0.7)');
  bctx.lineWidth = 1;
  const ctx = canvas.getContext('2d');
  const toMap = (v) => (v + HALF) / WORLD_SIZE * S;

  return function draw(player, course) {
    ctx.drawImage(base, 0, 0);
    // Course line.
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    rings.forEach((r, i) => {
      const x = toMap(r.pos.x), y = toMap(r.pos.z);
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    });
    ctx.stroke();
    rings.forEach((r, i) => {
      if (!course.finished && i < course.next) return;
      const isNext = i === course.next && !course.finished;
      ctx.fillStyle = isNext ? '#ffd23a' : 'rgba(140,200,255,0.8)';
      ctx.beginPath();
      ctx.arc(toMap(r.pos.x), toMap(r.pos.z), isNext ? 3.5 : 2, 0, Math.PI * 2);
      ctx.fill();
    });
    // Player arrow.
    const s = player.state;
    ctx.save();
    ctx.translate(toMap(s.pos.x), toMap(s.pos.z));
    ctx.rotate(-s.yaw);
    ctx.fillStyle = '#ff3b3b';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, -7); ctx.lineTo(5, 5); ctx.lineTo(0, 2.5); ctx.lineTo(-5, 5); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
  };
}
