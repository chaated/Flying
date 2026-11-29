// Shared helpers for the dev tools: start a Vite server and a headless browser
// that can run WebGL without a GPU (SwiftShader).
import { build, preview, createServer } from 'vite';
import { chromium } from 'playwright';

export const ROOT = new URL('..', import.meta.url).pathname;

// mode 'preview' serves a fresh production build; 'dev' serves src/ directly
// (needed when a tool imports individual modules such as /src/music.js).
export async function startServer(mode = 'preview') {
  if (mode === 'dev') {
    const server = await createServer({ root: ROOT, logLevel: 'error', server: { port: 5199, strictPort: false } });
    await server.listen();
    return { url: server.resolvedUrls.local[0], close: () => server.close() };
  }
  await build({ root: ROOT, logLevel: 'error' });
  const server = await preview({ root: ROOT, logLevel: 'error', preview: { port: 4199, strictPort: false } });
  return { url: server.resolvedUrls.local[0], close: () => new Promise((r) => server.httpServer.close(r)) };
}

export async function launchBrowser() {
  return chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'],
  });
}

// Console noise that is expected in software rendering and not a bug.
export const IGNORED_CONSOLE = [/GPU stall due to ReadPixels/, /GL Driver Message/];

// Open the game, wait for world generation, optionally click Play.
export async function openGame(browser, url, { play = true, viewport = { width: 1280, height: 720 } } = {}) {
  const page = await browser.newPage({ viewport });
  const problems = [];
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if ((m.type() === 'error' || m.type() === 'warning') && !IGNORED_CONSOLE.some((r) => r.test(m.text()))) {
      problems.push(`console.${m.type()}: ${m.text().slice(0, 400)}`);
    }
  });
  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game, null, { timeout: 180000 });
  const loadMs = Date.now() - t0;
  if (play) await page.click('#play');
  return { page, problems, loadMs };
}
