import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

const $ = (id) => document.getElementById(id);

// Let the loading text paint before the (synchronous) world generation runs.
await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

const { buildWorld } = await import('./world.js');
const { buildFeatures } = await import('./features.js');
const { buildCave } = await import('./cave.js');
const { createExplosions } = await import('./explosions.js');
const { buildCourse } = await import('./course.js');
const { createPlayer } = await import('./player.js');
const { createEffects } = await import('./effects.js');
const { createAudio } = await import('./audio.js');
const { createMinimap } = await import('./minimap.js');

// ---------------------------------------------------------------------------
const canvas = $('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.5, 14000);

const world = buildWorld(scene);
const features = buildFeatures(scene);
buildCave(scene);
const explosions = createExplosions(scene);
const course = buildCourse(scene);
const player = createPlayer(scene, camera, renderer);
const effects = createEffects(scene);
const audio = createAudio();
const drawMinimap = createMinimap($('minimap'), course.rings, features.islands);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.7, 0.4, 0.8);
composer.addPass(bloom);
composer.addPass(new OutputPass());

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
});

// ---------------------------------------------------------------------------
// HUD helpers
const fmt = (t) => {
  if (t == null) return '–';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
};
let msgTimer = 0;
function message(html, secs = 2) {
  $('message').innerHTML = html;
  $('message').classList.add('show');
  msgTimer = secs;
}
let flash = 0;
let finale = 0;
function updateBest() {
  $('best').textContent = course.best != null ? `BEST ${fmt(course.best)}` : '';
}
updateBest();

course.onStart = (r) => { audio.chime(); audio.accent(); flash = 1; player.addCharge(1); message('GO!', 1.2); explosions.explode(r.pos, 1.2, 0.35); };
course.onPass = (r) => { audio.chime(); flash = 1; player.addCharge(1); explosions.explode(r.pos, 0.9, Math.random()); };
course.onFinish = (t, isBest, r) => {
  finale = 4.5;
  explosions.explode(r.pos, 3, 0.85);
  audio.chime(true);
  flash = 1;
  const prev = course.splits.length;
  message(`FINISH  ${fmt(t)}<small>${isBest ? 'NEW BEST!' : `Best ${fmt(course.best)}`} · ${prev} rings · R to race again</small>`, 6);
  updateBest();
};
player.onSurge = () => {
  audio.surge();
  effects.surgeBurst(player.state.pos, player.state.quat);
};
player.onImpact = (s) => audio.impact(s);
let wasSupersonic = false;
function checkSoundBarrier() {
  const supersonic = player.state.speed > 343;
  if (supersonic && !wasSupersonic && active) {
    effects.surgeBurst(player.state.pos, player.state.quat);
    audio.boom();
    if (msgTimer <= 0) message('SONIC BOOM', 0.9);
  }
  // Small hysteresis so hovering around Mach 1 doesn't spam booms.
  if (supersonic) wasSupersonic = true;
  else if (player.state.speed < 320) wasSupersonic = false;
}

function restart() {
  course.reset();
  player.place(course.startTransform());
  message('Fly through the START ring', 2.5);
}
player.place(course.startTransform());

// ---------------------------------------------------------------------------
// Start / pause
let active = false;
$('loading').classList.add('hidden');
$('play').classList.remove('hidden');

function startPlaying() {
  audio.init();
  $('overlay').classList.add('hidden');
  $('hud').classList.remove('hidden');
  active = true;
  const p = canvas.requestPointerLock?.();
  if (p && p.catch) p.catch(() => {});
}
$('play').addEventListener('click', startPlaying);
canvas.addEventListener('click', () => { if (active && !document.pointerLockElement) canvas.requestPointerLock?.()?.catch?.(() => {}); });
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && active) {
    active = false;
    $('play').textContent = 'Resume';
    $('overlay').classList.remove('hidden');
  }
});
addEventListener('keydown', (e) => {
  if (e.code === 'KeyR' && active) restart();
  if (e.code === 'KeyI') { player.state.invertY = !player.state.invertY; message(player.state.invertY ? 'Mouse Y inverted' : 'Mouse Y normal', 1.2); }
  if (e.code === 'KeyM') { const m = audio.toggleMute(); message(m ? 'Muted' : 'Sound on', 1); }
  if (e.code === 'KeyN') { const on = audio.toggleMusic(); message(on ? 'Music on' : 'Music off', 1); }
});

// ---------------------------------------------------------------------------
let last = performance.now();
let t = 0;
let firstFrame = true;
const pips = [...document.querySelectorAll('.pip i')];

function frame() {
  const now = performance.now();
  const dt = Math.min((now - last) / 1000, 1 / 20);
  last = now;
  t += dt;

  player.update(dt, active);
  if (window.__camOverride) window.__camOverride(camera, player); // debug / screenshot hook
  checkSoundBarrier();
  course.update(active ? dt : 0, t, player.state.pos, player.state.prevPos);
  effects.update(dt, camera, player);
  world.update(dt, t, camera);
  features.update(dt);
  explosions.update(dt, player.state.pos, player.state.fwd);
  if (finale > 0) {
    finale -= dt;
    if (Math.random() < dt * 8) {
      const p = player.state.pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 900, 150 + Math.random() * 500, (Math.random() - 0.5) * 900));
      explosions.explode(p, 2 + Math.random() * 2.5, Math.random());
    }
  }
  audio.setSpeed(active ? player.state.speed : 0, player.state.surgeKick);
  // Soundtrack builds with speed (and a bit more while racing).
  audio.setMusicState(
    Math.min(1, player.state.speed / 380 + (course.running ? 0.12 : 0) + player.state.surgeKick * 0.2),
    player.state.inCave,
  );

  // HUD
  const s = player.state;
  $('speed').textContent = Math.round(s.speed * 3.6).toLocaleString();
  const mach = s.speed / 343;
  $('mach').textContent = mach >= 0.8 ? `MACH ${mach.toFixed(2)}` : '';
  $('altVal').textContent = Math.round(s.altitude);
  const dist = course.distanceToNext(s.pos);
  $('distVal').textContent = course.finished ? '–' : dist > 1000 ? `${(dist / 1000).toFixed(1)} km` : `${Math.round(dist)} m`;
  $('timer').textContent = fmt(course.time);
  $('ringCount').textContent = course.finished ? 'COURSE COMPLETE'
    : course.next === 0 ? 'FLY TO START' : `RING ${course.next} / ${course.rings.length - 1}`;
  pips.forEach((p, i) => {
    const fill = i < s.charges ? 1 : i === Math.floor(s.charges) ? s.rechargeT / 5 : 0;
    p.style.width = `${fill * 100}%`;
  });
  $('vignette').style.opacity = Math.min(1, Math.max(0, (s.speed - 250) / 700) + s.surgeKick * 0.6).toFixed(3);
  flash = Math.max(0, flash - dt * 3);
  $('flash').style.opacity = flash.toFixed(3);
  if (msgTimer > 0) { msgTimer -= dt; if (msgTimer <= 0) $('message').classList.remove('show'); }
  drawMinimap(player, course);

  composer.render();
  if (firstFrame) { firstFrame = false; message('Fly through the START ring', 3); }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Handy for debugging from the console.
const worldMod = await import('./world.js');
const layoutMod = await import('./layout.js');
window.__game = { player, course, camera, scene, restart, renderer, worldMod, layoutMod, explosions };
