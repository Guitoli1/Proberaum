// Akkorde hören: je Schlag ein Tonvorrat aus Gitarren und Tasten und einer aus dem Bass, dazu die wahrscheinlichste Akkordfolge.
// Alles ohne Modell und ohne Internet. Eingabe sind Mono-Spuren mit etwa 11 kHz.
const AK = { N: 4096, H: 512, VON: 28, BIS: 104, JE: 3 };

// Abtastrate teilen, vorher alles darüber wegfiltern
function duenner(x, f) {
  const L = 16 * f + 1, m = L >> 1, h = new Float32Array(L); let s = 0; for (let i = 0; i < L; i++) { const u = i - m, w = .5 + .5 * Math.cos(Math.PI * u / (m + 1)); h[i] = w * (u ? Math.sin(Math.PI * u * .9 / f) / (Math.PI * u) : .9 / f); s += h[i]; }
  const n = Math.floor(x.length / f), o = new Float32Array(n); for (let k = 0; k < n; k++) { const c = k * f; let v = 0; for (let i = Math.max(0, m - c); i < L && c + i - m < x.length; i++) v += h[i] * x[c + i - m]; o[k] = v / s; } return o;
}
const akDreh = new Map(); function akFft(re, im) {
  const n = re.length; let T = akDreh.get(n); if (!T) { T = { c: new Float64Array(n / 2), s: new Float64Array(n / 2), u: new Uint32Array(n) }; const b = Math.log2(n); for (let i = 0; i < n / 2; i++) { T.c[i] = Math.cos(2 * Math.PI * i / n); T.s[i] = -Math.sin(2 * Math.PI * i / n); } for (let i = 0; i < n; i++) { let r = 0; for (let k = 0; k < b; k++) if (i >> k & 1) r |= 1 << (b - 1 - k); T.u[i] = r; } akDreh.set(n, T); }
  const { c, s, u } = T; for (let i = 0; i < n; i++) { const j = u[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } } for (let h = 1, q = n >> 1; h < n; h <<= 1, q >>= 1) for (let i = 0; i < n; i += h << 1) for (let j = 0, k = 0; j < h; j++, k += q) { const a = i + j, b = a + h, x = re[b] * c[k] - im[b] * s[k], y = re[b] * s[k] + im[b] * c[k]; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y; }
}
// mittleres Spektrum je Schlag, zwei Schläge in einem Durchgang
function schlagSpektren(x, sr, zeiten) {
  const { N, H } = AK, M = zeiten.length - 1, B = N / 2, out = new Float32Array(M * B), w = Float64Array.from({ length: N }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / N)), re = new Float64Array(N), im = new Float64Array(N), jobs = [];
  for (let b = 0; b < M; b++) { const a = zeiten[b], e = zeiten[b + 1], d = e - a, v = a + Math.min(.12, d * .2), n = Math.max(1, Math.round((e - v - .04) * sr / H)); for (let k = 0; k < n; k++) jobs.push([b, Math.round((v + (e - .04 - v) * (k + .5) / n) * sr) - B, 1 / n]); }
  for (let j = 0; j < jobs.length; j += 2) { const p = jobs[j], q = jobs[j + 1]; for (let i = 0; i < N; i++) { re[i] = (x[p[1] + i] || 0) * w[i]; im[i] = q ? (x[q[1] + i] || 0) * w[i] : 0; } akFft(re, im); for (let k = 1; k < B; k++) { const a = re[k], b = im[k], c = re[N - k], d = im[N - k]; out[p[0] * B + k] += Math.hypot(a + c, b - d) / 2 * p[2]; if (q) out[q[0] * B + k] += Math.hypot(b + d, c - a) / 2 * q[2]; } }
  return { S: out, M, B };
}
// auf Dritteltöne umrechnen, versatz = Verstimmung in Halbtönen
function tonleiter(Q, sr, versatz) {
  const { VON, BIS, JE, N } = AK, G = (BIS - VON) * JE, hz = sr / N, R = []; for (let g = 0; g < G; g++) { const p = VON + g / JE + versatz, f = 440 * 2 ** ((p - 69) / 12), br = Math.max(f * (2 ** (1 / 12 / JE) - 1), hz * .9), l = []; let s = 0; for (let k = Math.max(1, Math.ceil((f - br) / hz)); k <= (f + br) / hz && k < Q.B; k++) { const v = .5 + .5 * Math.cos(Math.PI * (k * hz - f) / br); l.push(k, v); s += v; } if (!l.length) l.push(Math.max(1, Math.min(Q.B - 1, Math.round(f / hz))), s = 1); R.push([l, s]); }
  const o = new Float32Array(Q.M * G); for (let b = 0; b < Q.M; b++) for (let g = 0; g < G; g++) { const [l, s] = R[g]; let v = 0; for (let i = 0; i < l.length; i += 2) v += l[i + 1] * Q.S[b * Q.B + l[i]]; o[b * G + g] = v / s; } return { o, G, M: Q.M };
}
// Klangfarbe herausrechnen: gegen das Mittel der umliegenden Oktave
function geglaettet(L) { const { o, G, M } = L, r = new Float32Array(o.length), h = 18; for (let b = 0; b < M; b++) { const z = o.subarray(b * G, (b + 1) * G); for (let g = 0; g < G; g++) { let s = 0, q = 0, n = 0; for (let i = Math.max(0, g - h); i <= Math.min(G - 1, g + h); i++) { const w = 1 - Math.abs(i - g) / (h + 1); s += w * z[i]; q += w * z[i] * z[i]; n += w; } const m = s / n, d = Math.sqrt(Math.max(1e-12, q / n - m * m)); r[b * G + g] = Math.max(0, z[g] - m) / d ** .7; } } return { o: r, G, M }; }
function verstimmung(L) { let c = 0, s = 0; const { o, G, M } = L; for (let b = 0; b < M; b++) for (let g = 18; g < G - 30; g++) { const a = 2 * Math.PI * g / AK.JE; c += o[b * G + g] * Math.cos(a); s += o[b * G + g] * Math.sin(a); } return Math.atan2(s, c) / 2 / Math.PI; }
// Welche Töne klingen? Jeder Ton bringt seine Obertöne mit, gesucht ist die kleinste Mischung, die das Spektrum erklärt.
let akNoten = null; function noten(L) {
  const { VON, BIS, JE } = AK, { G, M } = L, K = 60, neu = !akNoten; if (neu) { const W = new Float32Array(K * G); for (let n = 0; n < K; n++) { let e = 0; for (let h = 1; h <= 16; h++) { const p = (n + 12 * Math.log2(h)) * JE, a = .72 ** (h - 1); for (let g = Math.max(0, Math.ceil(p - 1.6)); g <= Math.min(G - 1, p + 1.6); g++) W[n * G + g] += a * (.5 + .5 * Math.cos(Math.PI * (g - p) / 1.6)); } for (let g = 0; g < G; g++) e += W[n * G + g] ** 2; e = Math.sqrt(e); for (let g = 0; g < G; g++) W[n * G + g] /= e; } const V = new Float32Array(K * K); for (let a = 0; a < K; a++) for (let b = 0; b < K; b++) { let s = 0; for (let g = 0; g < G; g++) s += W[a * G + g] * W[b * G + g]; V[a * K + b] = s; } akNoten = { W, V }; }
  const { W, V } = akNoten, A = new Float32Array(M * K), t = new Float32Array(K); for (let b = 0; b < M; b++) { const z = L.o.subarray(b * G, (b + 1) * G), a = A.subarray(b * K, (b + 1) * K); let mx = 0; for (let n = 0; n < K; n++) { let s = 0; for (let g = 0; g < G; g++) s += W[n * G + g] * z[g]; t[n] = s; a[n] = s; mx = Math.max(mx, s); } if (mx < 1e-6) { a.fill(0); continue; } for (let r = 0; r < 60; r++) for (let n = 0; n < K; n++) { let s = 1e-6 + mx * .01; const v = V.subarray(n * K, (n + 1) * K); for (let i = 0; i < K; i++) s += v[i] * a[i]; a[n] *= t[n] / s; } } return { A, K, M };
}
// zwölf Tonklassen, gewichtet nach Lage
function klassen({ A, K, M }, gewicht) { const C = new Float32Array(M * 12); for (let b = 0; b < M; b++) { let q = 0; const c = C.subarray(b * 12, b * 12 + 12); for (let n = 0; n < K; n++) c[(n + AK.VON) % 12] += A[b * K + n] * gewicht(n + AK.VON); for (const v of c) q += v * v; q = Math.sqrt(q) || 1; for (let i = 0; i < 12; i++) c[i] /= q; } return C; }

const DREI = { '': [1, 0, 0, 0, .85, 0, 0, .9, 0, 0, 0, 0], m: [1, 0, 0, .85, 0, 0, 0, .9, 0, 0, 0, 0] };
/* spuren: { klang: Float32Array, bass: Float32Array|null }, sr etwa 11 kHz, schlaege: Zeiten (eins mehr als Schläge), betont: Lage im Takt je Schlag (0 = Eins), takt, key */
function findeAkkorde({ klang, bass, sr, schlaege, lage, takt, key, P = {} }) {
  const p = { beta: 7, gam: 1.3, eins: 1.2, halb: 2.6, sonst: 5.2, key: .6, fuenf: .07, sept: .28, ...P }, M = schlaege.length - 1, Q = schlagSpektren(klang, sr, schlaege), roh = tonleiter(Q, sr, 0), v = verstimmung(geglaettet(roh)), T = klassen(noten(geglaettet(tonleiter(Q, sr, v))), m => Math.exp(-(((m - 60) / 14) ** 2)));
  let B = null; if (bass) { const Qb = schlagSpektren(bass, sr, schlaege); B = klassen(noten(geglaettet(tonleiter(Qb, sr, v))), m => m < 57 ? 1 : 0); }
  // Lautstärke: wo nichts klingt, steht kein Akkord
  const laut = new Float32Array(M); for (let b = 0; b < M; b++) { let s = 0; for (let i = Math.round(schlaege[b] * sr); i < schlaege[b + 1] * sr; i++) s += (klang[i] || 0) ** 2 + (bass ? (bass[i] || 0) ** 2 : 0); laut[b] = Math.sqrt(s / Math.max(1, (schlaege[b + 1] - schlaege[b]) * sr)); } const mitte = [...laut].sort((a, b) => a - b)[Math.floor(M * .7)] || 1e-6;
  // Bewertung je Schlag: 12 Dur, 12 Moll, kein Akkord
  const Z = 25, E = new Float32Array(M * Z), form = Object.values(DREI).map(d => { const n = Math.hypot(...d); return d.map(x => x / n); }), leiter = key ? (key.moll ? [0, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9]).map(x => (x + key.root) % 12) : null, artKey = key ? (key.moll ? { 0: 'm', 3: '', 5: 'm', 7: '*', 8: '', 10: '' } : { 0: '', 2: 'm', 4: 'm', 5: '', 7: '', 9: 'm' }) : null;
  for (let b = 0; b < M; b++) { for (let z = 0; z < 24; z++) { const r = z % 12, f = form[z < 12 ? 0 : 1]; let s = 0; for (let i = 0; i < 12; i++) s += T[b * 12 + (r + i) % 12] * f[i]; let e = p.beta * s; if (B) e += p.gam * (B[b * 12 + r] + .35 * B[b * 12 + (r + 7) % 12] + .2 * B[b * 12 + (r + (z < 12 ? 4 : 3)) % 12]) * (lage[b] === 0 ? 1.5 : 1); if (artKey) { const a = artKey[(r - key.root + 12) % 12]; if (a === '*' || a === (z < 12 ? '' : 'm')) e += p.key; } E[b * Z + z] = e; } E[b * Z + 24] = laut[b] < mitte * .06 ? 99 : p.beta * .35; }
  const kost = b => lage[b] === 0 ? p.eins : takt % 2 === 0 && lage[b] === takt / 2 ? p.halb : p.sonst, D = Float64Array.from(E.subarray(0, Z)), W = new Uint8Array(M * Z); for (let b = 1; b < M; b++) { let bz = 0; for (let z = 1; z < Z; z++) if (D[z] > D[bz]) bz = z; const c = D[bz] - kost(b), n = new Float64Array(Z); for (let z = 0; z < Z; z++) { if (D[z] >= c) { n[z] = D[z]; W[b * Z + z] = z; } else { n[z] = c; W[b * Z + z] = bz; } n[z] += E[b * Z + z]; } D.set(n); }
  let z = D.indexOf(Math.max(...D)); const weg = new Uint8Array(M); for (let b = M - 1; b >= 0; b--) { weg[b] = z; z = W[b * Z + z]; }
  // Abschnitte: Zusatztöne, Sicherheit und die nächstbesten Möglichkeiten
  const aus = []; for (let a = 0; a < M;) { let e = a; while (e < M && weg[e] === weg[a]) e++; const n = e - a, q = weg[a]; if (q === 24) { aus.push({ a, e, r: -1, art: '', sicher: 1, wahl: [] }); a = e; continue; } const c = new Float32Array(12), s = []; for (let b = a; b < e; b++) for (let i = 0; i < 12; i++) c[i] += T[b * 12 + i] / n; for (let x = 0; x < 24; x++) { let t = 0; for (let b = a; b < e; b++) t += E[b * Z + x]; s.push([t / n, x]); } s.sort((x, y) => y[0] - x[0]); const r = q % 12, moll = q > 11, t = i => c[(r + i) % 12], best = s.find(x => x[1] === q)[0];
    const terz = Math.max(t(3), t(4)), stark = Math.max(t(0), t(7)); let art = moll ? 'm' : ''; if (terz < stark * .16 && t(5) > stark * .45 && t(5) > t(2)) art = 'sus4'; else if (terz < stark * p.fuenf) art = '5'; else if (t(10) > stark * p.sept && t(10) > t(9) && t(10) > t(11)) art += '7'; else if (t(11) > stark * .4 && t(11) > t(10)) art = moll ? art : 'maj7';
    const next = s.find(x => x[1] !== q && (art !== '5' || x[1] % 12 !== r)); aus.push({ a, e, r, art, sicher: best - next[0], n, wahl: s.slice(0, 5).map(x => x[1]) }); a = e; }
  // Zusatztöne, die bei einem Akkord nur vereinzelt auftauchen, kommen meist von der Melodie: weglassen
  const zeit = {}, grund = x => x.r + (/^m(?!aj)/.test(x.art) ? 'm' : ''), anteil = { maj7: .35, 7: .2, m7: .2, 5: .25, sus4: 0 }; for (const x of aus) if (x.r >= 0) { const g = zeit[grund(x)] ||= { alle: 0 }; g.alle += x.e - x.a; g[x.art] = (g[x.art] || 0) + x.e - x.a; }
  for (const x of aus) if (x.r >= 0 && anteil[x.art] && zeit[grund(x)][x.art] < zeit[grund(x)].alle * anteil[x.art]) x.art = /^m(?!aj)/.test(x.art) ? 'm' : '';
  return { teile: aus, versatz: v };
}
// Schreibweise passend zur Tonart, deutsch mit H und B
function akkordName(r, art, key) { const z = key ? (key.root + (key.moll ? 3 : 0)) % 12 : -1, be = z < 0 ? [3, 8, 10].includes(r) : [5, 10, 3, 8, 1].includes(z) || (z === 6 && key.moll) || r === 10; return tonname(r, { de: true, wort: false }, be) + art; }
// je Takt die Akkorde als Text: „A“, „A D“ für halbe Takte, sonst „A / / D“ schlagweise. Ein Fragezeichen heißt: bitte nachhören.
function akkordTakte(teile, lage, takt, key) {
  const M = lage.length, w = Array(M).fill('N.C.'), offen = {}; for (const x of teile) { const n = x.r < 0 ? 'N.C.' : akkordName(x.r, x.art, key), u = x.r >= 0 && x.sicher < .5; for (let b = x.a; b < x.e; b++) w[b] = n + (u ? '?' : ''); if (u) offen[x.a] = [n, ...x.wahl.map(z => akkordName(z % 12, z > 11 ? 'm' : '', key))].filter((a, i, l) => l.indexOf(a) === i).slice(0, 5); }
  const aus = []; for (let b = Math.max(0, lage.indexOf(0)); b < M; b += takt) { const t = w.slice(b, b + takt); while (t.length < takt) t.push(t.at(-1)); const h = takt / 2, eins = t.every(x => x === t[0]), halb = takt % 2 === 0 && t.every((x, i) => x === t[i < h ? 0 : h]); aus.push({ b, w: eins ? [t[0]] : halb ? [t[0], t[h]] : t.map((x, i) => i && x === t[i - 1] ? '/' : x) }); }
  return { takte: aus, offen };
}
