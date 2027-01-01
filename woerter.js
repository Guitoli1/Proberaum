// „Text erkennen“: hört die Gesangsspur ab und schreibt mit. Läuft im Hintergrund auf dem Gerät, in zwei Gängen nacheinander:
// erst hören (Encoder), dann schreiben (Decoder). So liegt immer nur ein Netz im Speicher. Netz: Whisper small (OpenAI, MIT), siehe docs/whisper/bau.py
const W = { SR: 16000, FFT: 400, HOP: 160, MEL: 80, V: 51865, EOT: 50257, SOT: 50258, MIT: 50359, OHNE: 50363, T0: 50364, GROSS: { hoeren: 98147328, schreiben: 156244165 } };
const SPRACHEN = { en: 50259, de: 50261, es: 50262, fr: 50265, pt: 50267, nl: 50271, it: 50274 };
// Zeichen, die im Liedtext nichts verloren haben: Klammern, Noten, Sternchen … (Liste von OpenAI)
const NICHT = [1, 2, 7, 8, 9, 10, 14, 25, 26, 27, 28, 29, 31, 58, 59, 60, 61, 62, 63, 90, 91, 92, 93, 359, 503, 522, 542, 873, 893, 902, 918, 922, 931, 1350, 1853, 1982, 2460, 2627, 3246, 3253, 3268, 3536, 3846, 3961, 4183, 4667, 6585, 6647, 7273, 9061, 9383, 10428, 10929, 11938, 12033, 12331, 12562, 13793, 14157, 14635, 15265, 15618, 16553, 16604, 18362, 18956, 20075, 21675, 22520, 26130, 26161, 26435, 28279, 29464, 31650, 32302, 32470, 36865, 42863, 47425, 49870, 50254];

// auf 16 kHz umrechnen (gefensterter Sinus, ohne Spiegelungen)
function auf16(x, sr) {
  if (sr === W.SR) return x; const q = sr / W.SR, g = Math.min(1, 1 / q) * .96, R = Math.ceil(14 / g), n = Math.floor(x.length / q), o = new Float32Array(n), F = 512, tab = new Float32Array((2 * R + 1) * (F + 1));
  for (let p = 0; p <= F; p++) for (let k = -R; k <= R; k++) { const t = k - p / F, u = Math.PI * t * g, w = Math.abs(t) < R ? .5 + .5 * Math.cos(Math.PI * t / R) : 0; tab[p * (2 * R + 1) + k + R] = (Math.abs(u) < 1e-9 ? 1 : Math.sin(u) / u) * g * w; }
  for (let i = 0; i < n; i++) { const t = i * q, a = Math.floor(t), p = Math.round((t - a) * F) * (2 * R + 1); let s = 0; for (let k = Math.max(-R, -a), e = Math.min(R, x.length - 1 - a); k <= e; k++) s += x[a + k] * tab[p + k + R]; o[i] = s; } return o;
}
// Gesang in Stücke bis 28 s teilen, möglichst in Atempausen
function stuecke(x, lang = 28) {
  const h = 320, n = Math.floor(x.length / h), db = new Float32Array(n); for (let i = 0; i < n; i++) { let s = 1e-12; for (let k = i * h; k < (i + 1) * h; k++) s += x[k] * x[k] / h; db[i] = 10 * Math.log10(s); } if (!n) return [];
  const top = [...db].sort((a, b) => a - b)[Math.floor((n - 1) * .95)]; if (top < -60) return []; const r = []; for (let i = 0; i < n;) { if (db[i] <= top - 32) { i++; continue; } let j = i; while (j < n && db[j] > top - 32) j++; if (r.length && (i - r.at(-1)[1]) * .02 < .3) r.at(-1)[1] = j; else r.push([i, j]); i = j; }
  const L = [], teil = (a, b) => { if ((b - a) * .02 <= lang) return L.push([a, b]); let best = 1e9, k = a + 300; for (let i = a + 300; i < Math.min(a + lang / .02, b - 50); i++) { let s = 0; for (let j = i - 5; j < i + 5; j++) s += db[j]; if (s < best) { best = s; k = i; } } teil(a, k); teil(k, b); }; for (const [a, b] of r) if ((b - a) * .02 > .15) teil(a, b);
  const out = []; for (const [a, b] of L) { const v = out.at(-1); if (v && (b - v[0]) * .02 <= lang && (a - v[1]) * .02 < 3) v[1] = b; else out.push([a, b]); } return out.map(([a, b]) => [Math.max(0, a * .02 - .2), Math.min(x.length / W.SR, b * .02 + .2)]);
}
// Hörbild: 80 Tonhöhenbänder alle 10 ms, wie das Netz es gelernt hat
const melbild = (() => {
  let C, S, F, B; const hz = m => m >= 15 ? 1000 * Math.exp((m - 15) * Math.log(6.4) / 27) : m * 200 / 3, mel = f => f >= 1000 ? 15 + Math.log(f / 1000) * 27 / Math.log(6.4) : f * 3 / 200;
  const bereit = () => { C = new Float64Array(W.FFT); S = new Float64Array(W.FFT); F = new Float64Array(W.FFT); for (let i = 0; i < W.FFT; i++) { C[i] = Math.cos(2 * Math.PI * i / W.FFT); S[i] = Math.sin(2 * Math.PI * i / W.FFT); F[i] = .5 - .5 * C[i]; } const p = Array.from({ length: W.MEL + 2 }, (_, i) => hz(mel(8000) * i / (W.MEL + 1))); B = Array.from({ length: W.MEL }, (_, i) => { const l = []; for (let k = 0; k <= 200; k++) { const f = k * 40, v = Math.min((f - p[i]) / (p[i + 1] - p[i]), (p[i + 2] - f) / (p[i + 2] - p[i + 1])); if (v > 0) l.push([k, v * 2 / (p[i + 2] - p[i])]); } return l; }); };
  return x => {
    if (!C) bereit(); let top = 1e-4; for (const v of x) top = Math.max(top, Math.abs(v)); const g = .7 / top, N = x.length + 1.5 * W.SR, T = Math.floor(N / W.HOP / 2) * 2, o = new Float32Array(W.MEL * T), y = new Float64Array(W.FFT), P = new Float64Array(201), u = new Float64Array(201), v = new Float64Array(201); let max = -99; const wert = i => i < 0 ? (x[-i] || 0) : i < x.length ? x[i] : 0;
    for (let t = 0; t < T; t++) {
      const a = t * W.HOP - 200; for (let i = 0; i < W.FFT; i++) y[i] = wert(a + i) * g * F[i]; for (let i = 1; i < 200; i++) { u[i] = y[i] + y[W.FFT - i]; v[i] = y[i] - y[W.FFT - i]; }
      for (let k = 0; k <= 200; k++) { let r = y[0] + (k & 1 ? -y[200] : y[200]), m = 0, q = 0; for (let i = 1; i < 200; i++) { q += k; if (q >= W.FFT) q -= W.FFT; r += u[i] * C[q]; m += v[i] * S[q]; } P[k] = r * r + m * m; }
      for (let b = 0; b < W.MEL; b++) { let s = 0; for (const [k, w] of B[b]) s += P[k] * w; s = Math.log10(Math.max(1e-10, s)); if (s > max) max = s; o[b * T + t] = s; }
    }
    for (let i = 0; i < o.length; i++) o[i] = (Math.max(o[i], max - 8) + 4) / 4; return { o, T };
  };
})();

// ---------------------------------------------------------------- Aus Wortstücken werden Zeilen
// Wiederholt sich dasselbe endlos, hat sich das Netz verrannt: höchstens viermal stehen lassen
function ohneSchleife(w) { for (let L = 1; L <= 8; L++) { const o = []; for (let i = 0; i < w.length;) { const a = w.slice(i, i + L).join(' '); let k = 1; if (w.length >= i + L) while (i + (k + 1) * L <= w.length && w.slice(i + k * L, i + (k + 1) * L).join(' ') === a) k++; if (k > 1) { for (let j = 0; j < Math.min(k, 4); j++) o.push(...w.slice(i, i + L)); i += k * L; } else o.push(w[i++]); } w = o; } return w; }
const ERFUNDEN = /untertitel|amara\.org|vielen dank (fürs|für's) zuschauen|thanks for watching|subtitles? by|copyright wdr|im auftrag des zdf/i;
// lange Zeilen an Satzzeichen oder vor kleinen Bindewörtern teilen
function teileZeile(z) {
  const w = z.text.split(' '); if (z.text.length <= 52 || w.length < 8) return [z]; let best = -1, k = -1; const len = z.text.length; let p = 0; for (let i = 1; i < w.length; i++) { p += w[i - 1].length + 1; const mitte = 1 - Math.abs(p / len - .5) * 2, v = mitte + (/[.!?;:]$/.test(w[i - 1]) ? 1 : /,$/.test(w[i - 1]) ? .8 : /^(und|oder|aber|weil|wenn|dass|als|doch|and|but|or|when|because|that|if|so|cause)$/i.test(w[i]) ? .35 : 0); if (mitte > .3 && v > best) { best = v; k = i; } } if (k < 0) return [z];
  const q = w.slice(0, k).join(' ').length / len, m = z.t + (z.e - z.t) * q; return [...teileZeile({ ...z, e: m, text: w.slice(0, k).join(' ') }), ...teileZeile({ ...z, t: m, text: w.slice(k).join(' ') })];
}
function zeilenAus(stueck, wort, sicher, liste) {
  const schnitt = a => a.reduce((s, v) => s + v, 0) / Math.max(1, a.length), dauer = stueck.bis - stueck.von; if (!sicher.length || schnitt(sicher) < -1.1) return []; const dec = new TextDecoder(), Z = []; let t = 0, b = [], s = [];
  const zu = e => { if (b.length) { const n = b.reduce((q, x) => q + x.length, 0), u = new Uint8Array(n); let o = 0; for (const x of b) { u.set(x, o); o += x.length; } const text = ohneSchleife(dec.decode(u).replace(/\ufffd/g, '').replace(/(\p{L})\1{5,}/gu, '$1$1$1').trim().split(/\s+/)).join(' '); if (/\p{L}/u.test(text) && !ERFUNDEN.test(text) && schnitt(s) > -1.5) Z.push({ t: stueck.von + Math.min(t, dauer), e: stueck.von + Math.min(Math.max(e, t + .3), dauer), text, p: schnitt(s) }); } b = []; s = []; };
  wort.forEach((w, i) => { if (w >= W.T0) { const z = (w - W.T0) * .02; zu(z); t = z; } else if (w < W.EOT) { b.push(liste[w]); s.push(sicher[i]); } }); zu(dauer);
  const o = []; for (const z of Z) { if (o.length >= 4 && o.slice(-4).every(x => x.text === z.text)) { o.at(-1).e = z.e; continue; } o.push(z); }
  return o.flatMap(teileZeile).map(z => { const x = z.text.replace(/[.,;:]+$/, '').trim(); return { ...z, text: x.charAt(0).toUpperCase() + x.slice(1) }; }).filter(z => z.text);
}

// ---------------------------------------------------------------- Ablauf
if (typeof importScripts === 'function') {
  // Manche iPhones geben den großen Speicherbereich nicht her, den die Rechenmaschine vormerken will. Dann weniger vormerken.
  const Speicher = WebAssembly.Memory; WebAssembly.Memory = function (d) { let max = d.maximum; for (;;) try { return new Speicher(max ? { ...d, maximum: max } : d); } catch (e) { if (!max || max <= 8192) throw e; max >>= 1; } }; WebAssembly.Memory.prototype = Speicher.prototype;
  const entpackt = async teile => new Uint8Array(await new Response(new Blob(teile).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  // Gewichte stückweise entpacken und jedes Stück gleich freigeben, damit nie zwei Fassungen im Speicher liegen
  const gewichte = async (teile, gross) => { const o = new Uint8Array(gross), strom = new ReadableStream({ pull(c) { const b = teile.shift(); b ? c.enqueue(new Uint8Array(b)) : c.close(); } }, { highWaterMark: 0 }), l = strom.pipeThrough(new DecompressionStream('gzip')).getReader(); let n = 0; for (;;) { const { done, value } = await l.read(); if (done) break; if (n + value.length > gross) throw Error('Das Netz passt nicht zur App. Bitte die App neu laden.'); o.set(value, n); n += value.length; } if (n !== gross) throw Error('Das Netz ist unvollständig. Bitte die App neu laden.'); return o; };
  self.onmessage = async ({ data: d }) => {
    try {
      const S = d.art === 'hoeren' ? (x => stuecke(x).map(([von, bis]) => ({ von, bis, x: x.slice(Math.round(von * W.SR), Math.round(bis * W.SR)) })))(auf16(d.x, d.sr)) : d.stuecke; d.x = null; if (!S.length) return postMessage({ fertig: { stuecke: [], zeilen: [] } });
      importScripts('modell/ort.wasm.min.js'); ort.env.wasm.numThreads = d.kerne; ort.env.wasm.wasmBinary = d.wasm; ort.env.wasm.wasmPaths = { mjs: d.basis + 'modell/ort-wasm-simd-threaded.mjs' }; ort.env.logLevel = 'error'; d.wasm = null;
      const s = await ort.InferenceSession.create(new Uint8Array(d.plan), { externalData: [{ path: d.art + '.dat', data: await gewichte(d.netz, W.GROSS[d.art]) }], executionProviders: ['wasm'], graphOptimizationLevel: 'all', enableCpuMemArena: false, enableMemPattern: false }); d.netz = null; postMessage({ bereit: true }); const ges = S.reduce((a, q) => a + q.bis - q.von, 0), t0 = performance.now(); let weit = 0; const fort = q => { weit += q.bis - q.von; const a = weit / ges; postMessage({ anteil: a, rest: (performance.now() - t0) / 1000 * (1 - a) / a }); };
      if (d.art === 'hoeren') { const aus = []; for (const q of [...S].sort((a, b) => b.bis - b.von - a.bis + a.von)) { /* das längste zuerst, dann wächst der Rechenspeicher nur einmal */ const { o, T } = melbild(q.x), e = await s.run({ mel: new ort.Tensor('float32', o, [1, W.MEL, T]) }); aus.push({ von: q.von, bis: q.bis, g: e.gehoert.data.slice() }); q.x = null; fort(q); } aus.sort((a, b) => a.von - b.von); return postMessage({ fertig: { stuecke: aus } }, aus.map(a => a.g.buffer)); }
      const liste = new TextDecoder().decode(await entpackt(d.liste)).split('\n').map(z => Uint8Array.from(atob(z), c => c.charCodeAt(0))), maske = new Float32Array(W.V); for (const i of NICHT) maske[i] = -1e9; maske.fill(-1e9, W.SOT, W.T0); liste.forEach((b, i) => { if (b.some(c => c >= 0xce && c !== 0xe2)) maske[i] = -1e9; }); const ganz = (v, f) => new ort.Tensor('int64', BigInt64Array.from(v, BigInt), f);
      const schreib = async (q, anfang, hoechstens, zeiten, m) => { const r = await s.run({ anfang: ganz(anfang, [1, anfang.length]), hoechstens: ganz([hoechstens], []), zeiten: new ort.Tensor('bool', Uint8Array.of(zeiten ? 1 : 0), []), maske: new ort.Tensor('float32', m, [W.V]), gehoert: new ort.Tensor('float32', q.g, [1, q.g.length / 768, 768]) }); return { w: Array.from(r.woerter.data, Number), p: Array.from(r.sicherheit.data) }; };
      let sprache = d.sprache; if (!SPRACHEN[sprache]) { const nur = new Float32Array(W.V).fill(-1e9), stimmen = {}; for (const v of Object.values(SPRACHEN)) nur[v] = 0; for (const q of [...S].sort((a, b) => b.g.length - a.g.length).slice(0, 3)) { const r = await schreib(q, [W.SOT], 1, false, nur), k = Object.keys(SPRACHEN).find(k => SPRACHEN[k] === r.w[0]); stimmen[k] = (stimmen[k] || 0) + Math.exp(r.p[0]); } sprache = Object.entries(stimmen).sort((a, b) => b[1] - a[1])[0][0]; }
      const zeilen = []; for (const q of S) { const r = await schreib(q, [W.SOT, SPRACHEN[sprache], W.MIT], Math.min(220, Math.round(20 + (q.bis - q.von) * 9)), true, maske); if (r.w.at(-1) === W.EOT) { r.w.pop(); r.p.pop(); } zeilen.push(...zeilenAus(q, r.w, r.p, liste)); fort(q); q.g = null; }
      postMessage({ fertig: { zeilen, sprache } });
    } catch (e) { postMessage({ fehler: String(e?.message || e) }); }
  };
}
