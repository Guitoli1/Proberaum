// Findet die Schläge eines Songs: Tempo, Raster (fest oder dem Spiel folgend) und die Eins
const TAKTHZ = 200;                                 // Auflösung der Anschlagskurve: 5 ms

// Anschlagskurve: wo kommt plötzlich Energie dazu (alles / nur Tiefen)
function anschlaege(list, sr) {
  const hop = sr / TAKTHZ, n = Math.max(...list.map(d => d.l.length)), m = Math.floor(n / hop), o = new Float32Array(m), tief = new Float32Array(m); let prev = 0, pt = 0; const lp = list.map(() => 0), k = 1 - Math.exp(-2 * Math.PI * 150 * 4 / sr);
  for (let i = 0; i < m; i++) {
    let e = 0, t = 0; const a = Math.round(i * hop), b = Math.round((i + 1) * hop);
    for (let q = 0; q < list.length; q++) { const l = list[q].l; let last = l[a] || 0, y = lp[q]; for (let j = a + 2; j < b; j += 2) { const x = l[j] || 0; e += (x - last) * (x - last); last = x; if (!(j & 3) || (a & 1)) { y += (x - y) * k; t += y * y; } } lp[q] = y; }
    const g = Math.log(e + 3e4), h = Math.log(t + 3e5); o[i] = Math.max(0, g - prev); tief[i] = Math.max(0, h - pt); prev = g + (prev - g) * .25; pt = h + (pt - h) * .4;
  }
  o[0] = tief[0] = 0; const norm = c => { let s = 0; for (const v of c) s += v * v; s = Math.sqrt(s / m) || 1; for (let i = 0; i < m; i++) c[i] = Math.min(4, c[i] / s); return c; }; return { o: norm(o), tief: norm(tief), m };
}
const lies = (c, x) => { const a = Math.floor(x), f = x - a; return a < 0 || a + 1 >= c.length ? 0 : c[a] * (1 - f) + c[a + 1] * f; };

function tempoAus(o, m) {
  const von = Math.max(0, Math.floor(m / 2 - TAKTHZ * 60)), bis = Math.min(m, von + TAKTHZ * 120), n = bis - von; if (n < TAKTHZ * 6) return 0; let mean = 0; for (let i = von; i < bis; i++) mean += o[i]; mean /= n; const x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = o[von + i] - mean;
  const ac = lag => { const a = Math.floor(lag), f = lag - a; let s = 0; for (let i = 0; i + a + 1 < n; i++) s += x[i] * (x[i + a] * (1 - f) + x[i + a + 1] * f); return s / (n - a); };
  let best = -1, bpm = 0; for (let b = 62; b < 185; b += .5) { const lag = 60 * TAKTHZ / b, s = (ac(lag) + .7 * ac(lag * 2) + .7 * ac(lag * 4)) * Math.exp(-.5 * (Math.log2(b / 112) / .75) ** 2); if (s > best) { best = s; bpm = b; } } return best > 0 ? bpm : 0;
}

// Läuft der Song nach Klick? Dann liegen die Anschläge vom Anfang bis zum Ende im selben Takt des Pendels.
// h: 1 = auf den Schlägen, 2 = auf den Achteln (unempfindlich gegen Stellen mit Offbeat)
function gleichlauf(c, m, bpm, h) { const W = TAKTHZ * 8, n = Math.max(1, Math.floor(m / W)), w = 2 * Math.PI * h * bpm / 60 / TAKTHZ, cr = Math.cos(w), ci = Math.sin(w); let R = 0, I = 0, A = 0; for (let k = 0; k < n; k++) { let x = Math.cos(w * k * W), y = Math.sin(w * k * W), r = 0, i = 0; for (let j = k * W, e = Math.min(m, j + W); j < e; j++) { r += c[j] * x; i -= c[j] * y; const t = x * cr - y * ci; y = x * ci + y * cr; x = t; } R += r; I += i; A += Math.hypot(r, i); } return { grad: Math.hypot(R, I) / (A || 1), kraft: Math.hypot(R, I), phase: Math.atan2(I, R) }; }
function festesTempo(o, m, bpm) {
  let best = null; for (const h of [1, 2]) { let g = null; const fein = 60 / (h * m / TAKTHZ) / 4; for (let b = bpm * .975; b <= bpm * 1.025; b += fein) { const k = gleichlauf(o, m, b, h); if (!g || k.kraft > g.kraft) g = { ...k, bpm: b, h }; } for (let b = g.bpm - fein; b <= g.bpm + fein; b += fein / 12) { const k = gleichlauf(o, m, b, h); if (k.kraft > g.kraft) g = { ...k, bpm: b, h }; } if (!best || g.grad > best.grad) best = g; }
  if (best.grad < .78) return null; const ganz = Math.round(best.bpm), k = gleichlauf(o, m, ganz, best.h); if (k.kraft > best.kraft * .97) best = { ...k, bpm: ganz, h: best.h }; return best;
}

// Raster bestimmen. bpm: Vorgabe des Nutzers (0 = selbst suchen)
function findRaster(list, sr, bpm = 0, andere = null) {
  const { o, tief, m } = anschlaege(list, sr); if (!bpm) bpm = tempoAus(o, m); if (!bpm || m < TAKTHZ * 5) return null;
  const summe = (t0, per) => { let s = 0; const c = Math.floor((m - 1 - t0) / per); for (let i = Math.ceil(-t0 / per); i <= c; i++) s += Math.min(3, lies(o, t0 + i * per)) + .6 * Math.min(3, Math.max(lies(tief, t0 + i * per), lies(tief, t0 + i * per + 1))); return s; };
  const VERSATZ = .1, fest = festesTempo(o, m, bpm); let r;   // Versatz: so viele Schritte nach dem Anschlag steigt die Kurve im Mittel
  if (fest) {
    const per = 60 * TAKTHZ / fest.bpm, roh = -fest.phase / (2 * Math.PI) * per / fest.h; let bs = -1, t0 = 0;
    // die Lage im Schlag suchen: dort, wo die meisten Anschläge und Tiefen sitzen (beim Shuffle verschieben die kurzen Noten sonst die Mitte)
    for (let d = 0; d < per; d += .5) { const v = summe(roh + d, per); if (v > bs) { bs = v; t0 = roh + d; } } for (let c = t0, dt = -4; dt <= 4; dt++) { const v = summe(c + dt * .125, per); if (v > bs) { bs = v; t0 = c + dt * .125; } }
    t0 -= Math.floor(t0 / per + 1e-6) * per; r = { t0: (t0 + VERSATZ) / TAKTHZ, per: per / TAKTHZ };
  } else {
    // gespielt ohne Klick: Raster folgt der Band, leicht geglättet
    // bester Weg durch den Song: Schläge auf Anschlägen, Abstände nahe am Tempo
    const P = 60 * TAKTHZ / bpm, lo = Math.max(1, Math.round(P * .7)), hi = Math.round(P * 1.4), pen = []; for (let t = lo; t <= hi; t++) pen.push(-140 * Math.log(t / P) ** 2);
    const w = new Float32Array(m); for (let i = 0; i < m; i++) w[i] = .25 * (lies(o, i - 2) + lies(o, i + 2)) + .6 * (lies(o, i - 1) + lies(o, i + 1)) + (o[i] || 0) + .5 * tief[i];
    const sc = new Float32Array(m), back = new Int32Array(m).fill(-1); for (let i = 0; i < m; i++) { let b = 0, q = -1; for (let t = lo; t <= hi && t <= i; t++) { const v = sc[i - t] + pen[t - lo]; if (v > b) { b = v; q = i - t; } } sc[i] = w[i] + b; back[i] = q; }
    let e = m - 1; for (let i = Math.max(0, m - Math.round(P * 1.5)); i < m; i++) if (sc[i] > sc[e]) e = i; const z = []; for (let i = e; i >= 0; i = back[i]) { z.push(i); if (back[i] < 0) break; } z.reverse(); if (z.length < 8) return null;
    const t = z.map(i => { let s = 0, q = 0; for (let k = -4; k <= 4; k++) { const v = lies(o, i + k) ** 2; s += v; q += v * (i + k); } return s > .3 ? q / s : i; });
    const g = t.map((v, i) => { let s = 0, q = 0; for (let k = -3; k <= 3; k++) if (t[i + k] !== undefined && t[i - k] !== undefined) { const w = 4 - Math.abs(k); s += w; q += w * t[i + k]; } return q / s; }); r = { schlaege: g.map(v => Math.round((v + VERSATZ) / TAKTHZ * 1000) / 1000) }; const d = g.slice(1).map((v, i) => v - g[i]).sort((x, y) => x - y); r.per = d[d.length >> 1] / TAKTHZ;
  }
  r.takt = 4; r.eins = findEins(r, andere || list, sr, tief, o); r.bpm = 60 / r.per; if (Math.abs(r.bpm - Math.round(r.bpm)) < .02) r.bpm = Math.round(r.bpm); return r;
}

// Zeit des i-ten Schlags und umgekehrt, auch vor dem ersten und nach dem letzten
function schlagZeit(r, i) { const s = r.schlaege; if (!s) return r.t0 + i * r.per; if (i < 0) return s[0] + i * (s[Math.min(8, s.length - 1)] - s[0]) / Math.min(8, s.length - 1); const n = s.length - 1; if (i > n) return s[n] + (i - n) * (s[n] - s[Math.max(0, n - 8)]) / Math.min(8, n); const a = Math.floor(i), f = i - a; return f ? s[a] * (1 - f) + s[a + 1] * f : s[a]; }
function schlagIndex(r, t) { const s = r.schlaege; if (!s) return (t - r.t0) / r.per; const n = s.length - 1; if (t <= s[0]) return (t - s[0]) / (schlagZeit(r, 0) - schlagZeit(r, -1)); if (t >= s[n]) return n + (t - s[n]) / (schlagZeit(r, n + 1) - s[n]); let a = 0, b = n; while (b - a > 1) { const c = (a + b) >> 1; if (s[c] <= t) a = c; else b = c; } return a + (t - s[a]) / (s[b] - s[a]); }
const imTakt = (r, i) => (((i - r.eins) % r.takt) + r.takt) % r.takt;                       // 0 = die Eins
const taktNr = (r, t) => { const i = Math.floor(schlagIndex(r, t) + .02), e = ersteEins(r); return { nr: Math.floor((i - e) / r.takt) + 1, schlag: imTakt(r, i) + 1 }; };
const ersteEins = r => { let e = r.eins; while (schlagZeit(r, e - r.takt) > -.05) e -= r.takt; while (schlagZeit(r, e) < -.05) e += r.takt; return e; };     // Takt 1 beginnt mit der ersten Eins im Song
const naheEins = (r, t) => { const x = (schlagIndex(r, t) - r.eins) / r.takt; return Math.max(0, schlagZeit(r, r.eins + Math.round(x) * r.takt)); };
const naherSchlag = (r, t) => Math.max(0, schlagZeit(r, Math.round(schlagIndex(r, t))));

// Eins raten: dort wechselt meist die Harmonie, und Bass und Bassdrum setzen ein
function findEins(r, list, sr, tief, o) {
  const N = 2048, dec = Math.max(1, Math.round(sr / 6000)), fs = sr / dec, i0 = Math.ceil(schlagIndex(r, .05)), i1 = Math.min(i0 + 640, Math.floor(schlagIndex(r, list[0].l.length / sr - 1))), re = new Float64Array(N), im = new Float64Array(N), p = [0, 0, 0, 0]; let alt = null; const w = [0, 0, 0, 0], tf = [0, 0, 0, 0], c = [0, 0, 0, 0];
  for (let i = i0; i < i1; i++) {
    const a = Math.round((schlagZeit(r, i) + .02) * sr), ch = new Float64Array(12); for (let k = 0; k < N; k++) { let s = 0; const j = a + k * dec; for (const d of list) s += d.l[j] || 0; re[k] = s * (.5 - .5 * Math.cos(2 * Math.PI * k / N)); im[k] = 0; } fft(re, im);
    for (let k = Math.ceil(55 * N / fs); k < 900 * N / fs; k++) { const q = Math.round(69 + 12 * Math.log2(k * fs / N / 440)); ch[((q % 12) + 12) % 12] += Math.sqrt(Math.hypot(re[k], im[k])); } let nn = 0, mm = 0; for (const v of ch) mm += v / 12; for (let k = 0; k < 12; k++) { ch[k] -= mm; nn += ch[k] ** 2; } nn = Math.sqrt(nn) || 1; for (let k = 0; k < 12; k++) ch[k] /= nn;
    const q = ((i % 4) + 4) % 4; if (alt) { let s = 0; for (let k = 0; k < 12; k++) s += ch[k] * alt[k]; w[q] += 1 - s; } alt = ch; const f = schlagZeit(r, i) * TAKTHZ; tf[q] += Math.max(lies(tief, f - 1), lies(tief, f), lies(tief, f + 1), lies(tief, f + 2)); c[q]++;
  }
  const nz = v => { const m = v.map((x, k) => x / Math.max(1, c[k])), a = m.reduce((x, y) => x + y) / 4 || 1; return m.map(x => x / a); }, W = nz(w), T = nz(tf); for (let k = 0; k < 4; k++) p[k] = W[k] * 1.5 + T[k] * .5; return p.indexOf(Math.max(...p));
}

// Tempo halbieren oder verdoppeln, wenn die Suche jeden zweiten Schlag oder die Achtel erwischt hat
function rasterMal(r, f) {
  const n = { ...r, bpm: r.bpm * f, per: r.per / f }; if (r.schlaege) { const s = []; if (f > 1) r.schlaege.forEach((t, i) => { s.push(t); if (r.schlaege[i + 1]) s.push(Math.round((t + r.schlaege[i + 1]) * 500) / 1000); }); else for (let i = r.eins % 2; i < r.schlaege.length; i += 2) s.push(r.schlaege[i]); n.schlaege = s; n.eins = f > 1 ? r.eins * 2 : r.eins >> 1; }
  else { const e = schlagZeit(r, r.eins); n.eins = Math.floor(e / n.per + 1e-6); n.t0 = e - n.eins * n.per; } n.eins %= n.takt; return n;
}
function rasterSchieb(r, d) { return r.schlaege ? { ...r, schlaege: r.schlaege.map(t => Math.round((t + d) * 1000) / 1000) } : { ...r, t0: r.t0 + d }; }
// alle Schläge im Song als Abtastwerte für die Tonmaschine
function rasterListe(r, dauer, sr) { const b = [], hi = []; for (let i = Math.ceil(schlagIndex(r, 0) - .02); ; i++) { const t = schlagZeit(r, i); if (t >= dauer || b.length > 9000) break; b.push(Math.max(0, t) * sr); hi.push(imTakt(r, i) === 0 ? 1 : 0); } return { b: Float64Array.from(b), hi: Uint8Array.from(hi) }; }
// Einzähler: mindestens ein ganzer Takt, beginnt auf der Eins und mündet genau in den Song
function einzaehler(r, pos, rate) { const j = Math.ceil(schlagIndex(r, pos) - .06); let k = j - r.takt; while (imTakt(r, k)) k--; const v = []; for (; k < j; k++) { const s = (pos - schlagZeit(r, k)) / rate; if (s > .02) v.push({ s, hi: imTakt(r, k) === 0, nr: imTakt(r, k) + 1 }); } return v; }
