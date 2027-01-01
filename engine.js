// Tonmaschine der Proben-App: mischt die Spuren, ändert Tempo und Tonart, springt in Schleifen, zählt ein.
// Läuft im AudioWorklet. Ohne AudioWorklet übernimmt die Hauptseite dieselbe Klasse (siehe audio.js).

// Liest die Spuren einer Gruppe hintereinander weg und springt am Ende der Schleife sauber zurück
class Reader {
  constructor(mixer, wantDrums) { this.m = mixer; this.drums = wantDrums; this.pos = 0; this.gains = []; }
  belongs(s) { return this.drums === null || s.drums === this.drums; }
  jumpGains() { this.gains = this.m.stems.map(s => s.target); }
  // n Abtastwerte ab this.pos nach L/R schreiben
  read(L, R, off, n) {
    L.fill(0, off, off + n); R.fill(0, off, off + n);
    const { a, b, on } = this.m.loop, X = Math.min(this.m.xfade, on ? (b - a) >> 1 : 0);
    while (n > 0) {
      let c = n;
      if (on && this.pos < b) {
        if (this.pos < b - X) { c = Math.min(n, b - X - this.pos); this.mix(L, R, off, c, this.pos, 0, 0, 1, 0); }
        else {
          // Übergang: das Ende blendet aus, der Anlauf zum Schleifenanfang blendet ein
          c = Math.min(n, b - this.pos); const k = this.pos - (b - X), d = 1 / X;
          this.mix(L, R, off, c, this.pos, 1, k * d, -d, 1); this.mix(L, R, off, c, this.pos - (b - a), 0, k * d, d, 1);
        }
        this.pos += c; if (this.pos >= b) this.pos = a;
      } else { this.mix(L, R, off, c, this.pos, 0, 0, 1, 0); this.pos += c; }
      off += c; n -= c;
    }
  }
  // mode 0: volle Lautstärke; 1: mit Blende (Start inv ? 1 - w : w, Schritt dw)
  mix(L, R, off, n, from, inv, w, dw, mode) {
    const st = this.m.stems, step = 1 / (0.02 * this.m.sr);
    for (let i = 0; i < st.length; i++) {
      const s = st[i]; if (!this.belongs(s)) continue;
      let g = this.gains[i] ?? s.target; const t = s.target;
      if (g === 0 && t === 0) continue;
      const l = s.l, r = s.r || s.l, a = Math.max(0, -from), e = Math.min(n, l.length - from);
      let f = inv ? 1 - w : w, peak = 0;
      if (!mode && g === t) for (let k = a; k < e; k++) { const x = l[from + k] * g; L[off + k] += x; R[off + k] += r[from + k] * g; if (!(k & 7)) { const p = x < 0 ? -x : x; if (p > peak) peak = p; } }
      else {
        if (mode && a) f += dw * a;
        for (let k = a; k < e; k++) {
          if (g !== t) g += g < t ? Math.min(step, t - g) : -Math.min(step, g - t);
          const v = mode ? g * f : g, x = l[from + k] * v; L[off + k] += x; R[off + k] += r[from + k] * v; if (mode) f += dw; if (!(k & 7)) { const p = x < 0 ? -x : x; if (p > peak) peak = p; }
        }
        if (e <= a) g = t;
      }
      this.gains[i] = g; if (peak > s.peak) s.peak = peak;
    }
  }
}

// Eine Gruppe (alles mit Tonhöhe oder das Schlagzeug) durch die Zeitdehnung
class Voice {
  constructor(mixer, mod, drums) {
    this.m = mixer; this.mod = mod; this.reader = new Reader(mixer, drums); this.drums = drums; this.acc = 0;
    // Schlagzeug mit kürzeren Blöcken, damit die Schläge knackig bleiben
    if (drums) mod._configure(2, Math.round(0.07 * mixer.sr), Math.round(0.0175 * mixer.sr), true); else mod._configure(2, Math.round(0.12 * mixer.sr), Math.round(0.03 * mixer.sr), true);
    this.inLat = mod._inputLatency(); this.outLat = mod._outputLatency(); this.size = Math.max(4096, this.inLat + this.outLat + 1024);
    this.ptr = mod._setBuffers(2, this.size); this.view(); this.oL = new Float32Array(128); this.oR = new Float32Array(128);
  }
  view() {
    const b = this.mod.HEAP8.buffer; if (this.buf === b) return; this.buf = b; const n = this.size, p = this.ptr;
    this.iL = new Float32Array(b, p, n); this.iR = new Float32Array(b, p + 4 * n, n); this.wL = new Float32Array(b, p + 8 * n, n); this.wR = new Float32Array(b, p + 12 * n, n);
  }
  // so vorbereiten, dass nach D Ausgabewerten genau die Stelle T zu hören ist
  prime(T, D) {
    const rate = this.m.rate, end = Math.round(T - D * rate + this.inLat + this.outLat * rate), n = this.inLat + this.outLat, l = this.m.loop;
    this.mod._reset(); this.acc = 0; this.reader.jumpGains();
    const on = l.on; l.on = false; this.reader.pos = end - n; this.reader.read(this.iL, this.iR, 0, n); l.on = on;
    if (on && T < l.b && this.reader.pos >= l.b) this.reader.pos = l.a + (this.reader.pos - l.a) % (l.b - l.a);
    this.mod._seek(n, rate); this.view();
  }
  render(n) {
    this.mod._setTransposeSemitones(this.drums ? 0 : this.m.semis, 8000 / this.m.sr);
    this.acc += n * this.m.rate; const k = Math.floor(this.acc); this.acc -= k;
    this.reader.read(this.iL, this.iR, 0, k); this.mod._process(k, n); this.view();
    this.oL.set(this.wL.subarray(0, n)); this.oR.set(this.wR.subarray(0, n));
  }
  // welche Stelle im Song gerade zu hören ist
  heard() {
    let p = this.reader.pos + this.acc - this.inLat - this.outLat * this.m.rate; const { a, b, on } = this.m.loop;
    if (on && this.wrapped(p, a)) p += b - a; return p;
  }
  wrapped(p, a) { return p < a && this.m.passed; }
}

class Mixer {
  constructor(sr, mods) {
    this.sr = sr; this.stems = []; this.loop = { a: 0, b: 0, on: false }; this.xfade = Math.round(0.012 * sr); this.rate = 1; this.semis = 0; this.len = 0;
    this.dry = new Reader(this, null); this.voices = mods ? [new Voice(this, mods[0], false), new Voice(this, mods[1], true)] : [];   // ohne Zeitdehnung bleibt das Original
    this.D = Math.ceil(Math.max(128, ...this.voices.map(v => v.outLat)) / 128) * 128;
    this.playing = false; this.mode = 'dry'; this.wet = 0; this.wait = 0; this.priming = 0; this.env = 0; this.envTo = 0; this.master = 1; this.pos = 0; this.clicks = []; this.t = 0; this.click = { t: 1e9, f: 1000, g: 1 }; this.grid = null; this.clickGain = 0;
    this.passed = false; this.passes = 0; this.bL = new Float32Array(128); this.bR = new Float32Array(128); this.after = null; this.limit = 1;
  }
  setStems(list) { for (const s of this.stems || []) for (const x of [s.l, s.r]) try { x?.buffer.transfer?.(0); } catch {} /* alte Spuren sofort freigeben, der Aufräumdienst kommt hier oft zu spät */ this.stems = list.map(s => ({ ...s, target: (s.target ?? 1) / 32768, peak: 0 })); this.len = Math.max(0, ...this.stems.map(s => s.l.length)); this.playing = false; this.env = this.envTo = 0; this.pos = 0; this.loop = { a: 0, b: 0, on: false }; this.passed = false; this.clicks = []; this.grid = null; }
  setGain(i, g) { if (this.stems[i]) this.stems[i].target = g / 32768; }
  setDrums(i, d) { if (this.stems[i] && this.stems[i].drums !== d) { this.stems[i].drums = d; if (this.playing && this.mode === 'wet') this.seek(this.position()); } }
  get wantWet() { return this.voices.length > 0 && (this.rate !== 1 || this.semis !== 0); }
  // Abspielen ab der jetzigen Stelle. vor: Klicks vor dem Start, s = Sekunden bis zum Einsatz
  play({ vor = [] } = {}) {
    if (this.playing || !this.len) return; if (this.pos >= this.len - 100) this.pos = 0;
    let wait = this.wantWet ? this.D + 256 : 256; this.clicks = [];
    if (vor.length) { wait = Math.max(wait, Math.ceil((Math.max(...vor.map(v => v.s)) + 0.05) * this.sr / 128) * 128); this.clicks = vor.map(v => ({ at: wait - v.s * this.sr, hi: v.hi, g: 1 })).sort((x, y) => x.at - y.at); }
    this.playing = true; this.halt = false; this.after = null; this.begin(this.pos, wait);
  }
  // Klick durch den Song: Stellen der Schläge in Abtastwerten, hi = die Eins
  setGrid(b, hi) { this.grid = b && b.length ? { b, hi } : null; }
  setClick(g) { this.clickGain = g; }
  klicke(von, bis, ab) { const { b, hi } = this.grid; let l = 0, h = b.length; while (l < h) { const m = (l + h) >> 1; if (b[m] < von) l = m + 1; else h = m; } for (; l < b.length && b[l] < bis; l++) this.clicks.push({ at: this.t + ab + (b[l] - von) / this.rate, hi: hi[l], g: this.clickGain }); }
  takte(p0, p1, n) {
    if (!this.grid || !(this.clickGain > 0)) return; const { a, b, on } = this.loop, soll = n * this.rate;
    if (on && p1 < p0 && p0 <= b) { this.klicke(p0, b, 0); this.klicke(a, p1, (b - p0) / this.rate); } else this.klicke(p0, Math.abs(p1 - p0 - soll) < 4 ? p1 : p0 + soll, 0);
  }
  begin(T, wait) {
    // zwei Blöcke früher anfangen und einblenden, damit ein Schlag genau an der Startstelle voll da ist
    if (T > 0 && wait >= 256 && (!this.wantWet || wait >= this.D + 256)) { T = Math.max(0, T - 256 * this.rate); wait -= 256; }
    this.t = 0; this.wait = wait; this.passed = false; this.env = T > 0 ? 0 : 1; this.envTo = 1; this.priming = 0;
    this.mode = this.wantWet ? 'wet' : 'dry'; this.wet = this.mode === 'wet' ? 1 : 0; this.dry.pos = Math.round(T); this.dry.jumpGains(); this.pos = T;
  }
  pause() { if (!this.playing) return; if (this.wait > 0) { this.playing = false; this.clicks = []; this.wait = 0; return; } this.envTo = 0; this.halt = true; this.after = () => { this.halt = false; this.pos = this.position(); this.playing = false; }; }
  // springen; während des Spielens kurz aus- und wieder einblenden
  seek(p) { p = Math.max(0, Math.min(this.len, p)); if (!this.playing) { this.pos = p; return; } if (this.wait > 0) { this.pos = p; this.playing = false; this.clicks = []; this.wait = 0; this.play(); return; } this.envTo = 0; if (this.halt) { this.after = () => { this.halt = false; this.pos = p; this.playing = false; }; return; } this.after = () => this.begin(p, this.wantWet ? this.D + 256 : 256); }
  setLoop(a, b, on) {
    const p = this.position(), alt = this.loop, v0 = this.voices[0], lief = this.playing && this.wait <= 0;
    // läuft die Zeitdehnung gerade schon wieder am alten Anfang, während noch das Ende zu hören ist?
    const vor = lief && this.mode === 'wet' && alt.on && this.passed && p - (v0.reader.pos + v0.acc - v0.inLat - v0.outLat * this.rate) > 1;
    this.loop = { a: Math.round(a), b: Math.round(b), on: on && b - a > this.sr * 0.2 }; const l = this.loop; if (!vor) this.passed = false;
    if (!l.on) { if (vor) this.seek(p); return; }
    if (!this.playing) { if (p < l.a || p >= l.b) this.pos = l.a; return; }
    if (p < l.a - 0.05 * this.sr || p >= l.b) return this.seek(l.a);
    // die Zeitdehnung liest ein Stück voraus: Ist sie schon hinter dem neuen Ende, hier neu ansetzen, sonst liefe der Song weiter
    if (lief && ((vor && (l.a !== alt.a || l.b !== alt.b)) || (this.mode !== 'dry' && this.voices.some(v => v.reader.pos >= l.b)))) this.seek(Math.max(p, l.a));
  }
  setSpeed(rate, semis) { if (this.voices.length) { this.rate = rate; this.semis = semis; } }
  position() { return !this.playing || this.wait > 0 ? this.pos : this.mode === 'wet' ? this.voices[0].heard() : this.dry.pos; }

  render(L, R, n) { for (let o = 0; o < n; o += 128) this.block(L, R, o, Math.min(128, n - o)); }
  block(L, R, o, n) {
    for (let i = 0; i < n; i++) L[o + i] = R[o + i] = 0;
    if (this.playing) {
      if (this.wait > 0) {
        // warten: Einzähler klickt, die Zeitdehnung läuft sich warm
        if (this.mode === 'wet' && this.wait <= this.D) { if (this.wait === this.D) for (const v of this.voices) v.prime(this.pos, this.D); for (const v of this.voices) v.render(n); }
        this.wait -= n; if (this.wait <= 0) this.wait = 0;
      } else this.song(L, R, o, n);
    }
    this.clickInto(L, R, o, n); this.t += n;
    // Sicherheitsbremse: mehrere volle Spuren zusammen dürfen nicht zerren
    let pk = 0; for (let i = 0; i < n; i++) { L[o + i] *= this.master; R[o + i] *= this.master; pk = Math.max(pk, Math.abs(L[o + i]), Math.abs(R[o + i])); }
    const want = pk > 0.97 ? 0.97 / pk : 1, from = this.limit; this.limit = want < this.limit ? want : Math.min(want, this.limit + n / this.sr * 0.8);
    if (from < 1 || this.limit < 1) for (let i = 0; i < n; i++) { const g = want < from ? this.limit : from + (this.limit - from) * i / n; L[o + i] *= g; R[o + i] *= g; }
  }
  song(L, R, o, n) {
    const before = this.position(), bL = this.bL, bR = this.bR, V = this.voices;
    // Wechsel zwischen unverändert und gedehnt: erst warm laufen lassen, dann überblenden
    if (this.mode === 'dry' && this.wantWet) { this.mode = 'warm'; this.priming = this.D; let T = this.dry.pos + this.D; const l = this.loop; if (l.on && this.dry.pos < l.b && T >= l.b) T -= l.b - l.a; for (const v of V) v.prime(T, this.D); }
    else if (this.mode === 'warm' && !this.wantWet) this.mode = 'dry';
    else if (this.mode === 'wet' && !this.wantWet) { this.dry.pos = Math.round(V[0].heard()); this.dry.jumpGains(); this.mode = 'dry'; }
    const useDry = this.mode !== 'wet' || this.wet < 1, useWet = this.mode !== 'dry' || this.wet > 0;
    if (useDry) this.dry.read(bL, bR, 0, n); if (useWet) for (const v of V) v.render(n);
    if (this.mode === 'warm') { this.priming -= n; if (this.priming < 0) this.mode = 'wet'; }
    const dw = (this.mode === 'wet' ? 1 : -1) / (0.02 * this.sr), de = (this.envTo ? 1 : -1) / (0.008 * this.sr);
    for (let i = 0; i < n; i++) {
      this.wet = Math.max(0, Math.min(1, this.wet + dw)); this.env = Math.max(0, Math.min(1, this.env + de)); const w = this.wet, e = this.env;
      let l = 0, r = 0; if (useDry) { l = bL[i] * (1 - w); r = bR[i] * (1 - w); } if (useWet && w > 0) { l += (V[0].oL[i] + V[1].oL[i]) * w; r += (V[0].oR[i] + V[1].oR[i]) * w; }
      L[o + i] = l * e; R[o + i] = r * e;
    }
    const rp = this.mode === 'wet' ? V[0].reader.pos : this.dry.pos;
    if (this.loop.on && this.lastRead > rp + (this.loop.b - this.loop.a) * 0.4) { this.passed = true; this.passes++; } this.lastRead = rp;
    const now = this.position(); if (this.envTo) this.takte(before, now, n);
    if (this.env === 0 && this.envTo === 0 && this.after) { const f = this.after; this.after = null; f(); }
    else if (!this.loop.on && now >= this.len && before < this.len + 1e9) { this.playing = false; this.pos = 0; this.ended = true; }
  }
  clickInto(L, R, o, n) {
    const c = this.click, sr = this.sr;
    for (let i = 0; i < n; i++) {
      if (this.clicks.length && this.t + i >= this.clicks[0].at) { const k = this.clicks.shift(); c.t = 0; c.f = k.hi ? 1760 : 1175; c.g = k.g; }
      if (c.t < 0.06) { const v = 0.4 * c.g * Math.exp(-c.t * 70) * Math.sin(6.283185 * c.f * c.t); L[o + i] += v; R[o + i] += v; c.t += 1 / sr; }
    }
  }
}
globalThis.Mixer = Mixer;

if (typeof AudioWorkletProcessor === 'function' && typeof registerProcessor === 'function') {
  registerProcessor('probe', class extends AudioWorkletProcessor {
    constructor() {
      super(); const queue = []; this.port.onmessage = e => queue.push(e.data); this.n = 0;
      const los = m => { this.mixer = new Mixer(sampleRate, m); this.port.onmessage = e => run(this.mixer, e.data); queue.forEach(d => run(this.mixer, d)); this.port.postMessage({ ready: true, dehnen: !!m }); };
      Promise.resolve().then(() => Promise.all([StretchModule(), StretchModule()])).then(m => { m.forEach(x => x._main()); return m; }).catch(() => null).then(los).catch(e => this.port.postMessage({ error: String(e) }));
    }
    process(_, out) {
      const m = this.mixer; if (!m || !out[0].length) return true; const L = out[0][0], R = out[0][1] || out[0][0]; m.render(L, R, L.length);
      if ((this.n += L.length) >= sampleRate / 25) { this.n = 0; this.port.postMessage(report(m)); }
      return true;
    }
  });
}
function run(m, d) { m[d[0]](...d.slice(1)); }
function report(m) { const r = { pos: m.position() / m.sr, playing: m.playing, wait: m.wait / m.sr, passes: m.passes, peaks: m.stems.map(s => s.peak), ended: !!m.ended }; m.stems.forEach(s => s.peak = 0); m.ended = false; return r; }
globalThis.mixerRun = run; globalThis.mixerReport = report;
