// Zerlegt einen fertigen Song in Spuren: Schlagzeug, Bass, Gesang und alles andere. Läuft im Hintergrund auf dem Gerät.
// Netz: SCNet (starrytong, MIT). Es sieht den Song in Stücken von 5,5 s (sparsam: 3,7 s) als Spektrum und liefert für jede Spur ein eigenes.
importScripts('vorlauf.js', 'mp3-encoder.js');
const N = 4096, SPRUNG = 1024, BINS = N / 2 + 1, SR = 44100, PEGEL = .84;

// Fourier: zwei reelle Kanäle in einem Durchgang (links als Realteil, rechts als Imaginärteil)
const co = new Float64Array(N / 2), si = new Float64Array(N / 2), um = new Uint16Array(N); for (let i = 0; i < N / 2; i++) { co[i] = Math.cos(2 * Math.PI * i / N); si[i] = Math.sin(2 * Math.PI * i / N); } for (let i = 0; i < N; i++) { let r = 0; for (let b = 0; b < 12; b++) if (i >> b & 1) r |= 1 << (11 - b); um[i] = r; }
const re = new Float64Array(N), im = new Float64Array(N);
function fft(vz) { for (let i = 0; i < N; i++) { const j = um[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } } for (let h = 1, s = N / 2; h < N; h <<= 1, s >>= 1) for (let i = 0; i < N; i += h << 1) for (let j = 0, k = 0; j < h; j++, k += s) { const a = i + j, b = a + h, c = co[k], d = vz * si[k], x = re[b] * c - im[b] * d, y = re[b] * d + im[b] * c; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y; } }

// MP3-Schreiber, dem man die Musik stückweise gibt. Vorn steht das Suchzeichen aus vorlauf.js.
let mp3wasm; async function schreiber() {
  mp3wasm ||= await (await fetch('mp3.wasm')).arrayBuffer(); const enc = await WasmMediaEncoder.createEncoder('audio/mpeg', mp3wasm.slice(0)); enc.configure({ sampleRate: SR, channels: 2, bitrate: 192 }); const teile = [], gib = x => { if (x.length) teile.push(x.slice()); }, k = vorlauf(SR); gib(enc.encode([k, k]));
  return { dazu(l, r) { gib(enc.encode([l, r])); }, ende() { const z = new Float32Array(2304); gib(enc.encode([z, z])); gib(enc.finalize()); return new Blob(teile, { type: 'audio/mpeg' }); } };
}

// „Alles andere“ nach der Stelle im Stereobild teilen: links, Mitte, rechts. Trennt zwei Gitarren, wenn sie auf verschiedenen Seiten liegen.
function seiten(aus) {
  const F = Float64Array.from({ length: N }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / N)), ein = [new Float32Array(N), new Float32Array(N)], sum = aus.map(() => [new Float64Array(N), new Float64Array(N)]), ml = new Float64Array(BINS), mr = new Float64Array(BINS), lr = new Float64Array(BINS), li = new Float64Array(BINS), rr = new Float64Array(BINS), ri = new Float64Array(BINS), el = new Float64Array(BINS), er = new Float64Array(BINS); let voll = N - SPRUNG, weg = N - SPRUNG, rein = 0, raus = 0; const stufe = x => { x = Math.max(0, Math.min(1, (x - .25) / .45)); return x * x * (3 - 2 * x); };
  const fenster = () => {
    for (let i = 0; i < N; i++) { re[i] = ein[0][i] * F[i]; im[i] = ein[1][i] * F[i]; } fft(-1);
    for (let k = 0; k < BINS; k++) { const q = (N - k) % N, a = re[k], b = im[k], c = re[q], d = im[q]; lr[k] = (a + c) / 2; li[k] = (b - d) / 2; rr[k] = (b + d) / 2; ri[k] = (c - a) / 2; el[k] = lr[k] ** 2 + li[k] ** 2; er[k] = rr[k] ** 2 + ri[k] ** 2; }
    for (let k = 0; k < BINS; k++) { const a = Math.max(0, k - 1), b = Math.min(BINS - 1, k + 1), l = el[a] + 2 * el[k] + el[b], r = er[a] + 2 * er[k] + er[b], p = (r - l) / (r + l + 1e-12); ml[k] = stufe(-p); mr[k] = stufe(p); }
    sum.forEach((s, z) => { for (let k = 0; k < BINS; k++) { const m = (z === 0 ? ml[k] : z === 2 ? mr[k] : 1 - ml[k] - mr[k]) / N / 1.5, a = lr[k] * m, b = li[k] * m, c = rr[k] * m, d = ri[k] * m, q = (N - k) % N; re[k] = a - d; im[k] = b + c; if (q !== k) { re[q] = a + d; im[q] = c - b; } } fft(1); for (let i = 0; i < N; i++) { s[0][i] += re[i] * F[i]; s[1][i] += im[i] * F[i]; } });
    const von = Math.min(weg, SPRUNG); weg -= von; const n = Math.min(SPRUNG - von, rein - raus); sum.forEach((s, z) => { if (n > 0) aus[z].dazu(Float32Array.from(s[0].subarray(von, von + n)), Float32Array.from(s[1].subarray(von, von + n))); for (const x of s) { x.copyWithin(0, SPRUNG); x.fill(0, N - SPRUNG); } }); if (n > 0) raus += n; for (const x of ein) x.copyWithin(0, SPRUNG); voll = N - SPRUNG;
  };
  return { dazu(l, r) { rein += l.length; for (let i = 0; i < l.length;) { const n = Math.min(N - voll, l.length - i); ein[0].set(l.subarray(i, i + n), voll); ein[1].set(r.subarray(i, i + n), voll); voll += n; i += n; if (voll === N) fenster(); } }, ende() { while (raus < rein) { ein[0].fill(0, voll); ein[1].fill(0, voll); fenster(); } } };
}

// Manche iPhones geben den großen Speicherbereich nicht her, den die Rechenmaschine vormerken will. Dann weniger vormerken.
const Speicher = WebAssembly.Memory; WebAssembly.Memory = function (d) { let max = d.maximum; for (;;) try { return new Speicher(max ? { ...d, maximum: max } : d); } catch (e) { if (!max || max <= 8192) throw e; max >>= 1; } }; WebAssembly.Memory.prototype = Speicher.prototype;

// Große Zwischenergebnisse sofort freigeben, statt auf den Aufräumdienst des Browsers zu warten (sonst sammeln sich 30 MB je Stück)
const freigeben = b => { if (b.transfer) b.transfer(0); else { const c = new MessageChannel(); c.port1.postMessage(0, [b]); c.port1.close(); c.port2.close(); } };

self.onmessage = async ev => {
  const { l, r, wasm, netz, kerne, links, basis, frames: FR } = ev.data, LANG = (FR - 1) * SPRUNG, BLENDE = LANG / 8, SCHRITT = LANG - BLENDE;
  try {
    importScripts('modell/ort.wasm.min.js'); ort.env.wasm.numThreads = kerne; ort.env.wasm.wasmBinary = wasm; ort.env.wasm.wasmPaths = { mjs: basis + 'modell/ort-wasm-simd-threaded.mjs' }; ort.env.logLevel = 'error'; ev.data.wasm = ev.data.netz = null;
    const s = await ort.InferenceSession.create(netz, { executionProviders: ['wasm'], graphOptimizationLevel: 'all', enableCpuMemArena: false, enableMemPattern: false }); postMessage({ bereit: true });
    const len = l.length; let mu = 0, sq = 0; for (let i = 0; i < len; i++) { mu += l[i] + r[i]; sq += l[i] * l[i] + r[i] * r[i]; } mu /= 2 * len; const sd = Math.sqrt(Math.max(1e-9, sq / 2 / len - mu * mu)) || 1, zurueck = sd / 32768 * PEGEL;
    const enc = []; for (let q = 0; q < (links ? 6 : 4); q++) enc.push(await schreiber()); const rest = links ? seiten([enc[2], enc[4], enc[5]]) : enc[2], ziel = [enc[0], enc[1], rest, enc[3]];
    const X = new Float32Array(4 * BINS * FR), seg = [new Float64Array(LANG + N), new Float64Array(LANG + N)], y = [new Float64Array(LANG + N), new Float64Array(LANG + N)], rand = Array.from({ length: 4 }, () => [new Float32Array(BLENDE), new Float32Array(BLENDE)]), teiler = new Float64Array(LANG + N), blatt = [new Float32Array(LANG), new Float32Array(LANG)]; for (let t = 0; t < FR; t++) for (let i = 0; i < N; i++) teiler[t * SPRUNG + i]++;
    const anz = len <= LANG ? 1 : 1 + Math.ceil((len - LANG) / SCHRITT), t0 = performance.now();
    for (let a = 0; a < anz; a++) {
      const von = a * SCHRITT, n = Math.min(LANG, len - von), H = N / 2;
      // Stück holen, über das Ende hinaus spiegeln (oder still), Ränder gespiegelt wie beim Lernen
      for (const [c, q] of [[0, l], [1, r]]) { const z = seg[c]; for (let i = 0; i < LANG; i++) { const k = i < n ? i : n > LANG / 2 ? 2 * n - 2 - i : -1; z[H + i] = k >= 0 ? (q[von + k] - mu) / sd : 0; } for (let i = 0; i < H; i++) { z[H - 1 - i] = z[H + 1 + i]; z[H + LANG + i] = z[H + LANG - 2 - i]; } }
      for (let t = 0; t < FR; t++) { const o = t * SPRUNG; for (let i = 0; i < N; i++) { re[i] = seg[0][o + i]; im[i] = seg[1][o + i]; } fft(-1); for (let k = 0; k < BINS; k++) { const q = (N - k) % N, A = re[k], B = im[k], C = re[q], D = im[q], p = k * FR + t, G = BINS * FR; X[p] = (A + C) / 128; X[G + p] = (B - D) / 128; X[2 * G + p] = (B + D) / 128; X[3 * G + p] = (C - A) / 128; } }
      const tx = new ort.Tensor('float32', X, [1, 4, BINS, FR]), erg = await s.run({ mix_spec: tx }), Y = erg.stems_spec.data, G = BINS * FR;
      for (let q = 0; q < 4; q++) {
        y[0].fill(0); y[1].fill(0); const b = q * 4 * G;
        for (let t = 0; t < FR; t++) { for (let k = 0; k < BINS; k++) { const p = b + k * FR + t, A = Y[p], B = Y[p + G], C = Y[p + 2 * G], D = Y[p + 3 * G], z = (N - k) % N; if (z === k) { re[k] = A; im[k] = C; } else { re[k] = A - D; im[k] = B + C; re[z] = A + D; im[z] = C - B; } } fft(1); const o = t * SPRUNG; for (let i = 0; i < N; i++) { y[0][o + i] += re[i]; y[1][o + i] += im[i]; } }
        const letzt = a === anz - 1, m = letzt ? n : SCHRITT, aus = [0, 1].map(c => { const o = blatt[c].subarray(0, m), z = y[c], R = rand[q][c]; for (let i = 0; i < m; i++) { let v = z[H + i] / teiler[H + i] / 64 * zurueck; if (a && i < BLENDE) v = v * (i + 1) / (BLENDE + 1) + R[i]; o[i] = v; } if (!letzt) for (let i = 0; i < BLENDE; i++) R[i] = z[H + SCHRITT + i] / teiler[H + SCHRITT + i] / 64 * zurueck * (BLENDE - i) / (BLENDE + 1); return o; }); ziel[q].dazu(aus[0], aus[1]);
      }
      freigeben(Y.buffer); const dt = (performance.now() - t0) / 1000; postMessage({ anteil: (a + 1) / anz, rest: dt / (a + 1) * (anz - a - 1), dt });
    }
    if (links) rest.ende(); postMessage({ fertig: enc.map(e => e.ende()), sek: len / SR });
  } catch (e) { postMessage({ fehler: String(e?.message || e) }); }
};
