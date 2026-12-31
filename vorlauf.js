// Jeder MP3-Leser schiebt den Anfang um ein paar Millisekunden, und jeder anders. Darum steht vor der Musik ein kurzes
// Suchzeichen (ein Zirpen von 20 ms). Beim Öffnen wird es gesucht und abgeschnitten: So bleiben alle Spuren genau übereinander.
const VOR = { stille: .1, zirpen: .02, bis: .3 };
function zirpen(sr) { const n = Math.round(VOR.zirpen * sr), o = new Float32Array(n); for (let i = 0; i < n; i++) { const t = i / sr, u = i / n; o[i] = .5 * Math.sin(2 * Math.PI * (1200 * t + (6000 - 1200) * t * t / 2 / VOR.zirpen)) * Math.sin(Math.PI * u) ** 2; } return o; }
function vorlauf(sr) { const o = new Float32Array(Math.round(VOR.bis * sr)); o.set(zirpen(sr), Math.round(VOR.stille * sr)); return o; }
// liefert den ersten Abtastwert der Musik
function musikAb(x, sr) { const z = zirpen(sr), bis = Math.min(x.length - z.length, Math.round((VOR.stille + .16) * sr)); let best = 0, p = -1; for (let i = 0; i < bis; i++) { let s = 0; for (let k = 0; k < z.length; k++) s += x[i + k] * z[k]; if (s > best) { best = s; p = i; } } let e = 0; for (const v of z) e += v * v; return best > e * .3 ? p + Math.round((VOR.bis - VOR.stille) * sr) : 0; }
