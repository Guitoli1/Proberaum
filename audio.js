// Verbindung zwischen Oberfläche und Tonmaschine (engine.js)
const Ton = {
  ctx: null, node: null, dehnen: true, local: null, onreport: null, base: '', queue: [],

  // muss aus einem Fingertipp heraus aufgerufen werden, sonst bleibt das Handy stumm
  async start() {
    if (!this.ctx) {
      // spielt auch, wenn der Stummschalter am iPhone an ist
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
      this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'playback' });
      this.ready = this.connect();
    }
    if (this.ctx.state !== 'running') this.ctx.resume();
    await this.ready;
  },
  async connect() {
    try {
      await this.ctx.audioWorklet.addModule('stretch-wasm.js'); await this.ctx.audioWorklet.addModule('engine.js');
      this.node = new AudioWorkletNode(this.ctx, 'probe', { numberOfInputs: 0, outputChannelCount: [2] });
      await new Promise((ok, no) => { const t = setTimeout(() => no(Error('Zeitüberschreitung')), 8000); this.node.port.onmessage = e => { clearTimeout(t); if (e.data.ready) this.dehnen = e.data.dehnen; e.data.ready ? ok() : no(Error(e.data.error)); }; });
      this.node.port.onmessage = e => this.onreport?.(e.data); this.node.connect(this.ctx.destination);
    } catch (e) {
      // ältere Geräte: dieselbe Maschine auf der Hauptseite
      console.warn('ohne AudioWorklet', e); this.node = null;
      for (const f of ['stretch-wasm.js', 'engine.js']) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = f; s.onload = ok; s.onerror = no; document.head.append(s); });
      let mods = null; try { mods = await Promise.all([StretchModule(), StretchModule()]); mods.forEach(m => m._main()); } catch {} this.dehnen = !!mods; this.local = new Mixer(this.ctx.sampleRate, mods);
      const p = this.ctx.createScriptProcessor(4096, 0, 2); let n = 0; p.onaudioprocess = ev => { const o = ev.outputBuffer; this.local.render(o.getChannelData(0), o.getChannelData(1), o.length); this.onreport?.(mixerReport(this.local)); }; p.connect(this.ctx.destination); this.keep = p;
    }
  },
  send(...m) { if (this.node) this.node.port.postMessage(m, m[0] === 'setStems' ? m[1].flatMap(s => [s.l.buffer, ...(s.r ? [s.r.buffer] : [])]) : []); else if (this.local) mixerRun(this.local, m); },
  get rate() { return this.ctx?.sampleRate || 48000; },

  // Datei lesen und platzsparend ablegen (16 Bit, mono wenn beide Seiten gleich sind)
  async decode(blob) {
    const data = await blob.arrayBuffer(); const b = await new Promise((ok, no) => { const p = this.ctx.decodeAudioData(data, ok, no); p?.catch?.(no); });
    return pack(b.getChannelData(0), b.numberOfChannels > 1 ? b.getChannelData(1) : null);
  },
};

function pack(L, R) {
  const n = L.length, l = new Int16Array(n); let same = true; if (R) for (let i = 0; i < n; i += 97) if (Math.abs(L[i] - R[i]) > 2e-5) { same = false; break; }
  const r = R && !same ? new Int16Array(n) : null, q = v => Math.max(-32768, Math.min(32767, Math.round(v * 32767)));
  for (let i = 0; i < n; i++) l[i] = q(L[i]); if (r) for (let i = 0; i < n; i++) r[i] = q(R[i]); return { l, r };
}

// Umriss für die Spurenansicht
function outline(d, bins = 600) {
  const out = new Uint8Array(bins), n = d.l.length, step = n / bins; let top = 1; const v = new Float32Array(bins);
  for (let i = 0; i < bins; i++) { let e = 0, c = 0; for (let k = Math.floor(i * step); k < (i + 1) * step && k < n; k += 7) { e += d.l[k] * d.l[k]; c++; } v[i] = Math.sqrt(e / Math.max(1, c)); top = Math.max(top, v[i]); }
  for (let i = 0; i < bins; i++) out[i] = Math.round(255 * Math.pow(v[i] / top, 0.6)) * (top > 40 ? 1 : 0); return out;
}

// Tempo schätzen: wie weit liegen die Schläge auseinander
function findTempo(list, sr) {
  const hop = Math.round(sr / 200), n = list[0].l.length, from = Math.max(0, Math.floor(n / 2 - sr * 45)), to = Math.min(n, from + sr * 90), m = Math.floor((to - from) / hop); if (m < 2000) return 0;
  const o = new Float32Array(m); let prev = 0;
  for (let i = 0; i < m; i++) { let e = 0; for (const d of list) { let last = d.l[from + i * hop]; for (let k = 2; k < hop; k += 2) { const x = d.l[from + i * hop + k]; e += (x - last) * (x - last); last = x; } } const l = Math.log(e + 1e4); o[i] = Math.max(0, l - prev); prev = l; }
  o[0] = 0; const mean = o.reduce((a, b) => a + b) / m; for (let i = 0; i < m; i++) o[i] -= mean;
  const ac = lag => { const a = Math.floor(lag), f = lag - a; let s = 0; for (let i = 0; i + a + 1 < m; i++) s += o[i] * (o[i + a] * (1 - f) + o[i + a + 1] * f); return s / (m - a); };
  let best = 0, bpm = 0; for (let b = 62; b < 185; b += 0.5) { const lag = 12000 / b, s = (ac(lag) + 0.7 * ac(lag * 2) + 0.7 * ac(lag * 4)) * Math.exp(-0.5 * (Math.log2(b / 112) / 0.75) ** 2); if (s > best) { best = s; bpm = b; } }
  // genauer über 16 Schläge
  let fine = bpm; best = -1; for (let b = bpm - 1; b <= bpm + 1; b += 0.05) { const s = ac(12000 / b * 16) + ac(12000 / b * 8) + ac(12000 / b * 32); if (s > best) { best = s; fine = b; } } return Math.abs(fine - Math.round(fine)) < 0.35 ? Math.round(fine) : Math.round(fine * 10) / 10;   // meist nach Klick eingespielt, also ganze Zahlen
}

// Tonart schätzen: welche Töne kommen wie oft vor
function findKey(list, sr) {
  const dec = Math.max(1, Math.round(sr / 11025)), N = 8192, fs = sr / dec, n = list[0].l.length, c = new Float64Array(12), re = new Float64Array(N), im = new Float64Array(N);
  for (let f = 0; f < 60; f++) {
    const at = Math.floor((n - N * dec) * (f + 0.5) / 60); if (at < 0) return null; let p = 0;
    for (let i = 0; i < N; i++) { let s = 0; for (const d of list) for (let k = 0; k < dec; k++) s += d.l[at + i * dec + k]; p += s * s; re[i] = s * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)); im[i] = 0; } if (p / N < 1e4) continue;
    fft(re, im); const loc = new Float64Array(12); for (let k = Math.ceil(80 * N / fs); k < 1800 * N / fs; k++) { const m = Math.hypot(re[k], im[k]); if (m > Math.hypot(re[k - 1], im[k - 1]) && m > Math.hypot(re[k + 1], im[k + 1])) { const t = 69 + 12 * Math.log2(k * fs / N / 440), q = Math.round(t); if (Math.abs(t - q) < 0.35) loc[((q % 12) + 12) % 12] += Math.sqrt(m); } }
    const s = loc.reduce((a, b) => a + b); if (s) for (let k = 0; k < 12; k++) c[k] += loc[k] / s;
  }
  const maj = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], min = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]; let best = -2, r = null;
  const corr = (p, k) => { const mc = c.reduce((a, b) => a + b) / 12, mp = p.reduce((a, b) => a + b) / 12; let x = 0, y = 0, z = 0; for (let i = 0; i < 12; i++) { const a = c[(i + k) % 12] - mc, b = p[i] - mp; x += a * b; y += a * a; z += b * b; } return x / Math.sqrt(y * z + 1e-12); };
  for (let k = 0; k < 12; k++) for (const [p, moll] of [[maj, false], [min, true]]) { const s = corr(p, k); if (s > best) { best = s; r = { root: k, moll }; } } return r;
}
function fft(re, im) {
  const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) { const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a); for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let k = 0; k < len / 2; k++) { const u = i + k, v = u + len / 2, xr = re[v] * cr - im[v] * ci, xi = re[v] * ci + im[v] * cr; re[v] = re[u] - xr; im[v] = im[u] - xi; re[u] += xr; im[u] += xi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } } }
}

// Beispielsong: ein eigener Shuffle-Blues in A, wird auf dem Gerät erzeugt
function demoStems(sr) {
  const bpm = 104, beat = 60 / bpm, bars = 24, len = Math.round((bars * 4 * beat + 3) * sr), F = () => [new Float32Array(len), new Float32Array(len)]; let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 1073741823.5 - 1;
  const dr = F(), ba = F(), gi = F(), or = F(), so = F(), add = (o, i, v, p) => { if (i >= 0 && i < len) { o[0][i] += v * Math.min(1, 1 - p); o[1][i] += v * Math.min(1, 1 + p); } };
  const drum = (t, k, g) => { const s = Math.round(t * sr); let ph = 0, lp = 0, hp = 0, a = 0; const n = (k === 'crash' ? 1.6 : k === 'open' ? 0.35 : 0.4) * sr; for (let i = 0; i < n; i++) { const u = i / sr; let v = 0; if (k === 'kick') { ph += (48 + 110 * Math.exp(-u * 45)) / sr; v = Math.sin(6.2832 * ph) * Math.exp(-u * 11) + rnd() * 0.15 * Math.exp(-u * 300); } else { const w = rnd(); lp += (w - lp) * (k === 'snare' ? 0.5 : 0.75); hp += (lp - hp) * (k === 'snare' ? 0.06 : 0.6); a = lp - hp; if (k === 'snare') { ph += 190 / sr; v = a * 0.8 * Math.exp(-u * 16) + Math.sin(6.2832 * ph) * 0.5 * Math.exp(-u * 22); } else v = a * (k === 'crash' ? Math.exp(-u * 3) : k === 'open' ? Math.exp(-u * 12) : Math.exp(-u * 55)); } add(dr, s + i, v * g * 0.55, k === 'kick' || k === 'snare' ? 0 : 0.3); } };
  const pluck = (o, t, midi, dur, g, pan, bright = 0.5, bend = 0) => { const f = 440 * 2 ** ((midi - 69) / 12), P = Math.round(sr / f), d = new Float32Array(P); let lp = 0; for (let r = 0; r < 2; r++) for (let i = 0; i < P; i++) { lp += (rnd() - lp) * bright; d[i] = lp; } let x = 0, last = 0; const s = Math.round(t * sr), n = dur * sr; for (let i = 0; i < n; i++) { const u = i / n, fr = bend ? 2 ** (bend * Math.min(1, Math.max(0, (i / sr - 0.08) / 0.12)) / 12) : 1, k = Math.floor(x) % P, v = d[k]; d[k] = 0.996 * (0.5 * v + 0.5 * last); last = v; x += fr; add(o, s + i, v * g * Math.min(1, i / 60) * Math.min(1, (1 - u) * 12), pan); } };
  const organ = (t, notes, dur, g) => { const s = Math.round(t * sr), n = dur * sr; for (const m of notes) { const f = 440 * 2 ** ((m - 69) / 12); for (let i = 0; i < n; i++) { const u = i / sr, e = Math.min(1, u * 60) * Math.min(1, (dur - u) * 40), l = 0.12 * Math.sin(6.2832 * 6.2 * u), w = 6.2832 * f * u + l; const v = (Math.sin(w) + 0.7 * Math.sin(2 * w) + 0.45 * Math.sin(3 * w) + 0.2 * Math.sin(4 * w)) * e * g; add(or, s + i, v, 0.25 * Math.sin(6.2832 * 0.9 * u) - 0.2); } } };
  const form = [0, 0, 0, 0, 5, 5, 0, 0, 7, 5, 0, 7], lick = [[0, 81, .6, 0], [.67, 79, .3, 0], [1, 76, .9, 0], [2, 74, .5, 2], [2.67, 72, .3, 0], [3, 69, .9, 0]], lick2 = [[0, 76, .3, 0], [.67, 79, .8, 0], [1.67, 81, .3, 0], [2, 79, .6, 2], [3, 76, .3, 0], [3.67, 74, .3, 0]];
  for (let b = 0; b < bars; b++) {
    const t0 = b * 4 * beat, r = form[b % 12], T = q => t0 + (Math.floor(q) + (q % 1 > 0.4 ? 0.667 : 0)) * beat; if (b % 12 === 0) drum(t0, 'crash', .5);
    for (let q = 0; q < 4; q++) { drum(T(q), 'hat', q % 2 ? .7 : .5); drum(T(q + .5), 'hat', .32); if (q % 2) drum(T(q), 'snare', .9); else drum(T(q), 'kick', 1); } if (b % 2) drum(T(2.5), 'kick', .7); if (b % 12 === 11) for (const q of [2.5, 3, 3.5]) drum(T(q), 'snare', .6);
    [0, 4, 7, 9, 10, 9, 7, 4].forEach((n, i) => pluck(ba, T(i / 2), 33 + r + n - (r > 5 ? 12 : 0) + (r > 5 ? 12 : 0), beat * (i % 2 ? .3 : .6), .9, 0, .16));
    for (let i = 0; i < 8; i++) { const top = i % 4 < 2 ? 7 : 9; pluck(gi, T(i / 2), 45 + r, beat * .55, .30, -.55, .45); pluck(gi, T(i / 2) + .004, 45 + r + top, beat * .55, .30, -.55, .45); }
    organ(T(1), [57 + r, 61 + r, 64 + r, 67 + r], beat * .5, .05); organ(T(2.5), [57 + r, 61 + r, 64 + r, 67 + r], beat * .8, .05);
    if (b >= 12 && b % 2 === 0) for (const [q, m, d, bd] of (b % 4 ? lick2 : lick)) pluck(so, t0 + q * beat, m, d * beat, .55, .35, .6, bd);
  }
  pluck(ba, bars * 4 * beat, 33, 2.4, .9, 0, .16); pluck(gi, bars * 4 * beat, 45, 2.4, .3, -.55, .5); pluck(gi, bars * 4 * beat, 52, 2.4, .3, -.55, .5); organ(bars * 4 * beat, [57, 61, 64, 67], 2.2, .05); drum(bars * 4 * beat, 'crash', .5); drum(bars * 4 * beat, 'kick', 1);
  const fin = (o, g) => { for (const c of o) for (let i = 0; i < len; i++) c[i] = Math.tanh(c[i] * g); return pack(o[0], o[1]); };
  return [['Schlagzeug', fin(dr, .9)], ['Bass', fin(ba, .8)], ['Gitarre', fin(gi, 1.2)], ['Orgel', fin(or, 1)], ['Solo-Gitarre', fin(so, .7)]];
}
