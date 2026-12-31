// Akkorde und Text: Blatt lesen, Zeiten zuordnen, Akkorde mit der Tonart mitnehmen
const AKKORD = /^(\(?)([A-Ha-h])(is|es|s(?!us)|#|b|♯|♭)?((?:maj|min|mi|ma|dim|aug|sus|add|7alt|omit|no|dur|moll|m|M|j|°|o|ø|Δ|\+|-|\/\d+|\d|#|b|\(|\)|,)*?)(?:\/([A-Ha-h])(is|es|s|#|b|♯|♭)?)?(\)?[,;]?)$/;
const HALTEN = /^(%|\/|\.|·|-|–|—)$/, PAUSE = /^(n\.?c\.?|kein|pause|tacet|break|stop|stopp)$/i;
const TEILNAME = /^(intro|strophe|vers|verse|refrain|chorus|kehrreim|bridge|brücke|solo|outro|ende|ending|schluss|coda|hook|break|riff|zwischenspiel|zwischenteil|interlude|instrumental|vorspiel|nachspiel|pre-?chorus|pre-?refrain|post-?chorus|teil|part|thema|turnaround|gitarrensolo|orgelsolo|basssolo|saxsolo|bläser)\b/i;
const istAkkord = (w, klein) => { const m = AKKORD.exec(w); return !!m && (klein || /[A-H]/.test(m[2])); };
const HALB = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9 }, VORZ = { is: 1, '#': 1, '♯': 1, es: -1, s: -1, b: -1, '♭': -1 };
const grundname = n => n.toLowerCase().replace(/[[\]:]/g, '').replace(/\b(x\s*\d+|\d+\s*x)\b/g, '').replace(/[\s.\-–]*(\d+|[ivx]+)\s*$/, '').trim(), ganzname = n => n.toLowerCase().replace(/[[\]:]/g, '').replace(/\(?\b(x\s*\d+|\d+\s*x)\b\)?/g, '').replace(/\s+/g, ' ').trim();
const wieOft = s => { const m = /(?:^|[\s(])(?:x\s*(\d{1,2})|(\d{1,2})\s*x)\b/i.exec(s); return m ? Math.max(1, Math.min(16, +(m[1] || m[2]))) : 1; };

// ---------------------------------------------------------------- Schreibweise und Transponieren
// H und B heißen deutsch anders als englisch. Steht irgendwo ein H, ist es deutsch, bei Bb englisch, sonst entscheidet die Tonart.
function schreibweise(akk, key) {
  const m = akk.map(a => AKKORD.exec(a)).filter(Boolean), roots = m.flatMap(x => [[x[2].toUpperCase(), x[3]], x[5] ? [x[5].toUpperCase(), x[6]] : null]).filter(Boolean), wort = roots.some(([, v]) => /^(is|es|s)$/.test(v || '')); let de = true;
  if (roots.some(([r]) => r === 'H')) de = true; else if (roots.some(([r, v]) => r === 'B' && v)) de = false;
  else if (roots.some(([r]) => r === 'B') && key && !wort) { const skala = (key.moll ? [0, 2, 3, 5, 7, 8, 10, 11] : [0, 2, 4, 5, 7, 9, 11]).map(x => (x + key.root) % 12); de = skala.includes(10) || !skala.includes(11); }
  return { de, wort };
}
function halbton(r, v, de) { r = r.toUpperCase(); if (r === 'H') return (11 + (VORZ[v] || 0) + 12) % 12; if (r === 'B') return v ? (v === '#' || v === 'is' || v === '♯' ? 0 : 10) : de ? 10 : 11; return (HALB[r] + (VORZ[v] || 0) + 12) % 12; }
function tonname(p, art, be) {
  p = ((p % 12) + 12) % 12; if (p === 10) return art.de ? (be ? 'B' : art.wort ? 'Ais' : 'A#') : be ? 'Bb' : 'A#'; if (p === 11) return art.de ? 'H' : 'B';
  const weiss = { 0: 'C', 2: 'D', 4: 'E', 5: 'F', 7: 'G', 9: 'A' }[p]; if (weiss) return weiss;
  const kreuz = { 1: 'C', 3: 'D', 6: 'F', 8: 'G' }[p], b = { 1: 'D', 3: 'E', 6: 'G', 8: 'A' }[p]; return be ? b + (art.wort ? (b === 'E' || b === 'A' ? 's' : 'es') : 'b') : kreuz + (art.wort ? 'is' : '#');
}
// Be-Tonarten bekommen b, Kreuz-Tonarten #. Ohne bekannte Tonart das Übliche: C#, Eb, F#, Ab, B
function versetzt(w, semis, art, key) {
  const m = semis ? AKKORD.exec(w) : null; if (!m) return w; const ziel = key ? (((key.root + semis + (key.moll ? 3 : 0)) % 12) + 12) % 12 : -1, be = p => ziel < 0 ? [3, 8, 10].includes(p) : [5, 10, 3, 8, 1].includes(ziel) || (ziel === 6 && key.moll) || (ziel === 0 && p === 10);
  const neu = (r, v) => { const p = (((halbton(r, v, art.de) + semis) % 12) + 12) % 12, n = tonname(p, art, be(p)); return r === r.toLowerCase() ? n[0].toLowerCase() + n.slice(1) : n; };
  return m[1] + neu(m[2], m[3]) + m[4] + (m[5] ? '/' + neu(m[5], m[6]) : '') + m[7];
}

// ---------------------------------------------------------------- Blatt lesen
// Zeilenarten: leer, kopf (Überschrift), takte (mit Taktstrichen), text (auch mit Akkorden darüber oder in eckigen Klammern)
function lies_takte(s) {
  const mal = Math.max(wieOft(s.replace(/^.*\|/, ' ')), /:\s*\|/.test(s) ? 2 : 1); let r = s.replace(/\(?\s*\b(?:x\s*\d{1,2}|\d{1,2}\s*x)\b\s*\)?\s*$/i, '').replace(/\|\s*:/g, '|').replace(/:\s*\|/g, '|').replace(/‖/g, '|').replace(/\|{2,}/g, '|').trim();
  const zellen = r.replace(/^\|/, '').replace(/\|$/, '').split('|').map(z => z.trim().split(/\s+/).filter(Boolean)); return { art: 'takte', zellen, mal };
}
function akkordzeile(s) { const w = s.trim().split(/\s+/).filter(Boolean); return w.length > 0 && w.every(x => istAkkord(x) || HALTEN.test(x) || PAUSE.test(x) || /^(x\d+|\d+x|\(x?\d+x?\))$/i.test(x)) && w.some(x => istAkkord(x)); }
// Akkordzeile über einer Textzeile: jeder Akkord gehört über die Silbe, die darunter steht
function mitAkkorden(oben, unten) { const seg = []; let von = 0, akk = ''; for (const m of oben.matchAll(/\S+/g)) { if (m.index > von || akk) seg.push([akk, unten.slice(von, m.index)]); akk = m[0]; von = m.index; } seg.push([akk, unten.slice(von)]); return seg.filter(([a, t]) => a || t); }
function inKlammern(s) { const seg = []; let von = 0, akk = ''; for (const m of s.matchAll(/\[([^\]\s]{1,12})\]/g)) { if (!istAkkord(m[1])) continue; if (m.index > von || akk) seg.push([akk, s.slice(von, m.index)]); akk = m[1]; von = m.index + m[0].length; } seg.push([akk, s.slice(von)]); return seg.filter(([a, t]) => a || t); }
function zerlege(text, stellen = []) {
  const roh = (text || '').replace(/\t/g, '    ').replace(/\r/g, '').split('\n'), namen = new Set(stellen.map(m => grundname(m.name))), Z = [];
  const kopf = s => { const t = s.trim(), k = /^\[(.+)\]$/.exec(t); if (k) return istAkkord(k[1]) ? null : k[1]; if (/\|/.test(t) || t.length > 34) return null; if (/^[^.,!?]{2,30}:$/.test(t)) return t.slice(0, -1); const g = grundname(t); return (TEILNAME.test(g) && t.split(/\s+/).length <= 4 && !/[,!?]/.test(t)) || namen.has(g) ? t : null; };
  for (let i = 0; i < roh.length; i++) {
    const s = roh[i]; if (!s.trim()) { Z.push({ art: 'leer', i }); continue; }
    let k = kopf(s), rest = null; if (!k && (rest = /^\s*\[?([^|:\]]{2,28})\]?\s*:\s*([^:|].*\|.*)$/.exec(s))) { Z.push({ art: 'kopf', i, name: rest[1].trim(), mal: 1 }); Z.push({ ...lies_takte(rest[2]), i }); continue; }
    if (k && !akkordzeile(s)) { Z.push({ art: 'kopf', i, name: k.trim(), mal: wieOft(k) }); continue; }
    if (s.includes('|')) { const z = lies_takte(s), w = z.zellen.flat(); if (w.filter(x => istAkkord(x, true) || HALTEN.test(x) || PAUSE.test(x)).length >= w.length / 2) { Z.push({ ...z, i }); continue; } }
    if (akkordzeile(s)) { const n = roh[i + 1]; if (n?.trim() && !n.includes('|') && !akkordzeile(n) && !kopf(n)) { Z.push({ art: 'text', i, seg: mitAkkorden(s, n), roh: n.trim() }); i++; } else Z.push({ art: 'text', i, seg: s.trim().split(/\s+/).map(a => [a, '  ']), roh: s.trim(), nurAkkorde: true }); continue; }
    if (/\[[A-H][^\]\s]{0,11}\]/.test(s)) { Z.push({ art: 'text', i, seg: inKlammern(s.trimEnd()), roh: s.trim() }); continue; }
    Z.push({ art: 'text', i, seg: [['', s.trimEnd()]], roh: s.trim() });
  }
  // Teile und Blöcke: ein Block ist eine Gruppe Taktzeilen mit dem Text, der direkt darunter steht
  const teile = []; let teil = null, block = null; const neuerTeil = (name, mal) => { teil = { name, mal, bloecke: [] }; teile.push(teil); block = null; };
  Z.forEach((z, n) => { z.n = n; z.roh ??= roh[z.i].trim(); if (z.art === 'kopf') return neuerTeil(z.name, z.mal); if (z.art === 'leer') return; if (!teil) neuerTeil('', 1); if (!block || (z.art === 'takte' && block.text.length)) { block = { takte: [], text: [] }; teil.bloecke.push(block); } block[z.art === 'takte' ? 'takte' : 'text'].push(n); });
  // gehaltene Akkorde auflösen: % und / übernehmen den letzten
  let zuletzt = ''; for (const z of Z) if (z.art === 'takte') z.klang = z.zellen.map(w => { const t = w.length ? w : ['%']; return t.map(x => { if (istAkkord(x, true)) zuletzt = x; else if (!HALTEN.test(x)) zuletzt = PAUSE.test(x) ? '–' : zuletzt; return zuletzt; }); }); else if (z.art === 'kopf') zuletzt = '';
  return { zeilen: Z, teile: teile.filter(t => t.bloecke.length), akkorde: Z.flatMap(z => z.art === 'takte' ? z.zellen.flat() : z.seg ? z.seg.map(s => s[0]) : []).filter(a => a && istAkkord(a, true)) };
}
// diese Zeilen tippt man an: Text, und wo keiner steht, die Taktzeilen
const tippbar = B => B.teile.flatMap(t => t.bloecke.flatMap(b => b.text.length ? b.text : b.takte)).sort((a, b) => a - b);

// ---------------------------------------------------------------- Zeiten
// Ergebnis: takte [{t, e, n, k, klang}] (n = Zeile, k = Takt darin) und zeilen [{t, e, n}], beide nach Zeit geordnet
function ablauf(B, song) {
  const R = song.raster, dur = song.dur, takte = [], zeilen = [], marken = [...song.markers].filter(m => m.t < dur - .5).sort((a, b) => a.t - b.t); let art = null;
  const naher = t => R.eins + Math.round((schlagIndex(R, t) - R.eins) / R.takt) * R.takt, zeit = i => Math.max(0, schlagZeit(R, i)), anzahl = (a, e) => Math.max(1, Math.round((schlagIndex(R, e) - schlagIndex(R, a)) / R.takt));
  const folge = b => b.takte.flatMap(n => Array.from({ length: B.zeilen[n].mal }, () => B.zeilen[n].zellen.map((_, k) => ({ n, k }))).flat()), summe = t => t.bloecke.reduce((s, b) => s + folge(b).length, 0);
  // Takte ab Schlag i hintereinander, höchstens bis zur Zeit e
  const laufe = (liste, i, e) => { for (const x of liste) { const t = zeit(i), q = zeit(i + R.takt); if (t > e - (q - t) * .4 || t >= dur) return null; takte.push({ t, e: Math.min(q, dur), ...x, klang: B.zeilen[x.n].klang[x.k] }); i += R.takt; } return i; };
  const verteile = (liste, a, e) => { if (!liste.length) return; const N = R ? anzahl(a, e) : 0, i0 = R ? naher(a) : 0, m = liste.length, wo = j => j >= m ? e : R && N >= m ? Math.max(a, zeit(i0 + Math.floor(j * N / m) * R.takt)) : a + (e - a) * j / m; liste.forEach((n, j) => zeilen.push({ t: j ? wo(j) : a, e: wo(j + 1), n })); };
  // ein Teil von a bis e, so oft, bis die Zeit voll ist
  const spiele = (teil, a, e) => {
    const N = summe(teil); if (!N) { verteile(teil.bloecke.flatMap(b => b.text), a, e); return 'verteilt'; } if (!R) return null;
    const einer = teil.bloecke.length === 1; if (einer) verteile(teil.bloecke[0].text, a, e); let i = naher(a);
    for (let runde = 0; runde < 200 && i != null; runde++) for (const b of teil.bloecke) { const f = folge(b), i0 = i; if (!f.length) continue; i = laufe(f, i, e); if (!einer && b.text.length) { const bis = i == null ? e : zeit(i); if (bis > zeit(i0) + .1) verteile(b.text, zeit(i0), Math.min(bis, e)); } if (i == null) break; }
    return teil.bloecke.some(b => b.text.length) ? 'verteilt' : 'takte';
  };
  const lauf = passend(B, song.zeiten);
  if (lauf.length) {
    art = 'getippt'; const block = n => B.teile.flatMap(t => t.bloecke).find(b => b.text.includes(n) || b.takte.includes(n));
    lauf.forEach((x, q) => { const e = lauf[q + 1]?.t ?? dur, b = block(x.n), j = b.text.indexOf(x.n); if (j >= 0) zeilen.push({ t: x.t, e, n: x.n }); if (R && b.takte.length) { let f = j >= 0 ? folge(b) : folge({ takte: [x.n] }); if (!f.length) return; if (j > 0) { const v = Math.floor(j * f.length / b.text.length); f = [...f.slice(v), ...f.slice(0, v)]; } let i = naher(x.t); for (let r = 0; r < 100 && i != null; r++) i = laufe(f, i, e); } });
  } else if (B.teile.length) {
    const benannt = B.teile.some(t => t.name), alleTakte = B.teile.every(t => summe(t)); let passt = 0;
    if (benannt && marken.length) {
      const zaehl = {}; marken.forEach((m, q) => { const g = grundname(m.name), e = marken[q + 1]?.t ?? dur, gleich = B.teile.filter(t => t.name && grundname(t.name) === g); zaehl[g] = (zaehl[g] ?? -1) + 1; const t = B.teile.find(t => t.name && ganzname(t.name) === ganzname(m.name) && gleich.length > 1 && /\d/.test(m.name)) || gleich[Math.min(zaehl[g], gleich.length - 1)]; if (t) { passt++; const a = spiele(t, m.t, e); if (a) art = art === 'verteilt' || a === 'verteilt' ? 'verteilt' : 'takte'; } });
    }
    if (!passt && R && alleTakte) {
      art = 'takte'; const e0 = R.eins + Math.round((ersteEins(R) - R.eins) / R.takt) * R.takt, N = B.teile.reduce((s, t) => s + summe(t) * t.mal, 0);
      if (!benannt) { const laengste = marken.length ? Math.max(...marken.map((m, q) => anzahl(m.t, marken[q + 1]?.t ?? dur))) : 0; if (marken.length && N <= laengste + 1) marken.forEach((m, q) => spiele(B.teile[0], m.t, marken[q + 1]?.t ?? dur)); else spiele(B.teile[0], marken[0]?.t ?? zeit(e0), dur); }
      else { let i = marken.length ? naher(marken[0].t) : e0; for (const t of B.teile) for (let r = 0; r < t.mal && i != null; r++) for (const b of t.bloecke) { const f = folge(b); if (!f.length || i == null) continue; const a = zeit(i); i = laufe(f, i, dur); if (b.text.length) { art = 'verteilt'; verteile(b.text, a, i == null ? dur : zeit(i)); } } }
    }
  }
  takte.sort((a, b) => a.t - b.t); zeilen.sort((a, b) => a.t - b.t); return { takte, zeilen, art: takte.length || zeilen.length ? art : null };
}
// getippte Zeiten hängen an der Zeile. Wird der Text später geändert, sucht sich jede Zeit ihre Zeile wieder.
function passend(B, lauf) { if (!lauf?.length) return []; const gut = tippbar(B); return lauf.map(x => { let n = gut.find(k => B.zeilen[k].i === x.z && B.zeilen[k].roh === x.s); if (n == null) { const da = gut.filter(k => B.zeilen[k].roh === x.s); n = da.sort((a, b) => Math.abs(B.zeilen[a].i - x.z) - Math.abs(B.zeilen[b].i - x.z))[0]; } return n == null ? null : { t: x.t, n }; }).filter(Boolean).sort((a, b) => a.t - b.t); }
// letzter Eintrag, der zur Zeit p schon begonnen hat
function beiZeit(liste, p) { let l = 0, h = liste.length; while (l < h) { const m = (l + h) >> 1; if (liste[m].t <= p) l = m + 1; else h = m; } const x = liste[l - 1]; return x && p < x.e + .02 ? l - 1 : -1; }
// Akkord jetzt und der nächste andere, mit der Zeit bis dahin
function akkordJetzt(takte, p) {
  const q = beiZeit(takte, p); if (q < 0) { const n = takte.find(x => x.t > p); return n ? { jetzt: '', dann: n.klang[0], um: n.t } : null; } const x = takte[q], n = x.klang.length; let k = Math.min(n - 1, Math.floor((p - x.t) / (x.e - x.t) * n + 1e-6)); const jetzt = x.klang[k];
  for (let i = q; i < takte.length && i < q + 64; i++) { const y = takte[i]; if (i > q && y.t > takte[i - 1].e + .1) break; for (k = i === q ? k + 1 : 0; k < y.klang.length; k++) if (y.klang[k] !== jetzt) return { jetzt, dann: y.klang[k], um: y.t + (y.e - y.t) * k / y.klang.length }; } return { jetzt, dann: '', um: 0 };
}
