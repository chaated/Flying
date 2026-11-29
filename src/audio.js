// Procedural audio (no asset files): wind that roars with speed, surge whoosh,
// ring chimes tuned to the music, impact thud, and the generative soundtrack.
import { createMusic } from './music.js';

export function createAudio() {
  let ctx = null, master, windGain, windFilter, rumbleGain, noiseBuf, music = null;
  let muted = false;

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.7;
    master.connect(ctx.destination);

    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    const wind = ctx.createBufferSource();
    wind.buffer = noiseBuf; wind.loop = true;
    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass'; windFilter.Q.value = 0.7; windFilter.frequency.value = 400;
    windGain = ctx.createGain(); windGain.gain.value = 0;
    wind.connect(windFilter).connect(windGain).connect(master);
    wind.start();

    const rumble = ctx.createBufferSource();
    rumble.buffer = noiseBuf; rumble.loop = true; rumble.playbackRate.value = 0.5;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 120;
    rumbleGain = ctx.createGain(); rumbleGain.gain.value = 0;
    rumble.connect(lp).connect(rumbleGain).connect(master);
    rumble.start();

    music = createMusic(ctx, master, noiseBuf);
    music.start();
  }

  function setSpeed(speed, surgeKick) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const n = Math.min(1, speed / 900);
    windFilter.frequency.setTargetAtTime(250 + n * 2200 + surgeKick * 800, t, 0.1);
    windGain.gain.setTargetAtTime(0.02 + n * 0.2 + surgeKick * 0.12, t, 0.1);
    rumbleGain.gain.setTargetAtTime(Math.max(0, n - 0.2) * 0.9, t, 0.15);
  }

  function surge() {
    if (!ctx) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.2;
    f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(3500, t + 0.35);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.9, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    src.connect(f).connect(g).connect(master); src.start(t); src.stop(t + 1);
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(35, t + 0.5);
    const og = ctx.createGain(); og.gain.setValueAtTime(0.8, t); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    o.connect(og).connect(master); o.start(t); o.stop(t + 0.7);
  }

  function boom() {
    if (!ctx) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(900, t);
    f.frequency.exponentialRampToValueAtTime(80, t + 0.8);
    const g = ctx.createGain(); g.gain.setValueAtTime(1.0, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.0);
    src.connect(f).connect(g).connect(master); src.start(t); src.stop(t + 1.1);
  }

  function chime(final = false) {
    if (!ctx) return;
    const t = ctx.currentTime;
    // Notes come from the chord the soundtrack is playing right now.
    const chord = music ? music.chordFreqs(1) : [587, 880, 1175];
    const notes = final ? [...chord, chord[0] * 2] : [chord[2] ?? chord[0], chord[chord.length - 1]];
    notes.forEach((hz, i) => {
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = hz;
      const g = ctx.createGain();
      const s = t + i * (final ? 0.09 : 0.06);
      g.gain.setValueAtTime(0.0001, s); g.gain.exponentialRampToValueAtTime(0.3, s + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, s + 0.6);
      o.connect(g).connect(master); o.start(s); o.stop(s + 0.65);
    });
    if (final && music) music.finale();
  }

  let lastImpact = 0;
  function impact(strength) {
    if (!ctx || ctx.currentTime - lastImpact < 0.25) return;
    lastImpact = ctx.currentTime;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500;
    const g = ctx.createGain(); g.gain.setValueAtTime(Math.min(1, 0.3 + strength), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    src.connect(f).connect(g).connect(master); src.start(t); src.stop(t + 0.4);
  }

  function toggleMute() {
    muted = !muted;
    if (master) master.gain.value = muted ? 0 : 0.7;
    return muted;
  }

  function setMusicState(intensity, inCave) {
    if (!music) return;
    music.setIntensity(intensity);
    music.setCave(inCave);
  }
  function toggleMusic() { return music ? music.toggle() : false; }
  function accent() { if (music) music.accent(); }

  return { init, setSpeed, surge, boom, chime, impact, toggleMute, setMusicState, toggleMusic, accent };
}
