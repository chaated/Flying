// Small top-down map: pre-rendered terrain + live rings / player.
import { HALF, WORLD_SIZE, groundHeight, cityMask, forestDensity, WATER_LEVEL } from './world.js';

export function createMinimap(canvas, rings) {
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
      if (h < WATER_LEVEL) { r = 40; g = 100; b = 150; }
      else if (cityMask(wx, wz) > 0.6) { r = 120; g = 120; b = 125; }
      else if (h > 850) { r = 230; g = 235; b = 240; }
      else if (h > 450) { r = 120; g = 112; b = 100; }
      else {
        const f = forestDensity(wx, wz);
        r = 100 - f * 55; g = 145 - f * 50; b = 70 - f * 30;
      }
      const shade = 0.85 + Math.min(0.25, h / 2000);
      const o = (y * S + x) * 4;
      img.data[o] = r * shade; img.data[o + 1] = g * shade; img.data[o + 2] = b * shade; img.data[o + 3] = 255;
    }
  }
  bctx.putImageData(img, 0, 0);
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
