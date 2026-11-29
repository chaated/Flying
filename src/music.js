// Procedural space-psych soundtrack. No samples: every sound is an oscillator
// or generated noise, the reverb impulse is synthesized, and the song is
// sequenced and partly composed on the fly. Layers build with `intensity`
// (driven by flight speed): ambient pads while hovering, full groove at speed.

const BPM = 116;
const STEP = 60 / BPM / 4;          // one 16th note
const LOOKAHEAD = 0.18;             // seconds scheduled ahead

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

// ---- Harmony (D minor, with a trippy borrowed-chord B section)
// Each chord: bass root + pad voicing (MIDI).
const PROG = {
  A: [
    { name: 'Dm9', root: 38, pad: [50, 53, 57, 60, 64] },
    { name: 'Bbmaj7', root: 34, pad: [46, 50, 53, 57, 62] },
    { name: 'Fmaj9', root: 41, pad: [48, 52, 53, 57, 67] },
    { name: 'Cadd9', root: 36, pad: [48, 55, 60, 62, 64] },
  ],
  B: [
    { name: 'Gm9', root: 43, pad: [55, 58, 62, 65, 69] },
    { name: 'Ebmaj7#11', root: 39, pad: [51, 55, 58, 62, 69] },
    { name: 'Bbmaj9', root: 34, pad: [50, 53, 57, 58, 60] },
    { name: 'A7sus4', root: 33, pad: [52, 55, 57, 62, 64] },
  ],
};
// 32-bar form, 2 bars per chord: A A B A
const FORM = ['A', 'A', 'B', 'A'];
const LEAD_SCALE = [62, 64, 65, 67, 69, 72, 74, 76, 77, 79, 81];

// Arp patterns: indices into the chord's (expanded) tone list, -1 = rest.
const ARPS = [
  [0, 2, 4, 2, 1, 3, 5, 3, 0, 2, 4, 6, 5, 3, 1, 3],
  [0, 4, 2, 6, 4, 8, 6, 4, 1, 5, 3, 7, 5, 9, 7, 5],
  [0, -1, 3, 5, 2, -1, 4, 6, 3, -1, 5, 7, 4, 2, 6, 1],
  [6, 4, 2, 0, 5, 3, 1, 3, 7, 5, 3, 1, 4, 2, 0, 2],
];
const BASS = [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 2, 0, 1];   // 1 = root, 2 = octave

export function createMusic(ctx, destination, noiseBuf) {
  // ---------------------------------------------------------------- busses
  const out = ctx.createGain();
  out.gain.value = 0;
  const caveFilter = ctx.createBiquadFilter();
  caveFilter.type = 'lowpass'; caveFilter.frequency.value = 20000; caveFilter.Q.value = 0.8;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -18; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.25;
  out.connect(caveFilter).connect(comp).connect(destination);

  // Reverb with a synthesized impulse (stereo decaying noise with a little shimmer).
  const reverb = ctx.createConvolver();
  {
    const len = Math.floor(ctx.sampleRate * 4.5);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 3.2) * (i < 200 ? i / 200 : 1);
      }
    }
    reverb.buffer = ir;
  }
  const reverbIn = ctx.createGain();
  const reverbOut = ctx.createGain(); reverbOut.gain.value = 0.55;
  reverbIn.connect(reverb).connect(reverbOut).connect(out);

  // Stereo ping-pong delay, dotted-8th, darkening each repeat.
  const delayIn = ctx.createGain();
  const dL = ctx.createDelay(2), dR = ctx.createDelay(2);
  dL.delayTime.value = STEP * 3; dR.delayTime.value = STEP * 3;
  // Cross-feedback: L feeds R, R feeds L, each pass a little darker.
  const fbLR = ctx.createGain(); fbLR.gain.value = 0.46;
  const fbRL = ctx.createGain(); fbRL.gain.value = 0.46;
  const toneL = ctx.createBiquadFilter(); toneL.type = 'lowpass'; toneL.frequency.value = 3200;
  const toneR = ctx.createBiquadFilter(); toneR.type = 'lowpass'; toneR.frequency.value = 3200;
  const pL = ctx.createStereoPanner(); pL.pan.value = -0.85;
  const pR = ctx.createStereoPanner(); pR.pan.value = 0.85;
  const delayOut = ctx.createGain(); delayOut.gain.value = 0.6;
  delayIn.connect(dL);
  dL.connect(pL).connect(delayOut);
  dR.connect(pR).connect(delayOut);
  dL.connect(toneL).connect(fbLR).connect(dR);
  dR.connect(toneR).connect(fbRL).connect(dL);
  delayOut.connect(out);
  delayOut.connect(reverbIn);

  // Synth bus with a 4-stage sweeping phaser (the psychedelic swirl).
  const synthBus = ctx.createGain();
  const phaserLFO = ctx.createOscillator(); phaserLFO.frequency.value = 0.11;
  const phaserDepth = ctx.createGain(); phaserDepth.gain.value = 700;
  phaserLFO.connect(phaserDepth);
  let node = synthBus;
  for (let i = 0; i < 4; i++) {
    const ap = ctx.createBiquadFilter();
    ap.type = 'allpass'; ap.frequency.value = 900 + i * 350; ap.Q.value = 0.7;
    phaserDepth.connect(ap.frequency);
    node.connect(ap);
    node = ap;
  }
  const phaserWet = ctx.createGain(); phaserWet.gain.value = 0.6;
  node.connect(phaserWet).connect(out);
  synthBus.connect(out);
  phaserLFO.start();

  // Pads duck slightly under the kick for a pumping feel.
  const padBus = ctx.createGain(); padBus.connect(synthBus); padBus.connect(reverbIn);
  const arpBus = ctx.createGain(); arpBus.gain.value = 0.9; arpBus.connect(synthBus); arpBus.connect(delayIn);
  const bassBus = ctx.createGain(); bassBus.connect(out);
  const drumBus = ctx.createGain(); drumBus.gain.value = 0.9; drumBus.connect(out);
  const drumVerb = ctx.createGain(); drumVerb.gain.value = 0.25; drumBus.connect(drumVerb).connect(reverbIn);
  const leadBus = ctx.createGain(); leadBus.gain.value = 0.8; leadBus.connect(out); leadBus.connect(delayIn); leadBus.connect(reverbIn);
  const sparkleBus = ctx.createGain(); sparkleBus.connect(reverbIn); sparkleBus.connect(delayIn);

  // ---------------------------------------------------------------- voices
  function noise(t, dur) {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    s.start(t, Math.random() * 1.5);
    s.stop(t + dur);
    return s;
  }

  function pad(chord, t, dur, bright) {
    const g = ctx.createGain();
    const peak = 0.045;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + 1.4);
    g.gain.setValueAtTime(peak, t + dur - 0.3);
    g.gain.linearRampToValueAtTime(0, t + dur + 2.2);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass'; f.Q.value = 3;
    const lo = 350 + bright * 500, hi = 900 + bright * 2600;
    f.frequency.setValueAtTime(lo, t);
    f.frequency.linearRampToValueAtTime(hi, t + dur * 0.55);
    f.frequency.linearRampToValueAtTime(lo, t + dur + 2);
    f.connect(g).connect(padBus);
    chord.pad.forEach((m, i) => {
      const pan = ctx.createStereoPanner();
      pan.pan.value = (i / (chord.pad.length - 1)) * 1.4 - 0.7;
      pan.connect(f);
      for (const det of [-11, 0, 11]) {
        const o = ctx.createOscillator();
        o.type = det === 0 ? 'triangle' : 'sawtooth';
        o.frequency.value = mtof(m);
        o.detune.value = det + (Math.random() - 0.5) * 4;
        o.connect(pan);
        o.start(t); o.stop(t + dur + 2.4);
      }
    });
  }

  function pluck(m, t, vel, bright, pan) {
    const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = mtof(m);
    const o2 = ctx.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = mtof(m + 12); o2.detune.value = 6;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 7;
    const top = 600 + bright * 4200;
    f.frequency.setValueAtTime(top, t);
    f.frequency.exponentialRampToValueAtTime(260, t + 0.22);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vel, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
    const p = ctx.createStereoPanner(); p.pan.value = pan;
    const g2 = ctx.createGain(); g2.gain.value = 0.35;
    o.connect(f); o2.connect(g2).connect(f);
    f.connect(g).connect(p).connect(arpBus);
    o.start(t); o2.start(t); o.stop(t + 0.42); o2.stop(t + 0.42);
  }

  function bass(m, t, dur, bright) {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m);
    const sub = ctx.createOscillator(); sub.type = 'sine'; sub.frequency.value = mtof(m);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 9;
    f.frequency.setValueAtTime(180 + bright * 900, t);
    f.frequency.exponentialRampToValueAtTime(120 + bright * 200, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.09, t + dur * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.05);
    const sg = ctx.createGain(); sg.gain.value = 1.4;
    o.connect(f).connect(g).connect(bassBus);
    sub.connect(sg).connect(g);
    o.start(t); sub.start(t); o.stop(t + dur + 0.1); sub.stop(t + dur + 0.1);
  }

  function kick(t, vel = 1) {
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(160, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.13);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.55 * vel, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    o.connect(g).connect(drumBus);
    o.start(t); o.stop(t + 0.5);
    // Click
    const n = noise(t, 0.02);
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 3000;
    const ng = ctx.createGain(); ng.gain.setValueAtTime(0.08 * vel, t); ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.02);
    n.connect(hp).connect(ng).connect(drumBus);
    // Pump the pads.
    padBus.gain.cancelScheduledValues(t);
    padBus.gain.setValueAtTime(0.55, t);
    padBus.gain.linearRampToValueAtTime(1, t + 0.28);
  }

  function snare(t, vel = 1) {
    const n = noise(t, 0.35);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.32 * vel, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
    n.connect(bp).connect(g).connect(drumBus);
    const o = ctx.createOscillator(); o.type = 'triangle';
    o.frequency.setValueAtTime(240, t); o.frequency.exponentialRampToValueAtTime(160, t + 0.08);
    const og = ctx.createGain(); og.gain.setValueAtTime(0.18 * vel, t); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    o.connect(og).connect(drumBus);
    o.start(t); o.stop(t + 0.15);
  }

  function hat(t, vel, open, pan) {
    const dur = open ? 0.28 : 0.05;
    const n = noise(t, dur + 0.02);
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 7500;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.09 * vel, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const p = ctx.createStereoPanner(); p.pan.value = pan;
    n.connect(hp).connect(g).connect(p).connect(drumBus);
  }

  function crash(t, vel = 1) {
    const n = noise(t, 2.6);
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 4000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16 * vel, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.5);
    n.connect(hp).connect(g).connect(drumBus);
  }

  // FM bell "star twinkle".
  function sparkle(m, t, vel, pan) {
    const car = ctx.createOscillator(); car.type = 'sine'; car.frequency.value = mtof(m);
    const mod = ctx.createOscillator(); mod.type = 'sine'; mod.frequency.value = mtof(m) * 3.51;
    const idx = ctx.createGain();
    idx.gain.setValueAtTime(mtof(m) * 2.5, t);
    idx.gain.exponentialRampToValueAtTime(1, t + 1.2);
    mod.connect(idx).connect(car.frequency);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.06 * vel, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
    const p = ctx.createStereoPanner(); p.pan.value = pan;
    car.connect(g).connect(p).connect(sparkleBus);
    car.start(t); mod.start(t); car.stop(t + 1.7); mod.stop(t + 1.7);
  }

  // Gliding "space whale" lead with delayed vibrato.
  let lastLead = 69;
  function lead(m, t, dur) {
    const f0 = mtof(lastLead), f1 = mtof(m);
    lastLead = m;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.07, t + 0.06);
    g.gain.setValueAtTime(0.07, t + dur * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.4);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2400; f.Q.value = 2;
    const vib = ctx.createOscillator(); vib.frequency.value = 5.2;
    const vibAmt = ctx.createGain();
    vibAmt.gain.setValueAtTime(0, t);
    vibAmt.gain.linearRampToValueAtTime(f1 * 0.012, t + Math.min(0.6, dur));
    vib.connect(vibAmt);
    for (const [type, mult, lvl] of [['sine', 1, 1], ['triangle', 2, 0.25], ['sawtooth', 1, 0.08]]) {
      const o = ctx.createOscillator(); o.type = type;
      o.frequency.setValueAtTime(f0 * mult, t);
      o.frequency.exponentialRampToValueAtTime(f1 * mult, t + 0.09);
      vibAmt.connect(o.frequency);
      const og = ctx.createGain(); og.gain.value = lvl;
      o.connect(og).connect(f);
      o.start(t); o.stop(t + dur + 0.5);
    }
    f.connect(g).connect(leadBus);
    vib.start(t); vib.stop(t + dur + 0.5);
  }

  // ---------------------------------------------------------------- sequencer
  let running = false;
  let enabled = true;
  let step = 0;
  let nextTime = 0;
  let timer = null;
  let target = 0.2, I = 0.2;     // intensity target / smoothed
  let inCave = false;
  let leadPhrase = [];
  let arpIdx = 0;

  function chordAt(bar) {
    const formBar = bar % 32;
    const section = FORM[Math.floor(formBar / 8)];
    return PROG[section][Math.floor((formBar % 8) / 2)];
  }

  function arpTones(chord) {
    const pcs = chord.pad.map((m) => m % 12);
    const tones = [];
    for (let m = 62; m <= 90; m++) if (pcs.includes(m % 12)) tones.push(m);
    return tones;
  }

  function composeLead(bar) {
    // An 8-bar phrase of long, gliding notes, leaning on chord tones.
    const phrase = [];
    let s = Math.floor(Math.random() * 4) * 2;
    let li = 4 + Math.floor(Math.random() * 3);
    while (s < 8 * 16 - 4) {
      const chord = chordAt(bar + Math.floor(s / 16));
      const pcs = chord.pad.map((m) => m % 12);
      li = Math.max(0, Math.min(LEAD_SCALE.length - 1, li + Math.round((Math.random() - 0.5) * 4)));
      let m = LEAD_SCALE[li];
      // Never sit a half step above a chord tone (minor-9th clash); otherwise
      // usually snap to a nearby chord tone.
      const clashes = (x) => pcs.some((pc) => (((x - pc) % 12) + 12) % 12 === 1);
      if (clashes(m) || (!pcs.includes(m % 12) && Math.random() < 0.6)) {
        const alt = LEAD_SCALE.filter((x) => pcs.includes(x % 12))
          .sort((a, b) => Math.abs(a - m) - Math.abs(b - m))[0];
        if (alt) m = alt;
      }
      const len = [4, 6, 8, 8, 12, 16][Math.floor(Math.random() * 6)];
      phrase.push({ s, m, len });
      s += len + (Math.random() < 0.4 ? 4 : 0);
    }
    return phrase;
  }

  function playStep(st, t) {
    I += (target - I) * 0.04;
    const s16 = st % 16;
    const bar = Math.floor(st / 16);
    const formBar = bar % 32;
    const chord = chordAt(bar);

    // Pads: every chord change.
    if (s16 === 0 && formBar % 2 === 0) pad(chord, t, STEP * 32, I);
    if (s16 === 0 && formBar === 0 && bar > 0 && I > 0.5) crash(t, 0.8);

    // Arpeggio.
    if (s16 === 0 && bar % 8 === 0) arpIdx = (Math.floor(bar / 8) + (Math.random() < 0.3 ? 1 : 0)) % ARPS.length;
    const ai = ARPS[arpIdx][s16];
    const sparse = I < 0.15 && s16 % 2 === 1;
    if (ai >= 0 && !sparse) {
      const tones = arpTones(chord);
      const m = tones[ai % tones.length];
      const accent = s16 % 4 === 0 ? 1 : 0.7;
      pluck(m, t, (0.05 + I * 0.07) * accent, 0.25 + I * 0.75 + Math.sin(st * 0.02) * 0.15, s16 % 2 ? 0.35 : -0.35);
    }

    // Bass.
    if (I > 0.3 && BASS[s16]) {
      bass(chord.root + (BASS[s16] === 2 ? 12 : 0), t, STEP * (BASS[s16 + 1] === 0 ? 1.8 : 0.9), I);
    }

    // Drums.
    if (I > 0.45 ? s16 % 4 === 0 : I > 0.3 && s16 === 0) kick(t, s16 === 0 ? 1 : 0.9);
    if (I > 0.62 && (s16 === 4 || s16 === 12)) snare(t);
    // Fill into each 8-bar phrase.
    if (I > 0.62 && formBar % 8 === 7 && s16 >= 12) snare(t, 0.4 + (s16 - 12) * 0.15);
    if (I > 0.25) {
      if (s16 % 2 === 0) hat(t, s16 % 4 === 2 ? 1 : 0.5, I > 0.7 && s16 % 8 === 6, 0.3);
      else if (I > 0.55) hat(t, 0.35, false, -0.3);
    }

    // Lead: phrases in the 2nd and 4th 8-bar blocks.
    if (s16 === 0 && formBar % 8 === 0) leadPhrase = (formBar === 8 || formBar === 24) ? composeLead(bar) : [];
    const local = (formBar % 8) * 16 + s16;
    for (const n of leadPhrase) if (n.s === local) lead(n.m, t, n.len * STEP);

    // Star twinkles (more of them in the cave).
    if (Math.random() < (inCave ? 0.16 : 0.035)) {
      const tones = arpTones(chord);
      sparkle(tones[Math.floor(Math.random() * tones.length)] + 12, t, 0.6 + Math.random() * 0.4, Math.random() * 2 - 1);
    }
  }

  function scheduleUntil(until) {
    while (nextTime < until) {
      playStep(step, nextTime);
      nextTime += STEP;
      step++;
    }
  }

  function tick() {
    const now = ctx.currentTime;
    if (nextTime < now - 0.25) nextTime = now + 0.05;   // tab was asleep: resync, don't burst
    scheduleUntil(now + LOOKAHEAD);
  }

  function start() {
    if (running) return;
    running = true;
    nextTime = ctx.currentTime + 0.1;
    timer = setInterval(tick, 25);
    out.gain.setTargetAtTime(enabled ? 0.8 : 0, ctx.currentTime, 1.5);
  }

  return {
    start,
    setIntensity(v) { target = Math.max(0, Math.min(1, v)); },
    setCave(on, t = ctx.currentTime) {
      if (on === inCave) return;
      inCave = on;
      caveFilter.frequency.setTargetAtTime(on ? 900 : 20000, t, on ? 0.15 : 0.6);
      reverbOut.gain.setTargetAtTime(on ? 1.1 : 0.55, t, 0.3);
    },
    toggle() {
      enabled = !enabled;
      out.gain.setTargetAtTime(enabled ? 0.8 : 0, ctx.currentTime, 0.3);
      return enabled;
    },
    // Current chord tones (Hz), for tuning sound effects to the music.
    chordFreqs(octaveUp = 2) {
      const chord = chordAt(Math.floor(step / 16));
      return chord.pad.map((m) => mtof(m + 12 * octaveUp));
    },
    finale() {
      const t = ctx.currentTime + 0.02;
      crash(t, 1.2);
      const tones = arpTones(chordAt(Math.floor(step / 16)));
      tones.slice(0, 10).forEach((m, i) => sparkle(m + 12, t + i * STEP * 0.75, 1, (i % 2 ? 0.6 : -0.6)));
    },
    accent() { crash(ctx.currentTime + 0.01, 0.6); },
    // For rendering with an OfflineAudioContext (tests / exporting a clip).
    offline: {
      begin() { running = true; nextTime = 0.05; out.gain.value = 0.8; },
      scheduleUntil,
      setStep(n) { step = n; },
    },
  };
}
