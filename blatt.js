// Akkorde und Text: Blatt lesen, Zeiten zuordnen, Akkorde mit der Tonart mitnehmen
const AKKORD = /^(\(?)([A-Ha-h])(is|es|s(?!us)|#|b|♯|♭)?((?:maj|min|mi|ma|dim|aug|sus|add|7alt|omit|no|dur|moll|m|M|j|°|o|ø|Δ|\+|-|\/\d+|\d|#|b|\(|\)|,)*?)(?:\/([A-Ha-h])(is|es|s|#|b|♯|♭)?)?(\)?\??[,;]?)$/;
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
  const fest = lauf.filter(x => x.a && B.zeilen[x.n].art === 'takte');
  if (fest.length) {
    // Blatt von „Akkorde finden“: jede Taktzeile hat ihre eigene Stelle, der Text läuft unabhängig davon
    art = 'gefunden'; if (R) fest.forEach((x, q) => laufe(folge({ takte: [x.n] }), naher(x.t), fest[q + 1]?.t ?? dur));
    const text = lauf.filter(x => B.zeilen[x.n].art === 'text'), mit = new Set(text.map(x => x.n)); text.forEach((x, q) => zeilen.push({ t: x.t, e: Math.min(text[q + 1]?.t ?? dur, x.d ? x.t + x.d + 2 : dur), n: x.n, u: x.u }));
    for (const b of B.teile.flatMap(t => t.bloecke)) { const f = fest.filter(x => b.takte.includes(x.n)), l = b.text.filter(n => !mit.has(n)); if (l.length === b.text.length && f.length) { const q = fest.indexOf(f.at(-1)); verteile(l, f[0].t, fest[q + 1]?.t ?? dur); } }
  } else if (lauf.length) {
    art = lauf.some(x => x.a) ? 'gefunden' : 'getippt'; const block = n => B.teile.flatMap(t => t.bloecke).find(b => b.text.includes(n) || b.takte.includes(n));
    lauf.forEach((x, q) => { const e = lauf[q + 1]?.t ?? dur, b = block(x.n), j = b.text.indexOf(x.n); if (j >= 0) zeilen.push({ t: x.t, e: x.d ? Math.min(e, x.t + x.d + 2) : e, n: x.n, u: x.u }); if (R && b.takte.length) { let f = j >= 0 ? folge(b) : folge({ takte: [x.n] }); if (!f.length) return; if (j > 0) { const v = Math.floor(j * f.length / b.text.length); f = [...f.slice(v), ...f.slice(0, v)]; } let i = naher(x.t); for (let r = 0; r < 100 && i != null; r++) i = laufe(f, i, e); } });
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
function passend(B, lauf) { if (!lauf?.length) return []; const gut = B.zeilen.filter(z => z.art === 'takte' || z.art === 'text').map(z => z.n); return lauf.map(x => { let n = gut.find(k => B.zeilen[k].i === x.z && B.zeilen[k].roh === x.s); if (n == null) { const da = gut.filter(k => B.zeilen[k].roh === x.s); n = da.sort((a, b) => Math.abs(B.zeilen[a].i - x.z) - Math.abs(B.zeilen[b].i - x.z))[0]; } return n == null ? null : { ...x, n }; }).filter(Boolean).sort((a, b) => a.t - b.t); }
// letzter Eintrag, der zur Zeit p schon begonnen hat
function beiZeit(liste, p) { let l = 0, h = liste.length; while (l < h) { const m = (l + h) >> 1; if (liste[m].t <= p) l = m + 1; else h = m; } const x = liste[l - 1]; return x && p < x.e + .02 ? l - 1 : -1; }
// Akkord jetzt und der nächste andere, mit der Zeit bis dahin
function akkordJetzt(takte, p) {
  const q = beiZeit(takte, p); if (q < 0) { const n = takte.find(x => x.t > p); return n ? { jetzt: '', dann: n.klang[0], um: n.t } : null; } const x = takte[q], n = x.klang.length; let k = Math.min(n - 1, Math.floor((p - x.t) / (x.e - x.t) * n + 1e-6)); const jetzt = x.klang[k];
  for (let i = q; i < takte.length && i < q + 64; i++) { const y = takte[i]; if (i > q && y.t > takte[i - 1].e + .1) break; for (k = i === q ? k + 1 : 0; k < y.klang.length; k++) if (y.klang[k] !== jetzt) return { jetzt, dann: y.klang[k], um: y.t + (y.e - y.t) * k / y.klang.length }; } return { jetzt, dann: '', um: 0 };
}

// ---------------------------------------------------------------- Blatt ändern und bauen
// Text im Blatt geändert: Zeiten ziehen mit ihren Zeilen um. Gleiche Zeilen finden sich wieder, dazwischen zählt die Reihenfolge.
function umziehen(alt, neu, zeiten) {
  if (!zeiten?.length || alt === neu) return zeiten || null; const a = alt.split('\n').map(x => x.trim()), b = neu.split('\n').map(x => x.trim()), n = a.length, m = b.length, L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1)); for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const zu = new Map(); let i = 0, j = 0; const luecke = (i1, j1) => { const p = [], q = []; for (let k = i; k < i1; k++) if (a[k]) p.push(k); for (let k = j; k < j1; k++) if (b[k]) q.push(k); if (p.length === q.length) p.forEach((x, k) => zu.set(x, q[k])); else { const art = x => x.includes('|'); for (const f of [true, false]) { const P = p.filter(x => art(a[x]) === f), Q = q.filter(x => art(b[x]) === f); if (P.length === Q.length) P.forEach((x, k) => zu.set(x, Q[k])); } } };
  const paare = []; for (let x = 0, y = 0; x < n && y < m;) if (a[x] === b[y]) { paare.push([x++, y++]); } else if (L[x + 1][y] >= L[x][y + 1]) x++; else y++; for (const [x, y] of paare) { luecke(x, y); zu.set(x, y); i = x + 1; j = y + 1; } luecke(n, m);
  const aus = zeiten.map(z => { const k = zu.get(z.z); return k == null ? null : { ...z, z: k, s: b[k] }; }).filter(Boolean); return aus.length ? aus : null;
}
// Reihenfolge, in der gesungen wird. Steht unter einer Überschrift nichts, ist der frühere Teil mit diesem Namen gemeint.
function gesungen(B) {
  const teile = [], da = {}; let teil = { name: '', mal: 1, l: [] }; teile.push(teil); for (const z of B.zeilen) { if (z.art === 'kopf') { teil = { name: z.name, mal: z.mal, l: [], n: z.n }; teile.push(teil); } else if (z.art === 'text' && !z.nurAkkorde) teil.l.push(z.n); else if (z.art === 'takte') teil.takte = true; }
  const aus = []; for (const t of teile) { const g = grundname(t.name); let l = t.l; if (l.length) da[g] ||= l; else if (!t.takte && t.name && da[g]) l = da[g]; for (let r = 0; r < (l.length ? t.mal : 0); r++) aus.push({ name: t.name, l, wieder: l !== t.l || r > 0 }); } return aus;
}
/* Aus Takten, Text und Stellen ein Blatt machen.
   takte: [{ t, w: ['A', 'D'] }] lückenlos, zeilen: [{ t, e, text, kopf?, u? }] nach Zeit, stellen: [{ t, name }] */
function bauBlatt({ takte, zeilen = [], stellen = [], dur }) {
  const leer = k => k.w.every(x => x === 'N.C.'), L = [], Z = [], per = takte.length > 1 ? (takte.at(-1).t - takte[0].t) / (takte.length - 1) : 2; let von = 0, bis = takte.length; while (von < bis && leer(takte[von])) von++; while (bis > von && leer(takte[bis - 1])) bis--;
  const bei = t => { let k = 0; while (k + 1 < takte.length && takte[k + 1].t <= t + 1e-6) k++; return k + Math.min(.999, Math.max(-2, (t - takte[k].t) / per)); }, auf4 = n => n <= 2 ? n : Math.ceil(n / 2) * 2, luft = () => { if (L.length && L.at(-1) !== '') L.push(''); }, kopf = n => { luft(); L.push(n); };
  const reihe = (a, e) => { for (; a < e; a += 4) { const q = takte.slice(a, Math.min(e, a + 4)), s = q.length === 1 ? '| ' + q[0].w.join(' ') + ' |' : q.map(x => x.w.join(' ')).join(' | '); Z.push({ t: Math.round(q[0].t * 1000) / 1000, z: L.length, s, a: 1 }); L.push(s); } };
  // reine Taktreihen, gleiche hintereinander zusammengefasst
  const nackt = s => s.replace(/\?/g, ''), instr = (a, e) => { let k = L.length, n0 = 0; for (; a < e; a += 4) { const z = L.length; reihe(a, Math.min(e, a + 4)); const v = z - 1; if (z > k && e - a >= 4 && nackt(L[z]) === nackt(L[v].replace(/ x\d+$/, ''))) { const mal = +(/ x(\d+)$/.exec(L[v]) || [0, 1])[1] + 1, sauber = L[z].split('?').length < L[v].replace(/ x\d+$/, '').split('?').length ? L[z] : L[v].replace(/ x\d+$/, ''); L.pop(); Z.pop(); L[v] = sauber + ' x' + mal; Z.at(-1).s = L[v]; } n0++; } };
  const st = stellen.map(m => ({ name: m.name, k: Math.max(0, Math.round(bei(m.t))) })).filter(m => m.k < bis).sort((a, b) => a.k - b.k);
  // Strecke ohne Text: an den Stellen teilen, sonst sprechende Überschriften
  const strecke = (a, e, art) => { if (e <= a) return; const s = st.filter(m => m.k >= a && m.k < e && !m.weg); let k = a; if (!s.length || s[0].k > a) { const b = s[0]?.k ?? e; if (b - a >= 2 && art) kopf(art); else luft(); instr(a, b); k = b; } s.forEach((m, i) => { m.weg = true; kopf(m.name); instr(m.k, s[i + 1]?.k ?? e); }); };
  if (!zeilen.length) { strecke(von, bis, st.length ? 'Intro' : ''); return { notes: L.join('\n').trim(), zeiten: Z }; }
  // Textzeilen auf Takte legen. Ein kurzer Auftakt gehört zum nächsten Takt, zwei Zeilen im selben Takt teilen ihn sich.
  const G = []; for (const z of zeilen) { const p = bei(z.t), k = Math.max(von, Math.floor(p) + (p - Math.floor(p) > .55 ? 1 : 0)), v = G.at(-1); if (v && k <= v.a && !z.kopf) v.z.push(z); else G.push({ a: v ? Math.max(k, v.a + 1) : k, z: [z], kopf: z.kopf }); }
  bis = Math.max(bis, Math.min(takte.length, G.at(-1).a + 1)); if (G[0].a > von) strecke(von, G[0].a, 'Intro');
  G.forEach((g, i) => { const e = Math.min(bis, G[i + 1]?.a ?? bis), noetig = auf4(Math.max(1, Math.ceil(bei(Math.max(g.z.at(-1).e, g.z[0].t + .1)) - .15) - g.a)), voll = e - g.a - noetig >= 2 ? g.a + noetig : e; const m = st.filter(m => !m.weg && m.k >= g.a - 1 && m.k <= g.a); if (g.kopf) kopf(g.kopf); else if (m.length) kopf(m.at(-1).name); st.forEach(m => { if (m.k < Math.max(voll, g.a + 1)) m.weg = true; }); reihe(g.a, voll); for (const z of g.z) { Z.push({ t: Math.max(0, Math.round((z.t - .12) * 100) / 100), z: L.length, s: z.text, a: 1, d: Math.round((z.e - z.t) * 10) / 10, ...(z.u ? { u: 1 } : {}) }); L.push(z.text); } if (voll < e) { strecke(voll, e, i === G.length - 1 ? 'Schluss' : e - voll >= 4 ? 'Zwischenspiel' : ''); if (i < G.length - 1 && !G[i + 1].kopf) luft(); } });
  while (L[0] === '') { L.shift(); Z.forEach(z => z.z--); } return { notes: L.join('\n').trimEnd(), zeiten: Z.sort((a, b) => a.t - b.t) };
}
