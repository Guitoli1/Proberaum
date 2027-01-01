// Schlagzeugspur abhören: wann Bassdrum, Snare, Toms, Hi-Hat und Becken spielen. Läuft im Hintergrund.
// Netz: ADTOF Frame-RNN (Zehren, Alunno, Bientinesi), CC BY-NC-SA 4.0, umgebaut mit docs/trommeln/netz.py
const TR = { SR: 44100, N: 2048, HOP: 441, FPS: 100, KL: ['k', 's', 't', 'h', 'b'], SCHWELLE: [.2, .24, .42, .25, .38], LEISE: [.1, .12, .25, .12, .2] };
function umrechnen(x, sr, ziel) {
  if (sr === ziel) return x; const q = sr / ziel, g = Math.min(1, 1 / q) * .97, R = Math.ceil(16 / g), n = Math.floor(x.length / q), o = new Float32Array(n), F = 441, B = 2 * R + 1, tab = new Float32Array(B * (F + 1));
  for (let p = 0; p <= F; p++) for (let k = -R; k <= R; k++) { const t = k - p / F, u = Math.PI * t * g, w = Math.abs(t) < R ? .5 + .5 * Math.cos(Math.PI * t / R) : 0; tab[p * B + k + R] = (Math.abs(u) < 1e-9 ? 1 : Math.sin(u) / u) * g * w; }
  for (let i = 0; i < n; i++) { const t = i * q, a = Math.floor(t), p = Math.round((t - a) * F) * B; let s = 0; for (let k = Math.max(-R, -a), e = Math.min(R, x.length - 1 - a); k <= e; k++) s += x[a + k] * tab[p + k + R]; o[i] = s; } return o;
}
// Klangbild: 84 Bänder im Abstand von Halbtönen, alle 10 ms
const trommelBank = (() => { let B; return () => { if (B) return B; const ff = k => k * TR.SR / TR.N, b = []; for (let f = 20, l = -1; f <= 20000.00001; f *= 2 ** (1 / 12)) { const i = Math.min(1023, Math.round(f / ff(1))); if (i > l) { b.push(i); l = i; } } B = []; for (let i = 0; i + 2 < b.length; i++) { const [a, c, r] = b.slice(i, i + 3), g = []; if (r - a < 2) g.push([a, 1]); else { for (let k = a + 1; k < r; k++) g.push([k, k <= c ? (k - a) / (c - a) : (r - k) / (r - c)]); } const s = g.reduce((q, x) => q + x[1], 0); B.push({ g: g.map(([k, v]) => [k, v / s]), f: g.reduce((q, [k, v]) => q + ff(k) * v / s, 0) }); } return B; }; })();
function trommelBild(x) {
  const B = trommelBank(), N = TR.N, T = Math.floor(x.length / TR.HOP) + 1, o = new Float32Array(T * B.length), re = new Float64Array(N), im = new Float64Array(N), w = Float64Array.from({ length: N }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / (N - 1))), m = new Float64Array(N / 2), n = new Float64Array(N / 2);
  for (let t = 0; t < T; t += 2) { // zwei Bilder in einem Durchgang
    const a = t * TR.HOP - N / 2, b = a + TR.HOP; for (let i = 0; i < N; i++) { re[i] = (x[a + i] || 0) * w[i]; im[i] = (x[b + i] || 0) * w[i]; } akFft(re, im);
    for (let k = 0; k < N / 2; k++) { const q = (N - k) % N, ar = (re[k] + re[q]) / 2, ai = (im[k] - im[q]) / 2, br = (im[k] + im[q]) / 2, bi = (re[q] - re[k]) / 2; m[k] = Math.hypot(ar, ai); n[k] = Math.hypot(br, bi); }
    for (let j = 0; j < B.length; j++) { let s = 0, u = 0; for (const [k, v] of B[j].g) { s += m[k] * v; u += n[k] * v; } o[t * B.length + j] = Math.log10(1 + s); if (t + 1 < T) o[(t + 1) * B.length + j] = Math.log10(1 + u); }
  } return { o, T, F: B.length };
}
// Spitzen in der Kurve eines Instruments (wie im Original: Abstand zum gleitenden Mittel)
function spitzen(a, grenze) {
  const n = a.length, p = new Float32Array(n), at = i => a[Math.max(0, Math.min(n - 1, i))]; for (let i = 0; i < n; i++) { let s = 0; for (let k = -10; k <= 1; k++) s += at(i + k); p[i] = Math.max(0, a[i] - s / 12); } const o = []; let g = [];
  const zu = () => { if (g.length) { const b = g.reduce((x, y) => p[y] > p[x] ? y : x); o.push([b, p[b]]); } g = []; }; for (let i = 0; i < n; i++) { if (p[i] < grenze || p[i] < Math.max(p[Math.max(0, i - 1)], p[Math.max(0, i - 2)], p[Math.min(n - 1, i + 1)])) continue; if (g.length && i - g.at(-1) > 2) zu(); g.push(i); } zu(); return o;
}
// Ergebnis: [{t, k, a}] mit k: k Bassdrum, s Snare, g leise Snare, h Hi-Hat, o offene Hi-Hat, r Ride, c Crash, 1 hohe Tom, 2 mittlere Tom, 3 Stand-Tom. a = Sicherheit, 1 heißt an der Schwelle
function schlaegeAus(akt, bild) {
  const { o, T, F } = bild, B = trommelBank(), band = (von, bis) => { const j = B.map((b, i) => b.f > von && b.f < bis ? i : -1).filter(i => i >= 0), e = new Float32Array(T); for (let t = 0; t < T; t++) { let s = 0; for (const q of j) s += 10 ** o[t * F + q] - 1; e[t] = s / j.length; } return e; }, hoch = band(6500, 99999), rausch = band(2000, 7000), fell = band(150, 420);
  const max = (e, i, n = 4) => { let m = 0; for (let k = i; k < Math.min(T, i + n); k++) m = Math.max(m, e[k]); return m; }, mittel = (e, a, z) => { let s = 0, n = 0; for (let k = Math.max(0, a); k < Math.min(T, z); k++) { s += e[k]; n++; } return n ? s / n : 0; }, rang = (v, q) => v.length ? [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(v.length * q))] : 0;
  const P = TR.KL.map((_, j) => { const a = new Float32Array(T); for (let t = 0; t < T; t++) a[t] = akt[t * 5 + j]; return spitzen(a, TR.LEISE[j]).map(([i, v]) => ({ i, a: v / TR.SCHWELLE[j] })); }), laut = P.map(l => l.filter(x => x.a >= 1)), out = [], rein = (x, k, mehr) => out.push({ t: x.i / TR.FPS + .01, k, a: Math.round(x.a * 100) / 100, ...mehr });
  for (const x of P[0]) rein(x, 'k'); const sf = rang(laut[1].map(x => max(fell, x.i)), .7) || 1e-6, sr = rang(laut[1].map(x => max(rausch, x.i)), .7) || 1e-6; for (const x of P[1]) { const l = Math.max(max(fell, x.i) / sf, max(rausch, x.i) / sr); rein(x, l < .45 ? 'g' : 's'); }
  const blech = [...laut[3], ...laut[4]].map(x => x.i).sort((a, b) => a - b), hh = laut[3].length >= 8 ? rang(laut[3].map(x => max(hoch, x.i)), .5) : rang(blech.map(i => max(hoch, i)), .6) || 1e-6;
  for (const x of P[3]) { const naechster = blech.find(i => i > x.i + 3) ?? T, e = Math.min(x.i + 16, naechster - 1), offen = e >= x.i + 8 ? mittel(hoch, x.i + 7, e) / Math.max(1e-6, max(hoch, x.i)) : 0; const mitSnare = laut[1].some(y => Math.abs(y.i - x.i) < 4); rein(x, 'h', { o: Math.round(offen * (mitSnare ? .5 : 1) * 100) / 100 }); } // die Snare rauscht in die Höhen, mit ihr zählt „offen“ nur halb
  for (const x of P[4]) { const l = max(hoch, x.i) / hh, nach = mittel(hoch, x.i + 20, x.i + 35) / Math.max(1e-6, max(hoch, x.i)), dicht = laut[4].filter(y => Math.abs(y.i - x.i) < 110).length - 1; const um = rang(laut[4].filter(y => y !== x && Math.abs(y.i - x.i) < 220).map(y => max(hoch, y.i) / hh), .5); rein(x, dicht >= 5 ? (l > Math.max(.42, 1.7 * um) ? 'c' : 'r') : l > .42 || (dicht <= 1 && nach > .8) ? 'c' : 'r'); } // durchgeschlagenes Becken ist Ride, nur herausragende Schläge sind Crash
  const tief = B.map((b, j) => b.f > 50 && b.f < 400 ? j : -1).filter(j => j >= 0); for (const x of P[2]) { let best = 0, f = 100; for (const j of tief) { let s = 0; for (let t = x.i + 2; t < Math.min(T, x.i + 10); t++) s += 10 ** o[t * F + j] - 1; if (s > best) { best = s; f = B[j].f; } } rein(x, f < 86 ? '3' : f < 135 ? '2' : '1'); }
  return out.sort((a, b) => a.t - b.t);
}
if (typeof importScripts === 'function') {
  const Speicher = WebAssembly.Memory; WebAssembly.Memory = function (d) { let max = d.maximum; for (;;) try { return new Speicher(max ? { ...d, maximum: max } : d); } catch (e) { if (!max || max <= 8192) throw e; max >>= 1; } }; WebAssembly.Memory.prototype = Speicher.prototype;
  self.onmessage = async ({ data: d }) => {
    try {
      importScripts('takt.js', 'blatt.js', 'akkorde.js', 'modell/ort.wasm.min.js'); ort.env.wasm.numThreads = d.kerne; ort.env.wasm.wasmBinary = d.wasm; ort.env.wasm.wasmPaths = { mjs: d.basis + 'modell/ort-wasm-simd-threaded.mjs' }; ort.env.logLevel = 'error';
      const x = umrechnen(d.x, d.sr, TR.SR); let p = 0; for (const v of x) p += v * v; p = Math.sqrt(p / Math.max(1, x.length)); if (p < 1e-4) return postMessage({ fertig: [] }); for (let i = 0; i < x.length; i++) x[i] *= .1 / p; postMessage({ anteil: .1 }); const b = trommelBild(x); postMessage({ anteil: .3 });
      const s = await ort.InferenceSession.create(new Uint8Array(d.netz), { executionProviders: ['wasm'], graphOptimizationLevel: 'all', enableCpuMemArena: false, enableMemPattern: false }), akt = new Float32Array(b.T * 5), L = 3000, R = 150; for (let a = 0; a < b.T; a += L) { const v = Math.max(0, a - R), z = Math.min(b.T, a + L + R), r = await s.run({ bild: new ort.Tensor('float32', b.o.slice(v * b.F, z * b.F), [1, z - v, b.F]) }), e = Math.min(b.T, a + L); akt.set(r.schlaege.data.subarray((a - v) * 5, (e - v) * 5), a * 5); postMessage({ anteil: .3 + .7 * e / b.T }); }
      postMessage({ fertig: schlaegeAus(akt, b) });
    } catch (e) { postMessage({ fehler: String(e?.message || e) }); }
  };
}
