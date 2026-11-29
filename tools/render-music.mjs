// `npm run music`: render the generative soundtrack offline (no speakers
// needed), print loudness per 2 s window, verify there are no NaNs/clipping and
// that the loudest pitch classes match the intended chords, and save a WAV to
// ./artifacts/soundtrack.wav so you can listen without launching the game.
//   node tools/render-music.mjs [seconds=80]
import { mkdirSync, writeFileSync } from 'node:fs';
import { startServer, launchBrowser, ROOT } from './lib.mjs';

const SECS = +(process.argv[2] || 80);
mkdirSync(`${ROOT}artifacts`, { recursive: true });
const server = await startServer('dev');
const browser = await launchBrowser();
let failed = false;
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => { failed = true; console.log('pageerror:', e.message); });
  await page.goto(`${server.url}README.md`);
  const res = await page.evaluate(async (SECS) => {
    const { createMusic } = await import('/src/music.js');
    const sr = 44100;
    const ctx = new OfflineAudioContext(2, sr * SECS, sr);
    const noise = ctx.createBuffer(1, sr * 2, sr);
    const nd = noise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    const master = ctx.createGain(); master.gain.value = 0.7; master.connect(ctx.destination);
    const m = createMusic(ctx, master, noise);
    m.offline.begin();
    // A typical flight: hover, cruise, flat out, the cave, back out.
    const plan = (t) => (t < 14 ? 0.1 : t < 28 ? 0.5 : 1.0);
    for (let t = 0; t < SECS; t += 0.5) {
      m.setIntensity(plan(t));
      if (t === 52) m.setCave(true, t);
      if (t === 66) m.setCave(false, t);
      m.offline.scheduleUntil(t + 0.5);
    }
    const buf = await ctx.startRendering();
    const L = buf.getChannelData(0), R = buf.getChannelData(1);

    const windows = []; let peak = 0, bad = 0;
    for (let w = 0; w < L.length; w += sr * 2) {
      let sum = 0, pk = 0; const end = Math.min(L.length, w + sr * 2);
      for (let i = w; i < end; i++) {
        if (!Number.isFinite(L[i]) || !Number.isFinite(R[i])) bad++;
        sum += L[i] * L[i] + R[i] * R[i]; pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i]));
      }
      windows.push({ t: w / sr, rms: 20 * Math.log10(Math.sqrt(sum / (2 * (end - w))) + 1e-9), peak: pk });
      peak = Math.max(peak, pk);
    }

    // Pitch-class energy of a window (radix-2 FFT), to check the harmony.
    function chroma(t0) {
      const N = 1 << 17, re = new Float64Array(N), im = new Float64Array(N);
      const s0 = Math.floor(t0 * sr);
      for (let i = 0; i < N; i++) re[i] = (L[s0 + i] + R[s0 + i]) * 0.5 * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));
      for (let i = 1, j = 0; i < N; i++) {
        let bit = N >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit;
        if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
      }
      for (let len = 2; len <= N; len <<= 1) {
        const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
        for (let i = 0; i < N; i += len) {
          let cr = 1, ci = 0;
          for (let k = 0; k < len / 2; k++) {
            const a = i + k, b = a + len / 2;
            const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
            re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
            const ncr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = ncr;
          }
        }
      }
      const c = new Array(12).fill(0);
      for (let k = 1; k < N / 2; k++) {
        const f = (k * sr) / N;
        if (f < 60 || f > 2000) continue;
        c[((Math.round(12 * Math.log2(f / 440) + 69) % 12) + 12) % 12] += re[k] * re[k] + im[k] * im[k];
      }
      const tot = c.reduce((a, b) => a + b, 0);
      return c.map((v) => v / tot);
    }
    const BAR = (60 / 116) * 4;
    const chords = [
      { name: 'Dm9', bar: 0, pcs: [2, 5, 9, 0, 4] },
      { name: 'Fmaj9', bar: 4, pcs: [5, 9, 0, 4, 7] },
      { name: 'Gm9', bar: 16, pcs: [7, 10, 2, 5, 9] },
      { name: 'Ebmaj7#11', bar: 18, pcs: [3, 7, 10, 2, 9] },
    ].filter((c) => (c.bar + 2) * BAR < SECS).map((c) => {
      const ch = chroma(c.bar * BAR + 0.3);
      const inChord = c.pcs.reduce((a, pc) => a + ch[pc], 0);
      return { name: c.name, inChord };
    });

    // 16-bit stereo WAV -> base64
    const n = L.length, bytes = 44 + n * 4, ab = new ArrayBuffer(bytes), v = new DataView(ab);
    const ws = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    ws(0, 'RIFF'); v.setUint32(4, bytes - 8, true); ws(8, 'WAVE'); ws(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, sr, true);
    v.setUint32(28, sr * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); ws(36, 'data'); v.setUint32(40, n * 4, true);
    for (let i = 0, o = 44; i < n; i++, o += 4) {
      v.setInt16(o, Math.max(-1, Math.min(1, L[i])) * 32767, true);
      v.setInt16(o + 2, Math.max(-1, Math.min(1, R[i])) * 32767, true);
    }
    let bin = ''; const u8 = new Uint8Array(ab);
    for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return { windows, peak, bad, chords, wav: btoa(bin) };
  }, SECS);

  for (const w of res.windows) console.log(`${String(w.t).padStart(3)}s  rms ${w.rms.toFixed(1)} dB  peak ${w.peak.toFixed(2)}`);
  const check = (ok, msg) => { if (!ok) failed = true; console.log(`${ok ? 'ok  ' : 'FAIL'}  ${msg}`); };
  check(res.bad === 0, `no NaN/Infinity samples (${res.bad})`);
  check(res.peak < 0.95, `no clipping (peak ${res.peak.toFixed(2)})`);
  for (const c of res.chords) check(c.inChord > 0.6, `${c.name}: ${(c.inChord * 100).toFixed(0)}% of pitch energy on chord tones`);
  writeFileSync(`${ROOT}artifacts/soundtrack.wav`, Buffer.from(res.wav, 'base64'));
  console.log(`saved ${ROOT}artifacts/soundtrack.wav`);
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
