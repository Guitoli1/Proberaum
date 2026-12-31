// Nebenarbeiter: macht aus einer Spur ein MP3, damit Songpakete klein bleiben
importScripts('mp3-encoder.js');
let bereit; self.onmessage = async e => {
  try {
    const { l, r, sr } = e.data; bereit ||= fetch('mp3.wasm').then(x => x.arrayBuffer()).then(w => WasmMediaEncoder.createEncoder('audio/mpeg', w)); const enc = await bereit;
    enc.configure({ sampleRate: sr, channels: r ? 2 : 1, bitrate: r ? 192 : 112 }); const teile = [], B = 1152 * 60, v = new Int16Array(0), a = new Float32Array(B), b = new Float32Array(B); let n = 0;
    const kopf = vorlauf(sr), ges = kopf.length + l.length + 2304, wert = (q, i) => i < kopf.length ? kopf[i] : (q[i - kopf.length] || 0) / 32768;
    for (let p = 0; p < ges; p += B) { const c = Math.min(B, ges - p); for (let i = 0; i < c; i++) a[i] = wert(l, p + i); if (r) for (let i = 0; i < c; i++) b[i] = wert(r, p + i); const x = enc.encode(r ? [a.subarray(0, c), b.subarray(0, c)] : [a.subarray(0, c)]); if (x.length) { teile.push(x.slice()); n += x.length; } if (!((p / B) % 8)) postMessage({ anteil: p / ges }); }
    const z = enc.finalize(); teile.push(z.slice()); postMessage({ fertig: new Blob(teile, { type: 'audio/mpeg' }) });
  } catch (err) { postMessage({ fehler: String(err) }); }
};
importScripts('vorlauf.js');
