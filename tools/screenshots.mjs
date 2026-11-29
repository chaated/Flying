// `npm run screenshots`: fly to each course set piece and capture it, plus
// close-ups of the hero, into ./artifacts/screenshots/. Rendering is software (no GPU),
// so judge composition and colour balance, not performance.
import { mkdirSync } from 'node:fs';
import { startServer, launchBrowser, openGame, ROOT } from './lib.mjs';

const OUT = `${ROOT}artifacts/screenshots`;
mkdirSync(OUT, { recursive: true });
const server = await startServer('preview');
const browser = await launchBrowser();
try {
  const { page, problems } = await openGame(browser, server.url);
  await page.addStyleTag({ content: '#message{display:none!important}' });
  // Ring index -> name. Inside-cave rings get the camera pulled in close.
  const rings = { 1: 'planet-gap', 3: 'plasma-lake', 5: 'under-island', 6: 'lightfall', 8: 'cave-tunnel',
    9: 'geode', 15: 'planet-ring', 18: 'crystal-spires', 24: 'mushrooms', 26: 'finish' };
  for (const [i, name] of Object.entries(rings)) {
    await page.evaluate((i) => {
      const g = window.__game; const r = g.course.rings[i]; const prev = g.course.rings[i - 1];
      const d = r.pos.clone().sub(prev.pos).normalize();
      const back = i === 8 || i === 10 ? 90 : Math.min(320, r.pos.distanceTo(prev.pos) * 0.5);
      g.player.place({ pos: r.pos.clone().addScaledVector(d, -back), yaw: Math.atan2(-d.x, -d.z), pitch: Math.asin(d.y) });
      g.player.state.inCave = i >= 8 && i <= 10;
      g.course.reset(); g.course.next = i; g.player.state.speed = 280;
      window.__camOverride = null;
    }, +i);
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${OUT}/course-${String(i).padStart(2, '0')}-${name}.png` });
  }
  // Hero close-ups from a side camera.
  for (const [name, speed, keys] of [['hero-hover', 0, []], ['hero-flying', 300, ['KeyW']], ['hero-braking', 200, ['KeyS']]]) {
    await page.evaluate(([speed, keys]) => {
      const g = window.__game; const pl = g.player;
      pl.place({ pos: g.camera.position.clone().set(1500, 420, 3200), yaw: 0.6, pitch: 0 });
      pl.keys.clear(); keys.forEach((k) => pl.keys.add(k));
      for (let f = 0; f < 60; f++) { pl.state.speed = speed; pl.update(1 / 60, true); }
      window.__camOverride = (cam, player) => {
        const s = player.state;
        const side = s.pos.clone().set(1, 0, 0).applyQuaternion(s.quat);
        cam.position.copy(s.pos).addScaledVector(side, -5.5).add({ x: 0, y: 1.2, z: 0 });
        cam.fov = 50; cam.updateProjectionMatrix(); cam.lookAt(s.pos);
      };
    }, [speed, keys]);
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${OUT}/${name}.png` });
  }
  console.log(`saved screenshots to ${OUT}`);
  if (problems.length) console.log(problems.join('\n'));
} finally {
  await browser.close();
  await server.close();
}
