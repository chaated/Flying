// `npm test`: build, load the game headless, check for console errors, then let
// an autopilot fly the whole course (including the cave) and require that it
// finishes without hitting anything.
import { startServer, launchBrowser, openGame } from './lib.mjs';

const server = await startServer('preview');
const browser = await launchBrowser();
let failed = false;
const fail = (msg) => { failed = true; console.log(`FAIL  ${msg}`); };
const pass = (msg) => console.log(`ok    ${msg}`);

try {
  const { page, problems, loadMs } = await openGame(browser, server.url);
  pass(`game loaded in ${(loadMs / 1000).toFixed(1)}s`);

  const res = await page.evaluate(() => {
    const g = window.__game; const pl = g.player, c = g.course, s = pl.state;
    const { CAVE } = g.layoutMod;
    g.restart();
    pl.keys.add('KeyW');
    let t = 0, impacts = 0;
    pl.onImpact = () => impacts++;
    const curves = [CAVE.curve1, CAVE.curve2];
    while (t < 300 && !c.finished) {
      const dt = 1 / 60;
      const r = c.rings[c.next];
      let target = r.pos;
      if (s.inCave) {
        // Follow the tunnel centre line rather than aiming straight at the ring.
        let best = null, bd = 1e9;
        for (const cv of curves) for (let k = 0; k <= 200; k++) {
          const q = cv.getPoint(k / 200); const d = q.distanceTo(s.pos);
          if (d < bd) { bd = d; best = [cv, k / 200]; }
        }
        if (bd < 80) {
          const ahead = best[0].getPoint(Math.min(1, best[1] + 0.07));
          if (ahead.distanceTo(r.pos) < s.pos.distanceTo(r.pos) || bd > 20) target = ahead;
        }
      }
      const d = target.clone().sub(s.pos); const dist = d.length(); d.normalize();
      s.yaw = Math.atan2(-d.x, -d.z); s.pitch = Math.asin(d.y);
      if ((dist < 250 && s.speed > 300) || (s.inCave && s.speed > 250)) pl.keys.add('KeyS'); else pl.keys.delete('KeyS');
      pl.update(dt, true);
      c.update(dt, t, s.pos, s.prevPos);
      t += dt;
    }
    pl.keys.clear();
    return { finished: c.finished, next: c.next, total: c.rings.length, time: c.time, impacts };
  });
  if (res.finished) pass(`autopilot finished all ${res.total} rings in ${res.time.toFixed(1)}s`);
  else fail(`autopilot stuck at ring ${res.next}/${res.total}`);
  if (res.impacts === 0) pass('no collisions on the racing line');
  else fail(`${res.impacts} collisions on the racing line (scenery may be blocking the course)`);

  await page.waitForTimeout(1500);
  if (problems.length) problems.forEach((p) => fail(p));
  else pass('no page errors or console warnings');
} catch (e) {
  fail(e.stack || String(e));
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
