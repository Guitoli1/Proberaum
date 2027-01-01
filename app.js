// Proberaum: Songs mit Einzelspuren zum Mitspielen
'use strict';
const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); for (const k of kids.flat()) if (k != null) e.append(k); return e; };
const icon = d => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); const p = document.createElementNS(s.namespaceURI, 'path'); p.setAttribute('d', d); s.append(p); return s; };
const zeit = s => { s = Math.max(0, s); return Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'); };
const TON = ['C', 'Cis', 'D', 'Es', 'E', 'F', 'Fis', 'G', 'As', 'A', 'B', 'H'];
const tonart = (k, plus = 0) => { if (!k) return ''; const p = (((k.root + plus) % 12) + 12) % 12, n = k.moll && p === 8 ? 'Gis' : !k.moll && p === 1 ? 'Des' : TON[p]; return k.moll ? n[0].toLowerCase() + n.slice(1) + '-Moll' : n + '-Dur'; };
const merk = { get(k, d) { try { return JSON.parse(localStorage.getItem('pr-' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('pr-' + k, JSON.stringify(v)); } catch {} } };
const imRahmen = window.top !== window;            // Vorschau: dort sind Herunterladen und Teilen gesperrt
let songs = [], S = null, ich = merk.get('ich', null), lauf = { pos: 0, playing: false, wait: 0 }, wach = null, zuletztPos = 0;

// ---------------------------------------------------------------- Hilfen
let meldeT; function melde(t) { $('melde').textContent = t; $('melde').classList.add('da'); clearTimeout(meldeT); meldeT = setTimeout(() => $('melde').classList.remove('da'), 3200); }
let haengt; function lade(text, wert, stopp, zusatz) { clearTimeout(haengt); if (text != null && !stopp) haengt = setTimeout(() => { $('ladestopp').hidden = false; $('ladestopp').onclick = () => location.reload(); }, 25000); $('lade').hidden = text == null; $('ladezeit').textContent = zusatz || ''; $('ladestopp').hidden = !stopp; $('ladestopp').onclick = stopp || null; if (text != null) { $('ladetext').textContent = text; if (wert == null) $('ladewert').removeAttribute('value'); else $('ladewert').value = wert; } }
const atmen = () => new Promise(r => setTimeout(r, 20));
function fenster(titel, inhalt, zu) { const d = $('fenster'); d.replaceChildren(el('form', { method: 'dialog', onsubmit: e => { e.preventDefault(); } }, el('div', { className: 'fkopf' }, el('h3', { textContent: titel, tabIndex: -1, autofocus: true }), el('button', { type: 'button', ariaLabel: 'Schließen', onclick: () => d.close() }, icon('M6 6l12 12M18 6L6 18'))), inhalt)); d.onclose = zu || null; if (!d.open) d.showModal(); d.scrollTop = 0; return d; }
const zu = () => $('fenster').open && $('fenster').close();
$('fenster').addEventListener('click', e => { if (e.target === $('fenster')) zu(); });
const knopf = (t, f, c = '') => el('button', { type: 'button', textContent: t, className: c, onclick: f });
// Zurück-Geste und Zurück-Taste: schließt erst die Anleitung, dann das Fenster, dann das große Blatt, dann den Song. Dafür liegt immer ein Eintrag im Verlauf, solange etwas offen ist.
let tief = !!history.state?.tief, selbst = false, tiefT;
const verlauf = () => { clearTimeout(tiefT); tiefT = setTimeout(() => { if (imRahmen || selbst) return; const o = $('lesen').open || $('fenster').open || !$('song').hidden; if (o && !tief) { history.pushState({ tief: 1 }, ''); tief = true; } else if (!o && tief) { tief = false; selbst = true; history.back(); } }, 60); };
addEventListener('popstate', () => { if (selbst) selbst = false; else { tief = false; if (!$('lade').hidden); else if ($('lesen').open) $('lesen').close(); else if ($('fenster').open) zu(); else if (mit) tippEnde(); else if ($('song').classList.contains('gross')) $('gross').click(); else if (!$('song').hidden) $('zurueck').click(); } verlauf(); });
for (const [k, a] of [['lesen', 'open'], ['fenster', 'open'], ['song', 'hidden']]) new MutationObserver(verlauf).observe($(k), { attributeFilter: [a] });
// Dateien herausgeben. Auf iPhone und iPad nur über „Teilen“: Ein Download würde die App dort durch eine Vorschau ohne Zurück ersetzen.
const apfel = /iPhone|iPad|Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1, teilbar = f => !!navigator.canShare?.({ files: [f] });
const herunter = f => { const a = el('a', { href: URL.createObjectURL(f), download: f.name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4); };
// ohne Titel: iPhone und iPad machen aus ihm sonst eine zweite Datei „Text.txt“, in der nur der Name steht
const beizettel = t => /^[^\n]* - Proberaum$/.test((t || '').trim());
const teileDatei = f => navigator.share({ files: [f] }).then(() => true, e => { if (e.name === 'AbortError') return false; if (apfel) { melde('Teilen hat nicht geklappt. Bitte noch einmal tippen.'); return false; } herunter(f); return true; });
// Anleitung in der App lesen. Die PDF gibt es dort zum Weitergeben.
async function anleitung() {
  zu(); const d = $('lesen'), i = $('lesetext'); if (!i.firstChild) { const t = await fetch('anleitung.html').then(r => r.ok ? r.text() : null, () => null); if (!t) return melde('Die Anleitung ist gerade nicht erreichbar'); i.innerHTML = t; } if (!d.open) d.showModal(); i.scrollTop = 0;
  const k = $('lesepdf'); k.hidden = true; try { const b = await (await fetch('Anleitung.pdf')).blob(), f = new File([b], 'Proberaum-Anleitung.pdf', { type: 'application/pdf' }); k.textContent = teilbar(f) ? 'PDF teilen' : 'PDF sichern'; k.onclick = () => teilbar(f) ? teileDatei(f) : herunter(f); k.hidden = apfel && !teilbar(f); } catch {}
}
$('lesezu').onclick = () => $('lesen').close();
function frage(titel, text, ja, f) { fenster(titel, [el('p', { textContent: text }), el('div', { className: 'knoepfe' }, knopf('Abbrechen', zu), knopf(ja, () => { zu(); f(); }, 'haupt'))]); }
function waehle(viele, f) { const d = $('datei'); d.value = ''; d.multiple = viele; d.onchange = () => d.files.length && f([...d.files]); d.click(); }
const farbe = (st, song) => { if (!st) return '#7fc7a4'; if (st.ins !== 'Gitarre') return FARBEN[st.ins] || '#7fc7a4'; return GITARREN[song.stems.filter(x => x.ins === 'Gitarre').indexOf(st) % 3]; };
const meins = (st, song) => !!ich && (st.name === ich.name || (st.ins === ich.ins && !song.stems.some(x => x.name === ich.name) && (song.stems.find(x => x.ins === ich.ins) || (!['Schlagzeug', 'Bass', 'Gesang', 'Chor'].includes(ich.ins) && song.stems.find(x => x.ins === 'Alles andere'))) === st));

// Taktraster: Loops, Stellen und Einzähler richten sich danach
const rastet = () => !!S?.raster && merk.get('rasten', true);
const takt = t => taktNr(S.raster, t).nr, taktLang = () => S.raster.per * S.raster.takt;
// was man gerade hört: seit der letzten Meldung ist Zeit vergangen, und bis zum Ohr dauert es noch etwas
const hoere = () => !lauf.playing || lauf.wait > 0 || lauf.zeit == null ? lauf.pos : Math.max(0, lauf.pos + ((performance.now() - lauf.zeit) / 1000 - (Ton.ctx.outputLatency || 0) - (Ton.ctx.baseLatency || 0)) * S.set.rate);
const suchtRaster = (song, roh, bpm) => { const i = song.stems.findIndex(s => s.ins === 'Schlagzeug'), k = song.stems.findIndex(s => s.ins === 'Klick'); try { return findRaster(k >= 0 ? [roh[k]] : i >= 0 ? [roh[i]] : roh, Ton.rate, bpm, roh.filter((_, q) => !['Schlagzeug', 'Klick'].includes(song.stems[q].ins)).concat(roh.length > 1 ? [] : roh)); } catch (e) { console.warn(e); return null; } };
// iPhone und iPad beenden die App, wenn sie zu viel Speicher belegt. Lange Songs mit vielen Spuren laufen dort deshalb in Mono, das halbiert den Bedarf.
const zuViel = (spuren, laenge) => apfel && spuren * laenge * 4 > (/iPhone/.test(navigator.userAgent) ? 300e6 : 500e6), inMono = d => { if (d.r) { for (let k = 0; k < d.l.length; k++) d.l[k] = (d.l[k] + d.r[k]) >> 1; d.r = null; } return d; };
const nurBpm = bpm => bpm ? { t0: 0, per: 60 / bpm, takt: 4, eins: 0, bpm, hand: true } : null;

// ---------------------------------------------------------------- Songliste
function zeigListe() {
  $('song').hidden = true; $('liste').hidden = false; $('leer').hidden = songs.length > 0;
  $('ichzeile').replaceChildren(ich ? 'Du spielst ' + ich.name : 'Was spielst du?', knopf(ich ? 'Ändern' : 'Auswählen', waehlIch));
  $('songs').replaceChildren(...songs.map((s, i) => el('li', {},
    el('button', { className: 'auf', onclick: () => oeffne(s) }, el('span', { className: 'tape', textContent: s.title }), el('span', { className: 'info', textContent: [tonart(s.key, s.set?.semis || 0), s.bpm ? Math.round(s.bpm * (s.set?.rate || 1)) + ' BPM' : '', zeit(s.dur)].filter(Boolean).join(', ') }), el('span', { className: 'punkte', ariaHidden: 'true' }, s.stems.map(st => { const p = el('i'); p.style.background = farbe(st, s); return p; }))),
    el('button', { className: 'mehr', ariaLabel: s.title + ': weitergeben oder löschen', onclick: () => songMenue(s) }, icon('M5 12h.01M12 12h.01M19 12h.01')), songs.length > 1 ? el('div', { className: 'ordne' }, el('button', { ariaLabel: s.title + ' nach oben', disabled: i === 0, onclick: () => schieb(i, -1) }, icon('M5 15l7-7 7 7')), el('button', { ariaLabel: s.title + ' nach unten', disabled: i === songs.length - 1, onclick: () => schieb(i, 1) }, icon('M5 9l7 7 7-7'))) : null)));
  $('setliste').hidden = imRahmen || songs.filter(s => !s.demo).length < 2;
  $('hinweis').textContent = imRahmen ? 'Vorschau. Zum Proben bitte die eigentliche App auf dem Handy öffnen, dort funktionieren auch Weitergeben und der Betrieb ohne Internet.' : 'Alles bleibt auf diesem Gerät. Die App lädt keine Musik ins Internet.';
}
// Löschen geht auch hier, denn ein beschädigter Song lässt sich nicht erst öffnen
const weg = s => frage('Song löschen?', `„${s.title}“ wird von diesem Gerät entfernt.`, 'Löschen', async () => { if (S === s) $('zurueck').click(); clearTimeout(sichT); if (s.demo) merk.set('demo-weg', true); else await Lager.remove(s).catch(e => console.warn(e)); songs = songs.filter(x => x !== s); zeigListe(); melde('Song gelöscht'); });
const songMenue = s => fenster(s.title, el('div', { className: 'liste' }, knopf('Öffnen', () => { zu(); oeffne(s); }), s.demo || imRahmen ? null : knopf('Weitergeben', () => weitergeben([s])), knopf(s.demo ? 'Beispiel entfernen' : 'Song löschen', () => weg(s))));
function gehtNicht(s, text) { const fehlt = /fehlen auf dem/.test(text); fenster(`„${s.title}“ lässt sich nicht öffnen`, [el('p', { textContent: text }), fehlt ? null : knopf('Noch einmal versuchen', () => { zu(); oeffne(s); }, 'blech'), fehlt || s.set?.sparsam ? null : knopf('Sparsam öffnen', () => { zu(); (s.set ||= {}).sparsam = true; oeffne(s); }, 'blech'), fehlt || s.set?.sparsam ? null : el('p', { className: 'klein', textContent: 'Sparsam heißt: Die Spuren laufen in Mono und brauchen nur halb so viel Speicher.' }), el('div', { className: 'knoepfe' }, knopf('Abbrechen', zu), knopf('Song löschen', () => weg(s), 'eins'))]); }
function schieb(i, d) { [songs[i], songs[i + d]] = [songs[i + d], songs[i]]; songs.forEach((s, k) => { s.order = k; if (!s.demo) Lager.save(s); }); merk.set('demo-platz', songs.findIndex(s => s.demo)); zeigListe(); }
function waehlIch() {
  const namen = new Map(); for (const s of songs) for (const st of s.stems) if (!['Alles andere', 'Ganzer Mix', 'Klick'].includes(st.ins)) namen.set(st.name, st.ins); for (const n of ['Gesang', 'Gitarre', 'Bass', 'Schlagzeug', 'Keyboard']) if (!namen.has(n)) namen.set(n, n);
  fenster('Was spielst du?', [el('p', { className: 'klein', textContent: 'Dieses Instrument ist dann in jedem Song stumm, sobald du „Ich spiele“ wählst.' }), el('div', { className: 'liste' }, [...namen].map(([n, ins]) => knopf(n, () => { ich = { name: n, ins }; merk.set('ich', ich); merk.set('ansicht', null); zu(); if (S) { rolle(true); zeigText(); } else zeigListe(); }, ich?.name === n ? 'an' : '')))]);
}

// ---------------------------------------------------------------- Song anlegen und öffnen
const TONDATEI = /\.(wav|mp3|m4a|aac|aiff?|caf|flac|ogg|opus|mp4)$/i;
$('neu').onclick = () => fenster('Song anlegen', [el('p', { textContent: 'Hast du die Einzelspuren, etwa aus Logic? Dann wähle alle auf einmal aus. WAV ist in Ordnung, beim Weitergeben macht die App sie selbst klein.' }), knopf('Einzelspuren auswählen', () => { zu(); waehle(true, dateien); }, 'haupt'), imRahmen ? null : el('p', { textContent: 'Oder nimm einen fertigen Song. Die App trennt ihn in Schlagzeug, Bass, Gesang und alles andere.' }), imRahmen ? null : knopf('Fertigen Song zerlegen', () => trennFenster(), 'blech'), el('div', { className: 'knoepfe' }, knopf('Abbrechen', zu))]);
$('oeffnen').onclick = () => waehle(true, dateien);
$('hilfe').onclick = () => {
  const ios = apfel, fest = navigator.standalone || matchMedia('(display-mode: standalone)').matches, punkt = (t, x) => el('p', {}, el('b', { textContent: t + ' ' }), x);
  fenster('So geht es', [fest || imRahmen ? null : punkt('Zuerst einrichten.', ios ? 'In Safari auf Teilen tippen, dann „Zum Home-Bildschirm“. So bleiben deine Songs gespeichert und die App läuft ohne Internet.' : 'Im Browser-Menü „App installieren“ wählen. So bleiben deine Songs gespeichert und die App läuft ohne Internet.'),
    punkt('Songs bekommen.', 'Das Songpaket aus der Nachricht sichern, dann hier „Songpaket öffnen“.'), punkt('Mitspielen.', 'Song antippen, „Ich spiele“ wählen, Start drücken. Dein Instrument ist stumm, die Band spielt weiter.'), punkt('Üben.', 'Mit „Tempo“ langsamer stellen, eine Stelle als Loop wiederholen, bis sie sitzt.'), punkt('Loop.', 'Oben mit dem Finger über die Stelle wischen, sie wiederholt sich dann endlos. Darunter stellst du Anfang und Ende genau ein. Der Knopf „Loop“ schaltet ein und aus.'), punkt('Klick.', 'Der Kanal „Klick“ unten im Pult spielt den Takt mit. Tippe auf seinen Namen, wenn die Eins nicht stimmt.'), punkt('Akkorde und Text.', 'Die App hört die Akkorde ab und sucht zum eingefügten Text die richtigen Zeiten. Das Blatt läuft beim Spielen mit, der Pfeilknopf macht es groß.'), punkt('Stellen merken.', 'Beim Refrain auf „+ Stelle“ tippen. Lange drücken ändert oder löscht sie.'), punkt('Nur eine Spur hören.', 'Auf das Klebeband mit dem Namen tippen.'),
    el('div', { className: 'knoepfe' }, imRahmen ? null : knopf('Ganze Anleitung', anleitung), knopf('Alles klar', zu, 'haupt'))]);
};
async function dateien(list) {
  await Ton.start(); let neu = null, viele = 0, alt = 0;
  try {
    const packs = list.filter(f => /\.zip$/i.test(f.name) || f.type === 'application/zip'), ton = list.filter(f => TONDATEI.test(f.name) || f.type.startsWith('audio/')); let text = ''; const lies = async b => { const u = new Uint8Array(await b.arrayBuffer()); let t; try { t = new TextDecoder('utf-8', { fatal: true }).decode(u); } catch { t = new TextDecoder('windows-1252').decode(u); } return t.replace(/\r\n?/g, '\n').replace(/^\ufeff/, '').trim().slice(0, 20000); };
    for (const f of list) if (/\.txt$/i.test(f.name)) text ||= await lies(f); if (!text.includes('\n')) { if (text && !packs.length && !ton.length) throw Error('In dieser Text-Datei steht kein Liedtext. Du brauchst nur die ZIP-Datei.'); text = ''; } if (text && !packs.length && !ton.length) throw Error('Das ist nur der Text. Wähle die Musik gleich mit aus, oder öffne den Song und nimm dort „Text einfügen“.');
    for (const p of packs) {
      lade('Paket wird geöffnet'); const all = await unzip(p), meta = all.filter(e => /(^|\/)song\.json$/.test(e.name));
      if (meta.length) for (const m of meta) { const dir = m.name.replace(/song\.json$/, ''), info = JSON.parse(await m.blob.text()); neu = await anlegen(info.stems.map(s => ({ ...s, blob: all.find(e => e.name === dir + s.file)?.blob })).filter(s => s.blob), info); viele++; if (neu.erneuert) { alt++; delete neu.erneuert; } }
      else { const w = all.filter(e => TONDATEI.test(e.name)), tx = all.find(e => /\.txt$/i.test(e.name) && !/(liesmich|readme|license|lizenz)/i.test(e.name)); if (tx) text ||= await lies(tx.blob); if (!w.length) throw Error('In diesem Paket ist keine Musik.'); const n = readNames(w.map(e => e.name)); neu = await anlegen(w.map((e, i) => ({ ...n.stems[i], file: e.name.replace(/^.*\//, ''), blob: e.blob })), { title: /[a-z]{2}/i.test(n.title) && n.title !== 'Neuer Song' ? n.title : p.name.replace(/\.zip$/i, '') }); viele++; }
    }
    if (ton.length) { const n = readNames(ton.map(f => f.name)); neu = await anlegen(ton.map((f, i) => ({ ...n.stems[i], file: f.name, blob: f })), { title: n.title }); viele++; }
    if (text && viele === 1 && neu && !neu.notes) { neu.notes = text; await Lager.save({ ...neu, roh: undefined }); }
    if (!viele) throw Error('Bitte Tondateien oder ein Songpaket auswählen.');
    lade(null); if (viele === 1) { zeigListe(); await oeffne(neu); if (!neu.fertig) bearbeite(true); } else { zeigListe(); melde(alt === viele ? `${alt} Songs aktualisiert` : alt ? `${viele - alt} neue Songs, ${alt} aktualisiert` : viele + ' Songs sind da'); }
  } catch (e) { console.warn(e); lade(null); zeigListe(); fenster('Das hat nicht geklappt', [el('p', { textContent: e.message || String(e) }), el('div', { className: 'knoepfe' }, knopf('Verstanden', zu, 'haupt'))]); }
}

// ---------------------------------------------------------------- Fertigen Song in Spuren zerlegen
let trennW = null; const MODELL = [['modell/ort-wasm-simd-threaded.wasm', 14848852], ['modell/scnet.onnx', 11247918], ['modell/scnet-klein.onnx', 11123118]], MODELLFACH = 'proberaum-modell-1';
// die zwei großen Dateien einmal laden und behalten
async function modellteil([url, gross], fort) {
  const fach = await self.caches?.open(MODELLFACH).catch(() => null), da = await fach?.match(url).catch(() => null); if (da) { const b = await da.arrayBuffer(); if (b.byteLength === gross) { fort(gross); return b; } }
  const r = await fetch(url, { cache: 'no-cache' }).catch(() => null); if (!r?.ok) throw Error('Dafür braucht die App beim ersten Mal Internet. Danach geht es ohne.'); const teile = [], l = r.body.getReader(); let n = 0; for (;;) { const { done, value } = await l.read(); if (done) break; teile.push(value); n += value.length; fort(n); } const b = await new Blob(teile).arrayBuffer(); if (b.byteLength !== gross) throw Error('Der Download war unvollständig. Bitte noch einmal versuchen.'); fach?.put(url, new Response(b.slice(0))).catch(() => {}); return b;
}
const dauerText = s => s > 90 ? `noch etwa ${Math.round(s / 60)} Minuten` : s > 20 ? `noch etwa ${Math.ceil(s / 10) * 10} Sekunden` : 'gleich fertig';
function trennFenster(song) {
  // Mehrere Rechenkerne gibt Safari nur frei, wenn die Seite vom Hilfsprogramm sw.js kommt. Beim allerersten Besuch hilft einmal neu laden.
  if (!self.crossOriginIsolated && !imRahmen && navigator.serviceWorker?.controller && !sessionStorage.getItem('kerne')) { sessionStorage.setItem('kerne', 1); sessionStorage.setItem('weiter', song ? song.id : 'neu'); if (song) return Lager.save(song).finally(() => location.reload()); return location.reload(); }
  let links = merk.get('seiten', false); const art = knopf('', () => { links = !links; merk.set('seiten', links); zeig(); }), zeig = () => { art.classList.toggle('an', links); art.setAttribute('aria-pressed', links); }; art.textContent = 'Zwei Gitarren trennen: links und rechts'; zeig();
  const los = (blob, titel) => trenne(blob, titel, song, links);
  fenster(song ? `„${song.title}“ zerlegen` : 'Fertigen Song zerlegen', [el('p', { textContent: 'Heraus kommen Schlagzeug, Bass, Gesang und „Alles andere“. Darin stecken Gitarren und Tasten gemeinsam.' }), el('div', { className: 'liste haken' }, art), el('p', { className: 'klein', textContent: 'Das Häkchen lohnt sich, wenn in der Aufnahme eine Gitarre eher links und eine eher rechts zu hören ist.' }), el('p', { className: 'klein', textContent: 'Das rechnet dein Gerät selbst, der Song bleibt hier. Es dauert ein paar Minuten, lass die App so lange offen. Beim ersten Mal lädt sie dafür 26 MB.' }), el('div', { className: 'knoepfe' }, knopf('Abbrechen', zu), song ? knopf('Zerlegen', async () => { zu(); los(await Lager.file(song.id + '/' + song.stems[0].id), song.title); }, 'haupt') : knopf('Song auswählen', () => { zu(); waehle(false, ([f]) => los(f, readNames([f.name]).title || f.name.replace(/\.[a-z0-9]+$/i, ''))); }, 'haupt'))]);
}
async function trenne(blob, titel, song, links) {
  let aus = false, sparsam = merk.get('sparsam', false); const stopp = () => { aus = true; trennW?.terminate(); trennW = null; schlaf(); merk.set('trennt', null); lade(null); melde('Abgebrochen'); };
  try {
    await Ton.start(); if (lauf.playing) Ton.send('pause'); wachbleiben(); merk.set('trennt', titel); lade('Song lesen'); await atmen();
    // Song als 16-Bit-Daten. Alles Große geht an den Hintergrund ab und wird hier nicht behalten, sonst wird es auf dem Handy eng.
    const lies16 = async () => {
      const c = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(2, 1, 44100), b = await c.decodeAudioData(await blob.arrayBuffer()).catch(() => { throw Error('Diese Datei kann das Gerät nicht lesen. MP3, AAC und WAV gehen immer.'); }), st = song?.stems[0], L = b.getChannelData(0), R = b.numberOfChannels > 1 ? b.getChannelData(1) : L; let a = 0, e = L.length;
      if (st?.vor) { a = musikAb(L, 44100); e = Math.min(e, a + Math.round(st.sek * 44100)); } if (e - a > 44100 * 60 * 15) throw Error('Der Song ist länger als 15 Minuten. Schneide ihn vorher zu.');
      return [L, R].map(x => { const o = new Int16Array(e - a); for (let i = 0; i < o.length; i++) o[i] = Math.max(-32768, Math.min(32767, Math.round(x[a + i] * 32768))); return o; });
    };
    const ges = MODELL[0][1] + MODELL[1][1], neu = !merk.get('modell', false), sagt = n => lade(neu ? 'Einmalig laden' : 'Vorbereiten', n / ges, stopp, neu ? `${Math.round(n / 1e6)} von 26 MB` : ''); const holeModell = async () => [await modellteil(MODELL[0], sagt), await modellteil(MODELL[sparsam ? 2 : 1], n => sagt(MODELL[0][1] + n))];
    const lauf1 = async kerne => { const [wasm, netz] = await holeModell(); merk.set('modell', true); if (aus) throw Error('abgebrochen'); const [l, r] = await lies16(); if (aus) throw Error('abgebrochen'); return new Promise((ok, no) => {
      lade('Song wird zerlegt', 0, stopp, 'Zeit wird geschätzt'); const w = trennW = new Worker('trennen.js'); let wacht = setTimeout(() => { w.terminate(); no(Error('keine Antwort')); }, 90000);
      w.onerror = e => { clearTimeout(wacht); no(Error(e.message || 'Hintergrundarbeit')); }; w.onmessage = ({ data: d }) => { if (d.bereit) return; clearTimeout(wacht); if (d.anteil) lade('Song wird zerlegt', d.anteil, stopp, dauerText(d.rest)); else if (d.fertig) ok(d); else no(Error(d.fehler)); }; w.postMessage({ l, r, wasm, netz: new Uint8Array(netz), kerne, links, frames: sparsam ? 160 : 238, basis: location.href.replace(/[^/]*$/, '') }, [l.buffer, r.buffer, wasm, netz]);
    }); };
    const kerne = self.crossOriginIsolated ? Math.max(1, Math.min(4, navigator.hardwareConcurrency || 2)) : 1; let e; try { e = await lauf1(kerne); } catch (f) { trennW?.terminate(); if (aus) return; if ((kerne === 1 && sparsam) || !/^(keine Antwort|Hintergrund|.*(memory|RangeError|thread|worker|abort|SharedArrayBuffer|wasm|backend))/i.test(String(f.message))) throw f; console.warn('noch einmal, sparsamer', f); sparsam = true; e = await lauf1(1); merk.set('sparsam', true); }
    trennW?.terminate(); trennW = null; if (aus) return; const N = links ? [['Schlagzeug', 'Schlagzeug'], ['Bass', 'Bass'], ['Gitarre links', 'Gitarre'], ['Gesang', 'Gesang'], ['Alles andere', 'Alles andere'], ['Gitarre rechts', 'Gitarre']] : [['Schlagzeug', 'Schlagzeug'], ['Bass', 'Bass'], ['Alles andere', 'Alles andere'], ['Gesang', 'Gesang']];
    const folge = links ? [0, 1, 2, 5, 4, 3] : [0, 1, 2, 3], teile = folge.map(i => ({ name: N[i][0], ins: N[i][1], file: N[i][0] + '.mp3', blob: e.fertig[i], vor: true, sek: e.sek })), s = await anlegen(teile, song ? { uid: song.uid || song.id, title: song.title, key: song.key, bpm: song.bpm, raster: song.raster, notes: song.notes, zeiten: song.zeiten, markers: song.markers, stems: [] } : { title: titel });
    delete s.erneuert; lade(null); zeigListe(); await oeffne(s); if (!s.fertig) bearbeite(true); else melde('Der Song hat jetzt ' + s.stems.length + ' Spuren');
  } catch (e) { if (aus) return; console.warn(e); lade(null); trennW?.terminate(); trennW = null; const speicher = /memory|alloc|bad_alloc|RangeError|keine Antwort/i.test(String(e)); fenster('Das hat nicht geklappt', [el('p', { textContent: speicher ? 'Der Speicher auf diesem Gerät reicht zum Zerlegen nicht. Schließe andere Apps und versuche es noch einmal, oder nimm ein neueres Gerät und schick dir das Songpaket.' : e.message || String(e) }), speicher ? el('p', { className: 'klein', textContent: String(e.message || e).slice(0, 200) }) : null, el('div', { className: 'knoepfe' }, knopf('Verstanden', zu, 'haupt'))]); }
  finally { if (!aus) { merk.set('trennt', null); schlaf(); } }
}

const typ = n => ({ mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', aif: 'audio/aiff', aiff: 'audio/aiff', flac: 'audio/flac' })[n.split('.').pop().toLowerCase()] || '';
async function anlegen(teile, info) {
  // immer gleiche Reihenfolge: Schlagzeug, Bass, Gitarren …
  const platz = t => ['Schlagzeug', 'Bass', 'Gitarre', 'Orgel', 'Keyboard', 'Bläser', 'Gesang', 'Chor', 'Alles andere', 'Ganzer Mix', 'Klick'].indexOf(t.ins); if (!info.stems) teile.sort((a, b) => platz(a) - platz(b) || a.name.localeCompare(b.name, 'de'));
  // kommt derselbe Song noch einmal, wird er erneuert: eigene Lautstärken, Loop und Platz in der Liste bleiben
  const da = info.uid && songs.find(s => s.uid === info.uid || s.id === info.uid);
  const song = { uid: info.uid || undefined, raster: info.raster || null, id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), title: info.title || 'Neuer Song', key: info.key || null, bpm: info.bpm || 0, notes: info.notes || '', zeiten: info.zeiten || null, noten: info.noten || null, markers: info.markers || [], stems: [], dur: 0, order: songs.length, fertig: !!info.stems, set: {} }, roh = [];
  for (const [i, t] of teile.entries()) {
    lade(`${song.title}: ${t.name} (${i + 1} von ${teile.length})`, i / teile.length); await atmen(); let d;
    try { d = await Ton.decode(t.blob, t); } catch { throw Error(`„${t.file || t.name}“ kann dieses Gerät nicht lesen. Exportiere die Spur als MP3, AAC oder WAV.`); }
    if (zuViel(teile.length, d.l.length)) inMono(d); roh.push(d); song.dur = Math.max(song.dur, d.l.length / Ton.rate); song.stems.push({ id: (da ? Date.now().toString(36) + '-' : '') + 's' + i, name: t.name, ins: t.ins, file: t.file, vor: t.vor || undefined, sek: t.sek, vol: t.vol ?? 1, bild: [...outline(d)] });
  }
  if (!info.stems) { lade('Tempo, Takt und Tonart suchen'); await atmen(); const ohne = roh.filter((_, i) => !['Schlagzeug', 'Klick'].includes(song.stems[i].ins)); song.raster = suchtRaster(song, roh, 0); song.bpm = song.raster ? Math.round(song.raster.bpm * 10) / 10 : 0; await atmen(); song.key = ohne.length ? findKey(ohne, Ton.rate) : null; }
  if (da) {
    song.id = da.id; song.order = da.order; song.erneuert = true; song.notes ||= da.notes; song.zeiten ||= da.zeiten || null; song.set = { ...da.set };
    song.markers = [...song.markers, ...da.markers.filter(m => !song.markers.some(n => Math.abs(n.t - m.t) < 1))].sort((x, y) => x.t - y.t);
    for (const w of ['vol', 'stumm']) { song.set[w] = {}; for (const st of song.stems) { const o = da.stems.find(x => x.name === st.name); if (o && da.set?.[w]?.[o.id] != null) song.set[w][st.id] = da.set[w][o.id]; } }
  }
  lade('Wird gespeichert'); // erst die neuen Spuren, dann der Song, dann die alten weg: Bricht es mittendrin ab, bleibt der alte Song heil
  try { for (const [i, t] of teile.entries()) await Lager.putFile(song.id + '/' + song.stems[i].id, new Blob([await t.blob.arrayBuffer()], { type: typ(t.file || '') })); } catch (e) { console.warn(e); for (const st of song.stems) await Lager.weg(song.id + '/' + st.id).catch(() => {}); throw Error('Der Speicher auf diesem Gerät ist voll. Lösche Songs, die du nicht mehr brauchst, oder schaffe Platz.'); }
  { const neu = song.erneuert; delete song.erneuert; await Lager.save(song); if (neu) song.erneuert = true; } if (da) for (const st of da.stems) await Lager.weg(da.id + '/' + st.id).catch(() => {}); if (da) songs[songs.indexOf(da)] = song; else songs.push(song); song.roh = roh; return song;
}

// ---------------------------------------------------------------- Song spielen
async function oeffne(song) {
  merk.set('oeffnet', song.demo ? null : song.id); await Ton.start(); S = song; const set = song.set ||= {}; set.rate ||= 1; set.semis ||= 0; set.loop ||= { a: 0, b: 0, on: false }; set.stumm ||= {}; set.vol ||= {}; set.klick ||= { an: false, vol: 1 }; set.mit ??= !!ich;
  try {
    let roh = song.roh; delete song.roh;
    if (!roh) { roh = []; if (song.demo) { lade('Beispiel wird gespielt'); await atmen(); roh = demoStems(Ton.rate).map(d => d[1]); } else for (const [i, st] of song.stems.entries()) { lade(`${st.name} (${i + 1} von ${song.stems.length})`, i / song.stems.length); await atmen(); const f = await Lager.file(song.id + '/' + st.id); if (!f) throw Error('Die Spuren dieses Songs fehlen auf dem Gerät. Hast du noch das Songpaket oder die Aufnahme, lösche den Song hier und hole ihn neu.'); const d = await Ton.decode(f, st); roh.push(set.sparsam || zuViel(song.stems.length, d.l.length) ? inMono(d) : d); } }
    if (song.demo && !song.stems[0].bild) { song.stems.forEach((st, i) => st.bild = [...outline(roh[i])]); song.dur = roh[0].l.length / Ton.rate; }
    if (song.raster === undefined) { lade('Takte suchen'); await atmen(); song.raster = suchtRaster(song, roh, song.bpm || 0) || nurBpm(song.bpm); if (song.raster && !song.bpm) song.bpm = Math.round(song.raster.bpm * 10) / 10; }
    Ton.send('setStems', roh.map((d, i) => ({ l: d.l, r: d.r, drums: ['Schlagzeug', 'Klick'].includes(song.stems[i].ins), target: 0 })));
  } catch (e) { console.warn(e); merk.set('oeffnet', null); lade(null); S = null; zeigListe(); return gehtNicht(song, e?.message || 'Eine Spur kann dieses Gerät nicht lesen.'); }
  merk.set('oeffnet', null); lade(null); $('liste').hidden = true; $('song').hidden = false; $('titel').textContent = song.title; $('ende').textContent = zeit(song.dur); lauf = { pos: 0, playing: false, wait: 0 }; zuletztPos = 0;
  zeigText(); kanaele(); rolleZeigen(); klang(); tempo(); raster(); schleife(); stellen(); male(); zeigPos(); $('ein').setAttribute('aria-pressed', merk.get('ein', true));
}
$('zurueck').onclick = () => { tippEnde(true); Ton.send('pause'); if (S) sichern(true); S = null; schlaf(); zeigListe(); setTimeout(() => { if (!S) Ton.send('setStems', []); }, 400); };
let sichT; function sichern(gleich) { const s = S; if (!s) return; if (s.demo) { merk.set('demo', { set: s.set, notes: s.notes, markers: s.markers, raster: s.raster, zeiten: s.zeiten, noten: s.noten }); return; } clearTimeout(sichT); const f = () => Lager.save(s).catch(console.warn); if (gleich) f(); else sichT = setTimeout(f, 400); }

const LAUT = '<svg class="laut" viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9zM17 8.5a5 5 0 0 1 0 7"/></svg><svg class="leise" viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9zM17 9l5 6M22 9l-5 6"/></svg>';
// ein Kanal im Pult: Name, Regler, Stummschalter
function zug1(name, f, klasse, hol, setz, menue, stumm) {
  const li = el('li', { className: klasse }), r = el('div', { className: 'fader', tabIndex: 0, role: 'slider', ariaLabel: name + ' Lautstärke', ariaValueMin: 0, ariaValueMax: 120 }, el('u'), el('i')); li.style.setProperty('--f', f); let x0 = null, v0; const vol = v => setz(Math.max(0, Math.min(1.2, v)));
  r.onpointerdown = e => { x0 = e.clientX; v0 = hol(); r.setPointerCapture(e.pointerId); }; r.onpointermove = e => { if (x0 != null && Math.abs(e.clientX - x0) > 2) vol(v0 + (e.clientX - x0) / (r.clientWidth - 30) * 1.2); }; r.onpointerup = r.onpointercancel = () => { x0 = null; }; r.ondblclick = () => vol(1);
  r.onkeydown = e => { const d = { ArrowRight: .05, ArrowUp: .05, ArrowLeft: -.05, ArrowDown: -.05 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); vol(hol() + d); } };
  li.append(el('button', { className: 'name', ariaLabel: name + ', mehr', onclick: menue }, el('span', { className: 'tape' + (name.length > 10 ? ' eng' : ''), textContent: name })), r, el('button', { className: 'stumm', ariaLabel: name + ' stumm', onclick: stumm })); li.lastChild.innerHTML = LAUT; return li;
}
function kanaele() {
  $('kanaele').replaceChildren(...S.stems.map(st => zug1(st.name, farbe(st, S), meins(st, S) ? 'ich' : '', () => S.set.vol[st.id] ?? st.vol ?? 1, v => { S.set.vol[st.id] = v; if (S.set.stumm[st.id] && v > 0) S.set.stumm[st.id] = false; klang(); rolleZeigen(); sichern(); }, () => spurMenue(st), () => { S.set.stumm[st.id] = !S.set.stumm[st.id]; if (meins(st, S)) S.set.mit = S.set.stumm[st.id]; klang(); rolleZeigen(); sichern(); })),
    zug1('Klick', '#c9d6d4', 'klick', () => S.set.klick.vol, v => { S.set.klick.vol = v; if (v > 0 && S.raster) S.set.klick.an = true; klang(); sichern(); }, () => takteMenue(), () => { if (!S.raster) return takteMenue(); S.set.klick.an = !S.set.klick.an; klang(); sichern(); }));
}
function klang() {
  const zeig = (li, v, aus) => { const w = 'calc(15px + (100% - 30px) * ' + v / 1.2 + ')'; li.classList.toggle('aus', aus); li.children[1].lastChild.style.left = w; li.children[1].firstChild.style.width = w; li.children[1].setAttribute('aria-valuenow', Math.round(v * 100)); li.lastChild.setAttribute('aria-pressed', aus); }, k = S.set.klick;
  S.stems.forEach((st, i) => { const v = S.set.vol[st.id] ?? st.vol ?? 1, aus = !!S.set.stumm[st.id]; Ton.send('setGain', i, aus ? 0 : v * v); zeig($('kanaele').children[i], v, aus); }); Ton.send('setClick', S.raster && (k.an || S.probe) ? Math.max(k.vol, S.probe ? .6 : 0) ** 2 : 0); zeig($('kanaele').lastChild, k.vol, !(k.an && S.raster));
}
function spurMenue(st) {
  const nur = S.stems.every(x => x === st || S.set.stumm[x.id]) && !S.set.stumm[st.id];
  fenster(st.name, el('div', { className: 'liste' }, knopf('Das spiele ich', () => { ich = { name: st.name, ins: st.ins }; merk.set('ich', ich); zu(); rolle(true); }, meins(st, S) ? 'an' : ''), knopf(nur ? 'Wieder alle Spuren' : 'Nur diese Spur anhören', () => { for (const x of S.stems) S.set.stumm[x.id] = !nur && x !== st; S.set.mit = false; klang(); rolleZeigen(); sichern(); zu(); }), knopf('Lautstärke zurücksetzen', () => { delete S.set.vol[st.id]; klang(); sichern(); zu(); })));
}
function rolle(mit) { if (mit && !S.stems.some(st => meins(st, S))) return waehlIch(); S.set.mit = mit; for (const st of S.stems) if (meins(st, S)) S.set.stumm[st.id] = mit; else if (S.set.stumm[st.id] && !mit) S.set.stumm[st.id] = false; kanaele(); klang(); rolleZeigen(); sichern(); }
function rolleZeigen() { const m = S.stems.find(st => meins(st, S)), stumm = m && S.set.stumm[m.id]; if (S.set.mit && m && S.set.stumm[m.id] === undefined) { S.set.stumm[m.id] = true; return rolleZeigen(); } const [a, b] = $('rolle').children; a.textContent = m ? 'Ich spiele ' + (m.ins === 'Alles andere' ? ich.name : m.name) : 'Ich spiele mit'; a.classList.toggle('an', !!stumm); b.classList.toggle('an', !stumm); a.setAttribute('aria-pressed', !!stumm); b.setAttribute('aria-pressed', !stumm); }
$('rolle').onclick = e => { const v = e.target.dataset?.v; if (v) rolle(v === 'mit'); };

// Tempo und Tonart
function tempo() { const { rate, semis } = S.set; Ton.send('setSpeed', rate, semis); $('tw').textContent = S.bpm ? Math.round(S.bpm * rate) + ' BPM' : Math.round(rate * 100) + ' %'; $('tw').classList.toggle('anders', rate !== 1); $('kw').textContent = S.key ? tonart(S.key, semis) : semis ? (semis > 0 ? '+' : '−') + Math.abs(semis) : 'Original'; $('kw').classList.toggle('anders', semis !== 0); if (B && S.notes && blattTon !== semis) { blattTon = semis; zeigText(); } }
let blattTon = 0;
const stufe = d => { if (!Ton.dehnen) return melde('Dieses Gerät kann Tempo und Tonart nicht ändern'); S.set.rate = Math.max(.4, Math.min(1.3, Math.round((S.set.rate + d) * 100) / 100)); tempo(); sichern(); melde('Tempo ' + Math.round(S.set.rate * 100) + ' %'); };
$('t-').onclick = () => stufe(-.05); $('t+').onclick = () => stufe(.05); $('tw').onclick = () => { S.set.rate = 1; tempo(); sichern(); melde('Originaltempo'); };
const halb = d => { if (!Ton.dehnen) return melde('Dieses Gerät kann Tempo und Tonart nicht ändern'); S.set.semis = Math.max(-7, Math.min(7, S.set.semis + d)); tempo(); sichern(); const s = S.set.semis; melde(s ? `${Math.abs(s)} ${Math.abs(s) === 1 ? 'Halbton' : 'Halbtöne'} ${s > 0 ? 'höher' : 'tiefer'}` : 'Originaltonart'); };
$('k-').onclick = () => halb(-1); $('k+').onclick = () => halb(1); $('kw').onclick = () => { S.set.semis = 0; tempo(); sichern(); melde('Originaltonart'); };

// Fahren
$('ein').onclick = () => { const v = !merk.get('ein', true); merk.set('ein', v); $('ein').setAttribute('aria-pressed', v); if (v && !S.bpm) { melde('Für den Einzähler fehlt noch das Tempo'); bearbeite(); } };
function vorzaehlen() { if (!merk.get('ein', true)) return []; const p = lauf.pos >= S.dur - .1 ? 0 : lauf.pos, { rate } = S.set; if (S.raster) return einzaehler(S.raster, p, rate); if (!S.bpm) return []; const per = 60 / S.bpm / rate; return [4, 3, 2, 1].map(k => ({ s: k * per, hi: k === 4, nr: 5 - k })); }
function spielen() { if (!S) return; Ton.start(); if (lauf.playing) { Ton.send('pause'); schlaf(); } else { S.vor = vorzaehlen(); Ton.send('play', { vor: S.vor }); wachbleiben(); } }
$('play').onclick = spielen; $('anfang').onclick = () => spring(S.set.loop.on ? S.set.loop.a : 0); $('weg').onclick = () => spring(lauf.pos - 5);
function spring(t) { t = Math.max(0, Math.min(S.dur - .1, t)); const l = S.set.loop; if (l.on && t >= l.b) { l.on = false; schleife(); sichern(); melde('Loop aus'); } Ton.send('seek', t * Ton.rate); lauf.pos = t; lauf.zeit = performance.now(); if (mit) { mit.ab = t; mit.n = null; } handBis = 0; zeigPos(); }
async function wachbleiben() { try { wach = await navigator.wakeLock?.request('screen'); } catch {} } function schlaf() { wach?.release?.().catch(() => {}); wach = null; }
document.addEventListener('visibilitychange', () => { if (!document.hidden && (lauf.playing || trennW || hoerW)) wachbleiben(); });
addEventListener('keydown', e => { if (!S || $('fenster').open || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return; if (mit && ['Enter', 'PageDown', 'ArrowDown'].includes(e.key)) { e.preventDefault(); $('tippzeile').onclick(); return; } const f = { ' ': spielen, Enter: e.target.tagName === 'BUTTON' ? null : spielen, PageDown: () => naechste(1), PageUp: () => naechste(-1), ArrowRight: () => spring(lauf.pos + 5), ArrowLeft: () => spring(lauf.pos - 5), Home: () => spring(0), l: () => $('loop').click() }[e.key]; if (f) { e.preventDefault(); f(); } });
function naechste(d) { const m = [0, ...S.markers.map(x => x.t)].sort((a, b) => a - b), p = lauf.pos; spring(d > 0 ? m.find(t => t > p + .3) ?? p : [...m].reverse().find(t => t < p - 1.5) ?? 0); }

Ton.onreport = r => {
  if (!S) return; const war = lauf.playing; lauf = r; r.zeit = performance.now(); if (mit && war !== r.playing) setTimeout(tippKnopf); $('play').classList.toggle('laeuft', r.playing); $('play').classList.toggle('zaehlt', r.playing && r.wait > .15 && !!S.vor?.length); $('play').setAttribute('aria-label', r.playing ? 'Anhalten' : 'Abspielen');
  if (r.wait > 0 && S.vor?.length) { let n = S.vor[0].nr; for (const v of S.vor) if (v.s >= r.wait - .06) n = v.nr; $('zahl').textContent = n; }
  // Loop: jede Runde etwas schneller, bis zum Originaltempo
  if (r.passes > (S.runden ?? 0) && S.set.steigern && S.set.rate < 1 && r.playing) { S.set.rate = Math.min(1, Math.round((S.set.rate + .02) * 100) / 100); tempo(); sichern(); } S.runden = r.passes;
  if (war && !r.playing) schlaf(); zeigPos();
};
function zeigPos() { if (!S) return; const p = Math.max(0, lauf.pos); $('zeiger').style.transform = `translateX(${p / S.dur * $('spuren').clientWidth}px)`; $('jetzt').firstChild.data = zeit(p); $('takt').textContent = S.raster && !S.raster.hand ? 'Takt ' + Math.max(1, takt(p)) : ''; let hier = null; for (const m of S.markers) if (m.t <= p + .05) hier = m; if (hier !== S.hier) { S.hier = hier; [...$('stellen').children].forEach(b => b.classList.toggle('hier', b.stelle === hier && !!hier)); } mitlauf(lauf.playing ? hoere() : p); }

// ---------------------------------------------------------------- Verlauf, Loop, Stellen
function male() {
  const c = $('bild'), w = c.clientWidth, h = c.clientHeight, d = devicePixelRatio || 1; if (!w || !S) return; c.width = w * d; c.height = h * d; const g = c.getContext('2d'); g.scale(d, d); const n = S.stems.length, z = h / n;
  S.stems.forEach((st, i) => { const b = st.bild || [], aus = S.set.stumm[st.id]; g.fillStyle = farbe(st, S); g.globalAlpha = 1; const m = z * (i + .5); for (let x = 0; x < w; x += 1.5) { const v = (b[Math.floor(x / w * b.length)] || 0) / 255 * (z * .42); g.fillRect(x, m - Math.max(.4, v), 1, Math.max(.8, v * 2)); } });
  // Taktstriche: so viele, wie Platz haben
  if (S.raster) { const R = S.raster, e = ersteEins(R), px = taktLang() / S.dur * w, st = [1, 2, 4, 8, 16, 32].find(k => k * px >= 11) || 64; g.fillStyle = '#fff'; g.globalAlpha = .34; for (let k = 0; ; k += st) { const t = schlagZeit(R, e + k * R.takt); if (t > S.dur || k > 4000) break; g.fillRect(t / S.dur * w, 0, 1, k % (st * 4) ? 4 : 8); } }
  g.globalAlpha = .7; g.fillStyle = '#fff'; for (const m of S.markers) g.fillRect(m.t / S.dur * w, 0, 1.5, h);
}
addEventListener('resize', () => { if (S) { male(); schleifeBild(); zeigPos(); } });
const anX = x => { const r = $('spuren').getBoundingClientRect(); return Math.max(0, Math.min(1, (x - r.left) / r.width)) * S.dur; };
// Antippen springt, Wischen markiert einen Loop, die gelben Griffe verschieben Anfang und Ende
let zug = null, x0 = 0, t0 = 0; const LOOPMIN = .5;
$('spuren').onpointerdown = e => { $('spuren').setPointerCapture(e.pointerId); const g = e.target.closest?.('.griff'); zug = g ? (g.classList.contains('a') ? 'a' : 'b') : 'pos'; x0 = e.clientX; t0 = anX(e.clientX); };
$('spuren').onpointermove = e => {
  if (!zug) return; const t = anX(e.clientX), l = S.set.loop; if (zug === 'pos' && Math.abs(e.clientX - x0) > 12) zug = 'neu'; if (zug === 'pos') return;
  if (zug === 'a') l.a = Math.max(0, Math.min(einrasten(t), l.b - LOOPMIN)); else if (zug === 'b') l.b = Math.min(S.dur, Math.max(einrasten(t), l.a + LOOPMIN)); else { l.a = einrasten(Math.min(t0, t)); l.b = einrasten(Math.max(t0, t)); l.on = true; } schleifeBild();
};
$('spuren').onpointerup = $('spuren').onpointercancel = e => { const z = zug; zug = null; if (!z) return; if (z === 'pos') { if (e.type === 'pointerup') spring(t0); return; } const l = S.set.loop; if (z === 'neu') return loopen(l.a, Math.max(l.b, l.a + LOOPMIN)); schleife(); sichern(); };
// nahe an einer gemerkten Stelle genau dort anfangen und aufhören, sonst auf dem nächsten Takt
function einrasten(t) { const n = 9 / $('spuren').clientWidth * S.dur, m = [0, S.dur, ...S.markers.map(x => x.t)].find(x => Math.abs(x - t) < n); return m ?? (rastet() ? Math.min(S.dur, naheEins(S.raster, t)) : t); }
const genau = t => { const z = Math.round(t * 10); return Math.floor(z / 600) + ':' + String(Math.floor(z % 600 / 10)).padStart(2, '0') + ',' + z % 10; };
// Anfang und Ende als Takte, wenn das Raster an ist: „Takt 5“ bis einschließlich „Takt 8“
function loopText(l) { if (!rastet()) return [genau(l.a), genau(l.b)]; const a = taktNr(S.raster, l.a), b = taktNr(S.raster, Math.max(0, schlagZeit(S.raster, Math.round(schlagIndex(S.raster, l.b)) - 1) + .001)), k = (x, ganz) => x.schlag === ganz ? x.nr : x.nr + '.' + x.schlag; return ['Takt ' + k(a, 1), 'bis ' + k(b, S.raster.takt)]; }
function schleifeBild() { const l = S.set.loop, w = $('spuren').clientWidth, da = l.b > l.a; $('schleife').hidden = !da; $('schleife').classList.toggle('aus', !l.on); $('schleife').style.left = l.a / S.dur * w + 'px'; $('schleife').style.width = (l.b - l.a) / S.dur * w + 'px'; $('loopleiste').hidden = !da; $('loopleiste').classList.toggle('aus', !l.on); [$('aw').textContent, $('bw').textContent] = loopText(l); $('tipp').hidden = da || merk.get('loop-bekannt', false); }
function schleife() { const l = S.set.loop; Ton.send('setLoop', l.a * Ton.rate, l.b * Ton.rate, l.on && l.b > l.a); $('loop').setAttribute('aria-pressed', l.on); wartet(null); schleifeBild(); }
function loopen(a, b) { const l = S.set.loop; if (rastet() && b - a < taktLang() * .5) b = schlagZeit(S.raster, Math.round(schlagIndex(S.raster, a)) + S.raster.takt); l.a = Math.max(0, a); l.b = Math.min(S.dur, Math.max(b, a + LOOPMIN)); l.on = true; merk.set('loop-bekannt', true); schleife(); sichern(); zu(); melde(lauf.playing ? 'Loop läuft' : 'Loop ist gesetzt, jetzt abspielen'); }
function wartet(t) { S.ab = t; $('loop').classList.toggle('wartet', t != null); $('looptext').textContent = t != null ? 'Ende hier' : 'Loop'; }
$('loop').onclick = () => {
  const l = S.set.loop; if (S.ab != null) { const a = S.ab, b = einrasten(hoere()); if (b < a + LOOPMIN) { wartet(null); return melde('Das Ende muss nach dem Anfang liegen'); } return loopen(a, b); }
  if (l.on) { l.on = false; schleife(); sichern(); return melde('Loop aus'); } if (l.b > l.a) return loopen(l.a, l.b); loopWahl();
};
$('loopmehr').onclick = () => loopWahl();
function loopWahl() {
  const l = S.set.loop, R = rastet() ? S.raster : null, m = S.markers, lang = S.raster ? taktLang() : S.bpm ? 240 / S.bpm : 0, i0 = R && ersteEins(R) + Math.max(0, takt(lauf.pos) - 1) * R.takt, p = R ? Math.max(0, schlagZeit(R, i0)) : lauf.pos, ende = n => R ? schlagZeit(R, i0 + n * R.takt) : p + lang * n, ab = R ? 'Takt ' + takt(p + .01) : zeit(p), teil = (x, i) => [x.t, m[i + 1]?.t ?? S.dur];
  fenster('Welche Stelle wiederholen?', [m.length ? el('div', { className: 'liste' }, m.map((x, i) => { const [a, b] = teil(x, i); return b - a < LOOPMIN ? null : knopf(`${x.name}, ${zeit(a)} bis ${zeit(b)}`, () => loopen(a, b), l.on && Math.abs(l.a - a) < .05 && Math.abs(l.b - b) < .05 ? 'an' : ''); })) : null,
    el('div', { className: 'liste' }, lang ? knopf(`4 Takte ab ${ab}`, () => loopen(p, ende(4))) : knopf(`10 Sekunden ab ${zeit(p)}`, () => loopen(p, p + 10)), lang ? knopf(`8 Takte ab ${ab}`, () => loopen(p, ende(8))) : null, knopf('Nach Gehör: hier ist der Anfang', () => { l.on = false; schleife(); wartet(einrasten(hoere())); zu(); if (!lauf.playing) spielen(); melde('Am Ende der Stelle auf „Ende hier“ tippen'); })),
    S.raster ? knopf('Auf Takte einrasten: ' + (R ? 'an' : 'aus'), () => { merk.set('rasten', !merk.get('rasten', true)); schleifeBild(); loopWahl(); }, R ? 'haupt' : '') : null, knopf('Jede Runde etwas schneller: ' + (S.set.steigern ? 'an' : 'aus'), e => { S.set.steigern = !S.set.steigern; e.target.textContent = 'Jede Runde etwas schneller: ' + (S.set.steigern ? 'an' : 'aus'); e.target.classList.toggle('haupt', S.set.steigern); sichern(); }, S.set.steigern ? 'haupt' : ''), el('p', { className: 'klein', textContent: 'Am schnellsten geht es, wenn du oben mit dem Finger über die Stelle wischst. „Etwas schneller“ hebt das Tempo pro Runde um 2 %, bis das Original erreicht ist.' }), l.b > l.a ? knopf('Loop entfernen', () => { l.a = l.b = 0; l.on = false; schleife(); sichern(); zu(); }, 'weg') : null]);
}
// Anfang und Ende verschieben: taktweise, ohne Raster in Zehntelsekunden. Gedrückt halten läuft weiter
for (const [id, k, d] of [['a-', 'a', -.1], ['a+', 'a', .1], ['b-', 'b', -.1], ['b+', 'b', .1]]) {
  let t; const b = $(id), schritt = () => { const l = S.set.loop, R = rastet() ? S.raster : null, v = R ? naheEins(R, schlagZeit(R, schlagIndex(R, l[k]) + Math.sign(d) * R.takt)) : Math.round((l[k] + d) * 10) / 10, M = R ? taktLang() * .9 : LOOPMIN; if (k === 'a' ? v > l.b - M : v < l.a + M) return; l[k] = k === 'a' ? Math.max(0, Math.min(v, l.b - LOOPMIN)) : Math.min(S.dur, Math.max(v, l.a + LOOPMIN)); schleifeBild(); }, aus = () => { if (t) { clearTimeout(t); t = null; schleife(); sichern(); } };
  b.onpointerdown = e => { b.setPointerCapture(e.pointerId); schritt(); const weiter = () => { schritt(); t = setTimeout(weiter, rastet() ? 220 : 70); }; t = setTimeout(weiter, 450); }; b.onpointerup = b.onpointercancel = aus; b.oncontextmenu = e => e.preventDefault(); b.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); schritt(); schleife(); sichern(); } };
}
function stellen() {
  S.markers.sort((a, b) => a.t - b.t); S.hier = null;
  $('stellen').replaceChildren(...S.markers.map(m => { const b = el('button', { textContent: m.name, onclick: () => { if (b.lang) { b.lang = false; return; } spring(m.t); }, stelle: m }); let t; b.onpointerdown = () => { t = setTimeout(() => { b.lang = true; stelleBearbeiten(m); }, 550); }; b.onpointerup = b.onpointerleave = b.onpointercancel = () => clearTimeout(t); b.oncontextmenu = e => e.preventDefault(); return b; }), el('button', { className: 'plus', textContent: '+ Stelle', onclick: () => stelleBearbeiten(null) })); male();
}
function stelleBearbeiten(m) {
  const t = m ? m.t : rastet() ? naheEins(S.raster, hoere()) : hoere(), wo = S.raster && !S.raster.hand ? 'Takt ' + takt(t + .01) : zeit(t), n = el('input', { value: m?.name || '', placeholder: 'Zum Beispiel Refrain', maxLength: 24 }), ok = name => { name = name.trim(); if (!name) return n.focus(); if (m) m.name = name; else S.markers.push({ t, name }); stellen(); sichern(); zu(); };
  n.onkeydown = e => { if (e.key === 'Enter') ok(n.value); };
  fenster(m ? 'Stelle bei ' + wo : 'Neue Stelle bei ' + wo, [el('label', {}, 'Name', n), m ? null : el('div', { className: 'knoepfe' }, ['Intro', 'Strophe', 'Bridge', 'Refrain', 'Solo', 'Schluss'].map(x => knopf(x, () => { const k = S.markers.filter(q => q.name.startsWith(x)).length; ok(k ? x + ' ' + (k + 1) : x); }))), el('div', { className: 'knoepfe' }, m ? knopf('Als Loop', () => { const i = S.markers.indexOf(m); loopen(m.t, S.markers[i + 1]?.t ?? S.dur); }) : null, m ? knopf('Löschen', () => { S.markers = S.markers.filter(x => x !== m); stellen(); sichern(); zu(); }, 'weg') : knopf('Abbrechen', zu), knopf('Speichern', () => ok(n.value), 'haupt'))]);
}
// ---------------------------------------------------------------- Takte und Klick
function raster() { const R = S.raster; if (R) { const l = rasterListe(R, S.dur, Ton.rate); Ton.send('setGrid', l.b, l.hi); } else Ton.send('setGrid', null); klang(); }
function neuesRaster(R) { S.raster = R; laufNeu(); if (R) S.bpm = Math.round(R.bpm * 10) / 10; raster(); tempo(); schleifeBild(); male(); zeigPos(); sichern(); }
function takteMenue() {
  const R = S.raster; if (!R) return fenster('Klick und Takte', [el('p', { textContent: 'In diesem Song ist kein gleichmäßiger Takt zu finden. Trag das Tempo ein, dann kannst du die Eins selbst antippen.' }), el('div', { className: 'knoepfe' }, knopf('Abbrechen', zu), knopf('Tempo eintragen', () => bearbeite(), 'haupt'))]);
  S.probe = true; klang(); const los = knopf('', () => { spielen(); }), lebt = setInterval(() => { if (!$('fenster').open || !S) return clearInterval(lebt); los.textContent = lauf.playing ? 'Anhalten' : 'Song abspielen'; const n = $('schlaege'); if (n && lauf.playing && !(lauf.wait > 0)) { const q = Math.floor(schlagIndex(S.raster, hoere()) + .02), k = imTakt(S.raster, q); [...n.children].forEach((x, i) => x.classList.toggle('an', i === k)); } }, 40);
  const eins = knopf('Hier ist die Eins', () => { if (!lauf.playing || lauf.wait > 0) return melde('Erst den Song abspielen'); const r = S.raster, t = hoere(); if (r.hand) neuesRaster({ ...r, t0: t % (r.per * r.takt), eins: 0 }); else neuesRaster({ ...r, eins: imTakt({ ...r, eins: 0 }, Math.round(schlagIndex(r, t))) }); melde('Die Eins sitzt jetzt hier'); }, 'eins'), punkte = () => { $('schlaege')?.replaceChildren(...Array.from({ length: S.raster.takt }, (_, i) => el('i', { textContent: i + 1 }))); };
  const art = el('select', {}, [[2, '2 Schläge'], [3, '3 Schläge (Walzer)'], [4, '4 Schläge (4/4)'], [5, '5 Schläge'], [6, '6 Schläge (6/8)'], [7, '7 Schläge']].map(([v, t]) => el('option', { value: v, textContent: t }))); art.value = R.takt; art.onchange = () => { const r = S.raster, n = +art.value; neuesRaster({ ...r, takt: n, eins: ((r.eins % n) + n) % n }); punkte(); };
  const lage = d => { neuesRaster(rasterSchieb(S.raster, d)); melde('Klick 10 ms ' + (d < 0 ? 'früher' : 'später')); }, mal = f => { const b = S.raster.bpm * f; if (b < 35 || b > 320) return; neuesRaster(rasterMal(S.raster, f)); melde(Math.round(S.bpm) + ' BPM'); };
  fenster('Klick und Takte', [el('p', { textContent: 'Spiel den Song ab und tippe einmal genau auf die Eins. Danach passen Klick, Einzähler und Loops.' }), el('div', { id: 'schlaege', ariaHidden: 'true' }), el('div', { className: 'knoepfe' }, los, eins), el('label', {}, 'Taktart', art),
    el('div', { className: 'knoepfe' }, knopf('Halb so schnell', () => mal(.5)), knopf('Doppelt so schnell', () => mal(2))), el('div', { className: 'knoepfe' }, knopf('Klick früher', () => lage(-.01)), knopf('Klick später', () => lage(.01))),
    el('p', { className: 'klein', textContent: R.schlaege ? 'Dieser Song ist ohne Klick eingespielt. Das Raster folgt der Band.' : R.hand ? 'Der Takt ließ sich nicht selbst finden. Er läuft im eingetragenen Tempo.' : `Der Song läuft gleichmäßig mit ${String(Math.round(R.bpm * 100) / 100).replace('.', ',')} BPM.` }), el('div', { className: 'knoepfe' }, knopf('Fertig', zu, 'haupt'))], () => { clearInterval(lebt); if (S) { S.probe = false; klang(); } }); punkte();
}

// ---------------------------------------------------------------- Akkorde und Text laufen mit
let B = null, A = null, hierT = -1, hierZ = -1, bandAlt = '', handBis = 0, mit = null, versetze = x => x; const wenigerBewegung = matchMedia('(prefers-reduced-motion: reduce)');
// Ansichten des Blatts: Blatt, Griffe für die Gitarre, Noten fürs Schlagzeug. Ohne eigene Wahl richtet sie sich danach, was du spielst.
const trommelspur = () => S.stems.find(s => s.ins === 'Schlagzeug'), trommler = () => ich?.ins === 'Schlagzeug' && !!(S.noten || (trommelspur() && !imRahmen));
function ansichten() { return ['blatt', B?.akkorde.length ? 'griffe' : null, S.noten || trommler() ? 'noten' : null].filter(x => x && (x !== 'blatt' || S.notes)); }
function ansicht() { const a = ansichten(), w = merk.get('ansicht', null) || { Gitarre: 'griffe', Schlagzeug: 'noten' }[ich?.ins] || 'blatt'; return a.includes(w) ? w : a[0] || 'blatt'; }
// um so viele Halbtöne stehen die Akkorde anders da als im Blatt: andere Tonart und, bei den Griffen, der Kapodaster
const gezeigt = () => (S.set.semis || 0) - (ansicht() === 'griffe' ? kapo() : 0);
$('reiter').onclick = e => { const v = e.target.dataset?.v; if (!v) return; merk.set('ansicht', v); zeigText(); };
function zeigText() {
  B = zerlege(S.notes, S.markers); const v = ansicht(), alle = ansichten(), da = !!S.notes || alle.length > 0; $('reiter').hidden = alle.length < 2; for (const b of $('reiter').children) { b.hidden = !alle.includes(b.dataset.v); b.classList.toggle('an', b.dataset.v === v); b.setAttribute('aria-pressed', b.dataset.v === v); } $('griffe').hidden = v !== 'griffe'; $('text').hidden = v === 'noten'; $('noten').hidden = v !== 'noten'; $('blatt').dataset.v = v; griffAlt = '';
  $('blatt').hidden = !da; $('blattneu').hidden = !!S.notes; $('teil').hidden = true; document.querySelector('.spalten').classList.toggle('mitblatt', da); $('text').style.setProperty('--tg', merk.get('schrift', 18) + 'px');
  const art = schreibArt = schreibweise(B.akkorde, S.key), semis = gezeigt(); versetze = a => versetzt(a, semis, art, S.key);
  $('text').replaceChildren(...B.zeilen.map(z => { const d = z.dom = blattzeile(z); if (z.art === 'takte' || z.art === 'text') d.onclick = e => mit ? tippe(z.n) : zurZeile(z.n, z.zdom ? z.zdom.findIndex(c => c.contains(e.target)) : -1); return d; })); if (v !== 'noten') NB = null; grossZeigen(); laufNeu();
}
function blattzeile(z) {
  if (z.art === 'leer') return el('div', { className: 'leer' }); if (z.art === 'kopf') return el('h4', { textContent: z.name });
  if (z.art === 'takte') { z.zdom = z.zellen.map(w => el('span', { className: 'takt' }, w.map(x => el('b', { textContent: (istAkkord(x, true) ? versetze(x) : x).replace(/\?$/, ''), className: x.endsWith('?') ? 'fraglich' : '' })))); const d = el('div', { className: 'z takte' }, z.zdom, z.mal > 1 ? el('span', { className: 'mal', textContent: '× ' + z.mal }) : null); d.style.setProperty('--n', Math.min(4, z.zellen.length)); return d; }
  // jedes Wort bleibt mit seinen Akkorden zusammen, umbrochen wird nur dazwischen
  const hat = z.seg.some(s => s[0]), d = el('div', { className: 'z text' + (hat ? ' mitakk' : '') }); let wort = null; const neu = () => { wort = el('span', { className: 'wort' }); d.append(wort); }; neu();
  for (const [akk, txt] of z.seg) { const st = txt.match(/\s*\S+\s*|\s+/g) || ['']; st.forEach((t, i) => { if (i || (wort.childNodes.length && /\s$/.test(wort.textContent))) neu(); wort.append(!i && akk ? el('span', { className: 'seg' }, el('b', { textContent: istAkkord(akk, true) ? versetze(akk) : akk }), el('span', { textContent: t || '\u00a0' })) : hat ? el('span', { className: 'seg', textContent: t }) : t); }); }
  return d;
}
// Zeiten neu ausrechnen: nach Änderungen an Text, Stellen oder Taktraster
function laufNeu() {
  if (!S || !B) return; A = S.notes && !(mit && !S.zeiten?.length) ? ablauf(B, S) : { takte: [], zeilen: [], art: null }; hierT = hierZ = -1; bandAlt = ''; for (const z of B.zeilen) { z.dom?.classList.remove('hier', 'dran'); z.zdom?.forEach(c => c.classList.remove('hier')); }
  for (const z of B.zeilen) if (z.art === 'text') z.dom?.classList.toggle('fraglich', A.zeilen.some(x => x.n === z.n && x.u));
  const noten = ansicht() === 'noten'; if (noten && !$('noten').hidden) notenZeig(); $('akkord').hidden = noten || !A.takte.length; document.querySelector('.blattkopf h3').hidden = noten ? !!NB : !!A.takte.length; document.querySelector('.blattkopf h3').textContent = noten ? 'Schlagzeug' : 'Akkorde und Text'; $('mitlaufen').hidden = noten || !!mit || !!A.art || !tippbar(B).length; $('mitlaufen').textContent = gesangsspuren().length && B.zeilen.some(z => z.art === 'text') ? 'Zeilen in der Gesangsspur suchen' : 'Soll der Text mitlaufen? Einmal mittippen'; mitlauf(lauf.pos);
}
function mitlauf(p) {
  if (NB) notenLauf(p);
  if (!A || !S?.notes) return; const t = beiZeit(A.takte, p + .03), z = beiZeit(A.zeilen, p + .1); let neu = null;
  if (t !== hierT) { const x = A.takte[hierT], y = A.takte[t]; if (x) { B.zeilen[x.n].zdom[x.k].classList.remove('hier'); B.zeilen[x.n].dom.classList.remove('hier'); } if (y) { B.zeilen[y.n].zdom[y.k].classList.add('hier'); B.zeilen[y.n].dom.classList.add('hier'); if (!x || x.n !== y.n || hierT > t) neu = B.zeilen[y.n].dom; } hierT = t; }
  if (z !== hierZ) { const x = A.zeilen[hierZ], y = A.zeilen[z]; if (x) B.zeilen[x.n].dom.classList.remove('hier'); if (y) neu = B.zeilen[y.n].dom, neu.classList.add('hier'); hierZ = z; }
  if (A.takte.length) { const a = akkordJetzt(A.takte, p + .03), R = S.raster, rest = a?.dann ? Math.min(R.takt, Math.ceil((a.um - p) / R.per - .06)) : 0, key = a ? a.jetzt + '>' + a.dann + rest : ''; if (!$('griffe').hidden) griffLauf(a); if (key !== bandAlt) { bandAlt = key; const [b, s, i] = $('akkord').children, w = x => (x && x !== '–' ? versetze(x) : x || '').replace(/\?$/, ''); b.textContent = a ? w(a.jetzt) || '–' : '–'; b.classList.toggle('lang', b.textContent.length > 4); s.textContent = a?.dann ? 'dann ' + (a.dann === '–' ? 'Pause' : w(a.dann)) : ''; if (i.childNodes.length !== R.takt) i.replaceChildren(...Array.from({ length: R.takt }, () => el('u'))); [...i.children].forEach((u, q) => u.classList.toggle('an', q < rest)); } } else if (!$('griffe').hidden) griffLauf(null);
  if (mit) { const n = naechsteZeile(p); if (n !== mit.n) { if (mit.n != null) B.zeilen[mit.n]?.dom.classList.remove('dran'); mit.n = n; neu = n == null ? null : B.zeilen[n].dom; neu?.classList.add('dran'); } } else if (neu) { const zt = A.takte[hierT], zz = A.zeilen[hierZ], o = zt && B.zeilen[zt.n].dom, u = zz && B.zeilen[zz.n].dom; neu = u && o ? (u.offsetTop - o.offsetTop > 0 && u.offsetTop - o.offsetTop < $('text').clientHeight * .4 ? o : u) : u || o; }
  if (neu) rolle_blatt(neu);
}
// die aktuelle Zeile bleibt im oberen Drittel. Wer selbst scrollt, hat fünf Sekunden Ruhe.
function rolle_blatt(d, c = $('text')) { if (c.scrollHeight <= c.clientHeight + 4 || performance.now() < handBis) return; c.scrollTo({ top: d.offsetTop - c.clientHeight * .3, behavior: wenigerBewegung.matches || !lauf.playing ? 'auto' : 'smooth' }); }
for (const e of ['wheel', 'touchmove']) for (const k of ['text', 'noten']) $(k).addEventListener(e, () => { handBis = performance.now() + 5000; }, { passive: true });
function zurZeile(n, k) { const l = A.zeilen.some(x => x.n === n) ? A.zeilen : A.takte, w = l.filter(x => x.n === n && (k < 0 || x.k == null || x.k === k)); if (!w.length) return; const p = lauf.pos, x = w.reduce((a, b) => Math.abs(b.t - p) < Math.abs(a.t - p) ? b : a); handBis = 0; spring(x.t + .001); }
function grossZeigen() { const g = !!S && !$('blatt').hidden && (!!mit || merk.get('gross', false)); $('song').classList.toggle('gross', g); $('gross').setAttribute('aria-pressed', g); $('gross').setAttribute('aria-label', g ? 'Pult wieder zeigen' : 'Blatt groß'); male(); schleifeBild(); }
$('gross').onclick = () => { merk.set('gross', !merk.get('gross', false)); grossZeigen(); hierT = hierZ = -1; laufNeu(); };
for (const [id, d] of [['kleiner', -2], ['groesser', 2]]) $(id).onclick = () => { if (NB) { merk.set('notengroesse', Math.max(.4, Math.min(2.6, Math.round((merk.get('notengroesse', 1) + Math.sign(d) * .15) * 100) / 100))); return notenBreite(); } merk.set('schrift', Math.max(13, Math.min(40, merk.get('schrift', 18) + d))); zeigText(); };

// Mittippen: Song läuft, bei jeder neuen Zeile einmal tippen
const festeTakte = () => passend(B, S.zeiten || []).some(x => x.a && B.zeilen[x.n].art === 'takte'), tippListe = () => festeTakte() ? tippbar(B).filter(n => B.zeilen[n].art === 'text') : tippbar(B), istTipp = x => !(x.a && B.zeilen.find(z => z.i === x.z)?.art === 'takte');
function naechsteZeile(p) { const l = tippListe(), v = passend(B, S.zeiten || []).filter(x => x.t <= p + .35 && l.includes(x.n)).at(-1); return v ? l[l.indexOf(v.n) + 1] ?? null : l[0]; }
function mittippen() {
  zu(); if (!tippListe().length) return festeTakte() ? textEinfuegen() : blattSchreiben(); S.set.loop.on = false; schleife(); if (lauf.playing) Ton.send('pause'); S.zeiten ||= []; mit = { ab: 0, n: null }; spring(0); $('mittippen').hidden = false; grossZeigen(); laufNeu(); tippKnopf(); handBis = 0;
  if (!merk.get('mittippen', false)) { merk.set('mittippen', true); fenster('Einmal mittippen', [el('p', { textContent: 'Der Song läuft, und du tippst am Anfang jeder Zeile auf „Nächste Zeile“. Die nächste ist umrandet.' }), el('p', { textContent: 'Kommt eine Zeile noch einmal, etwa beim zweiten Refrain, tippst du direkt auf die Zeile im Blatt.' }), el('p', { textContent: 'Vertan? „Zurück“ springt ein paar Sekunden vor die letzte Zeile.' }), el('div', { className: 'knoepfe' }, knopf('Verstanden', zu, 'haupt'))]); }
}
function tippKnopf() { if (mit) $('tippzeile').textContent = lauf.playing ? 'Nächste Zeile' : 'Song abspielen'; }
function tippe(n) {
  if (n == null) return melde('Das war die letzte Zeile. Kommt noch eine Wiederholung, tippe auf die Zeile im Blatt.'); if (!lauf.playing || lauf.wait > 0) return melde('Erst den Song abspielen');
  if (!tippListe().includes(n)) { const b = B.teile.flatMap(t => t.bloecke).find(b => b.takte.includes(n)); n = b?.text[0]; if (n == null) return; }
  const z = B.zeilen[n], p = hoere(), t = z.art === 'takte' && S.raster ? naheEins(S.raster, p) : Math.max(0, Math.round((p - .15) * 100) / 100);
  S.zeiten = S.zeiten.filter(x => !istTipp(x) || (!(x.t > mit.ab - .05 && x.t <= p + .4) && Math.abs(x.t - t) > .3)); { const nah = S.zeiten.filter(x => x.a && x.z === z.i && istTipp(x) && Math.abs(x.t - t) < 30).sort((x, y) => Math.abs(x.t - t) - Math.abs(y.t - t))[0]; if (nah) S.zeiten = S.zeiten.filter(x => x !== nah); } // ersetzt, was die App an dieser Stelle gefunden hatte
  S.zeiten.push({ t, z: z.i, s: z.roh }); S.zeiten.sort((a, b) => a.t - b.t); mit.ab = Math.max(p, t) + .1; mit.n = null; handBis = 0; laufNeu(); sichern();
}
$('tippzeile').onclick = () => { if (!lauf.playing) { if (lauf.pos >= S.dur - .5) spring(0); spielen(); } else tippe(naechsteZeile(Math.max(hoere(), mit.ab - .1))); };
$('tippweg').onclick = () => { const p = hoere(), v = S.zeiten.filter(x => istTipp(x) && x.t <= p + .5).at(-1); if (!v) return spring(0); S.zeiten = S.zeiten.filter(x => x !== v); mit.n = null; laufNeu(); spring(Math.max(0, v.t - 4)); sichern(); };
function tippEnde(still) { if (!mit) return; mit = null; $('mittippen').hidden = true; if (!S) return; if (lauf.playing) Ton.send('pause'); const da = S.zeiten?.length; if (!da) S.zeiten = null; grossZeigen(); laufNeu(); sichern(true); if (!still) melde(da ? 'Der Text läuft jetzt mit' : 'Es wurde nichts getippt'); }
$('tippfertig').onclick = () => { tippEnde(); spring(0); };
$('mitlaufen').onclick = () => gesangsspuren().length && B.zeilen.some(z => z.art === 'text') ? textEinfuegen() : mittippen();
$('blattneu').onclick = () => fenster('Akkorde und Text', [el('p', { textContent: 'Die App kann das Blatt für dich füllen. Du kannst auch alles selbst schreiben.' }), knopf('Akkorde finden', () => akkordeFinden(), 'haupt'), knopf('Text einfügen', () => textEinfuegen(), 'blech'), imRahmen || S.demo ? null : knopf('Text erkennen', () => textErkennen(), 'blech'), knopf('Selbst schreiben', () => blattSchreiben(), 'blech'), trommelspur() && !S.noten && !S.demo && !imRahmen ? knopf('Schlagzeugnoten schreiben lassen', () => notenSuchen(), 'blech') : null, el('div', { className: 'knoepfe' }, knopf('Abbrechen', zu))]);
$('mitmenue').onclick = () => {
  if (mit) return; if (ansicht() === 'noten') return notenMenue(); const a = A?.art; fenster('Akkorde und Text', [el('p', { textContent: a === 'takte' ? 'Die Akkorde laufen im Takt mit, weil im Blatt Taktstriche stehen.' : a === 'verteilt' ? 'Die Zeilen sind gleichmäßig auf den Song verteilt. Passt das nicht genau, tippst du sie einmal mit.' : a === 'gefunden' ? 'Das Blatt läuft so mit, wie die App es im Song gefunden hat. Korrigierst du im Blatt, bleiben die Zeiten erhalten.' : a === 'getippt' ? 'Das Blatt läuft so mit, wie es getippt wurde. Zum Verbessern einfach noch einmal mittippen, auch nur ab einer bestimmten Stelle.' : 'Damit das Blatt mitläuft, tippst du beim Abspielen einmal jede Zeile an.' }), el('p', { className: 'klein', textContent: 'Tippst du beim Spielen auf eine Zeile oder einen Takt, springt der Song dorthin. Änderst du die Tonart, ändern sich die Akkorde mit.' }),
    unsichere() ? knopf(`Unsichere Akkorde prüfen (${unsichere()})`, () => akkordePruefen(), 'haupt') : null, A.zeilen.some(x => B.zeilen[x.n].art === 'text') && gesangsspuren().length ? knopf('Textzeilen durchgehen', () => textDurchgehen(), S.textRoh && !unsichere() ? 'haupt' : 'blech') : null, el('div', { className: 'knoepfe' }, knopf('Akkorde finden', () => akkordeFinden()), knopf('Text einfügen', () => textEinfuegen())), imRahmen || S.demo ? null : el('div', { className: 'knoepfe' }, knopf('Text erkennen', () => textErkennen())), el('div', { className: 'knoepfe' }, knopf('Einmal mittippen', mittippen), knopf('Blatt bearbeiten', () => blattSchreiben())), imRahmen ? null : el('div', { className: 'knoepfe' }, knopf('Als PDF', () => alsPdf())), trommelspur() && !S.noten && !S.demo && !imRahmen ? knopf('Schlagzeugnoten schreiben lassen', () => notenSuchen(), 'blech') : null, S.zeiten?.length && a !== 'gefunden' ? knopf('Getippte Zeiten löschen', () => { S.zeiten = null; laufNeu(); sichern(true); zu(); melde('Zeiten gelöscht'); }, 'weg') : null]);
};
const BLATTHILFE = 'Mit Taktstrichen laufen Akkorde von selbst mit: E7 | A7 | H7 | E7. Eine Überschrift wie „Refrain“ gehört zur Stelle mit demselben Namen.';
function neuesBlatt(t) { S.zeiten = umziehen(S.notes, t, S.zeiten); S.notes = t; }
function blattSchreiben() { const n = el('textarea', { className: 'noten', value: S.notes, placeholder: 'Strophe\nE7 | A7 | E7 | E7\n\nRefrain\nA7 | H7 | E7 | E7', spellcheck: false, autocapitalize: 'off' }); fenster('Akkorde und Text', [n, el('p', { className: 'klein', textContent: BLATTHILFE }), el('div', { className: 'knoepfe' }, knopf('Abbrechen', zu), knopf('Speichern', () => { neuesBlatt(n.value.trimEnd()); zu(); zeigText(); sichern(true); }, 'haupt'))]); }

// ---------------------------------------------------------------- Bearbeiten und weitergeben
$('mehr').onclick = () => bearbeite(false);
function bearbeite(neu) {
  const t = el('input', { value: S.title, maxLength: 60 }), b = el('input', { type: 'number', inputMode: 'decimal', min: 40, max: 260, step: .1, value: S.bpm || '' }), k = el('select', {}, el('option', { value: '', textContent: 'unbekannt' }), [false, true].flatMap(moll => TON.map((_, root) => el('option', { value: root + (moll ? 'm' : ''), textContent: tonart({ root, moll }) })))), n = el('textarea', { className: 'noten', value: S.notes, placeholder: 'E7 | A7 | E7 | E7', spellcheck: false }); k.value = S.key ? S.key.root + (S.key.moll ? 'm' : '') : '';
  let tips = []; const tipp = knopf('Tippen', () => { const j = performance.now(); if (tips.length && j - tips.at(-1) > 2000) tips = []; tips.push(j); if (tips.length > 3) b.value = Math.round(60000 * (tips.length - 1) / (j - tips[0]) * 10) / 10; });
  const sp = S.stems.map(st => { const name = el('input', { value: st.name, maxLength: 24, ariaLabel: 'Name der Spur' }), ins = el('select', { ariaLabel: 'Instrument' }, INSTRUMENTE.map(([x]) => el('option', { value: x, textContent: x }))); ins.value = st.ins; ins.onchange = () => { if (INSTRUMENTE.some(([x]) => x === name.value) || !name.value) name.value = ins.value; }; return { st, name, ins, dom: el('div', { className: 'spur' }, name, ins) }; });
  const fertig = async () => { S.title = t.value.trim() || S.title; const bpm = Math.max(0, Math.min(260, parseFloat(String(b.value).replace(',', '.')) || 0)), neuBpm = Math.abs(bpm - S.bpm) > .05 || (bpm && !S.raster); S.bpm = bpm; S.key = k.value ? { root: parseInt(k.value), moll: k.value.endsWith('m') } : null; neuesBlatt(n.value.trimEnd()); sp.forEach(({ st, name, ins }, i) => { st.name = name.value.trim() || ins.value; st.ins = ins.value; Ton.send('setDrums', i, ['Schlagzeug', 'Klick'].includes(st.ins)); }); S.fertig = true; $('titel').textContent = S.title; zeigText(); kanaele(); klang(); rolleZeigen(); tempo(); male(); sichern(true); if (neuBpm) await rasterMit(bpm); };
  fenster(neu ? 'Passt das so?' : 'Song bearbeiten', [neu ? el('p', { className: 'klein', textContent: 'Tempo, Takt und Tonart sind geschätzt. Hör kurz nach und korrigiere sie, falls nötig.' }) : null, el('label', {}, 'Titel', t), el('div', { className: 'zwei' }, el('label', {}, 'Tempo (BPM)', el('div', { className: 'bpm' }, b, tipp)), el('label', {}, 'Tonart', k)), S.raster ? knopf('Takte prüfen: Wo ist die Eins?', async () => { await fertig(); takteMenue(); }) : null, el('label', {}, 'Spuren', el('div', { className: 'liste' }, sp.map(x => x.dom))), S.stems.length === 1 && !S.demo && !imRahmen ? knopf('In Spuren zerlegen', async () => { await fertig(); trennFenster(S); }) : null, el('label', {}, 'Akkorde und Text', n), el('p', { className: 'klein', textContent: BLATTHILFE }),
    el('div', { className: 'knoepfe' }, knopf('Speichern', async () => { zu(); await fertig(); }, 'haupt'), S.demo || imRahmen ? null : knopf('Weitergeben', async () => { await fertig(); weitergeben([S]); })), imRahmen || neu ? null : knopf('Als PDF', async () => { await fertig(); alsPdf(); }), S.demo ? knopf('Beispiel ausblenden', () => { merk.set('demo-weg', true); songs = songs.filter(x => x !== S); zu(); $('zurueck').click(); }, 'weg') : knopf('Song löschen', () => weg(S), 'weg')]);
}
// Tempo von Hand geändert: Schläge mit dieser Vorgabe neu suchen
async function rasterMit(bpm) {
  const s = S; if (!bpm) { neuesRaster(null); s.bpm = 0; tempo(); return; } if (s.demo) return neuesRaster({ ...nurBpm(bpm) }); lade('Takte suchen'); await atmen(); let R = null;
  const alt = s.raster && !s.raster.hand ? schlagZeit(s.raster, ersteEins(s.raster)) : null;
  try { const roh = []; for (const st of s.stems) roh.push(await Ton.decode(await Lager.file(s.id + '/' + st.id), st)); R = suchtRaster(s, roh, bpm); if (R && Math.abs(R.bpm / bpm - 1) > .012) R = null; if (R && alt != null) R.eins = imTakt({ ...R, eins: 0 }, Math.round(schlagIndex(R, alt))); } catch (e) { console.warn(e); }
  lade(null); if (S === s) { neuesRaster(R || nurBpm(bpm)); if (!R) melde('Bitte einmal auf die Eins tippen: Kanal „Klick“'); }
}
const GROSS = /\.(wav|aiff?|caf|flac)$/i;
$('setliste').onclick = () => {
  const alle = songs.filter(s => !s.demo), weg = new Set(), anz = el('p', { className: 'klein' }), zeig = () => { anz.textContent = `${alle.length - weg.size} von ${alle.length} Songs in einer Datei. Die Reihenfolge bleibt, auch Stellen, Takte und Akkorde sind dabei.`; };
  zeig(); fenster('Setliste weitergeben', [anz, el('div', { className: 'liste haken' }, alle.map(s => { const k = knopf(s.title, () => { weg.has(s) ? weg.delete(s) : weg.add(s); k.classList.toggle('an', !weg.has(s)); k.setAttribute('aria-pressed', !weg.has(s)); zeig(); }, 'an'); return k; })), el('div', { className: 'knoepfe' }, knopf('Abbrechen', zu), knopf('Packen', () => { const l = alle.filter(s => !weg.has(s)); if (l.length) weitergeben(l); }, 'haupt'))]);
};
async function weitergeben(liste) {
  const rein = n => n.replace(/[^\wäöüÄÖÜß -]/g, '').trim() || 'Song', mehrere = liste.length > 1; let gespart = 0;
  try {
    zu(); await Ton.start(); const teile = [], alleSt = liste.reduce((n, s) => n + s.stems.length, 0); let nr = 0;
    for (const [k, s] of liste.entries()) {
      const dir = mehrere ? String(k + 1).padStart(2, '0') + ' ' + rein(s.title) + '/' : '', stems = [], namen = {};
      for (const st of s.stems) {
        const key = s.id + '/' + st.id; let f = await Lager.file(key); const kurz = `${s.title}: ${st.name}`; lade(kurz, nr / alleSt); await atmen();
        // große Dateien einmal verkleinern, danach liegen sie auch auf diesem Gerät klein
        if (GROSS.test(st.file || '') || f.size / Math.max(1, s.dur) > 45000) try {
          const d = await Ton.decode(f, st), sek = d.l.length / Ton.rate, neu = await verkleinere(d, Ton.rate, a => lade(kurz + ' wird verkleinert', (nr + a) / alleSt));
          if (neu.size < f.size * .8) { gespart += f.size - neu.size; await Lager.putFile(key, neu); f = neu; st.vor = true; st.sek = sek; st.file = (st.file || st.name).replace(/\.[a-z0-9]+$/i, '') + '.mp3'; await Lager.save(s); }
        } catch (e) { console.warn('bleibt groß', e); }
        let name = rein(st.name); namen[name] = (namen[name] || 0) + 1; if (namen[name] > 1) name += ' ' + namen[name]; name += (st.file || '').match(/\.[a-z0-9]+$/i)?.[0] || '.wav';
        stems.push({ name: st.name, ins: st.ins, vol: s.set?.vol?.[st.id] ?? st.vol ?? 1, file: name, vor: st.vor, sek: st.sek }); teile.push({ name: dir + name, blob: f }); nr++;
      }
      teile.push({ name: dir + 'song.json', blob: new Blob([JSON.stringify({ app: 'Proberaum', uid: s.uid || s.id, title: s.title, key: s.key, bpm: s.bpm, raster: s.raster, notes: s.notes, zeiten: s.zeiten || undefined, noten: s.noten || undefined, markers: s.markers, stems }, null, 1)]) });
    }
    lade('Paket wird gepackt', 0); const blob = await zip(teile, v => lade('Paket wird gepackt', v)), heute = new Date(), name = (mehrere ? `Setliste ${heute.getDate()}-${heute.getMonth() + 1}-${heute.getFullYear()}` : rein(liste[0].title)) + ' - Proberaum.zip', file = new File([blob], name, { type: 'application/zip' }); lade(null);
    const mb = n => Math.max(1, Math.round(n / 1e6)) + ' MB', geht = teilbar(file);
    fenster(mehrere ? 'Setliste ist fertig' : 'Songpaket ist fertig', [el('p', { textContent: `${name}, ${mb(blob.size)}. Schick die Datei an die Band. Dort in der App auf „Songpaket öffnen“ tippen.` }), gespart > 1e6 ? el('p', { className: 'klein', textContent: `Die Spuren sind jetzt MP3 und zusammen ${mb(gespart)} kleiner, auch auf diesem Gerät.` }) : null, el('p', { className: 'klein', textContent: 'Bitte nur innerhalb der Band weitergeben, wenn Aufnahmen anderer Künstler darin stecken.' }), el('div', { className: 'knoepfe' }, apfel && geht ? null : knopf('Sichern', () => { herunter(file); zu(); }), geht ? knopf(apfel ? 'Teilen oder sichern' : 'Teilen', () => teileDatei(file).then(ok => ok && zu()), 'haupt') : null)]);
  } catch (e) { console.warn(e); lade(null); melde('Das Packen hat nicht geklappt: ' + e.message); }
}

// ---------------------------------------------------------------- Start
(async () => {
  await Lager.open(); songs = (await Lager.list().catch(() => [])).sort((a, b) => a.order - b.order); for (const s of songs) if (beizettel(s.notes)) { s.notes = ''; delete s.zeiten; Lager.save(s).catch(() => {}); }
  if (!merk.get('demo-weg', false)) { const m = merk.get('demo', {}), d = { id: 'demo', demo: true, fertig: true, title: 'Beispiel: Blues in A', key: { root: 9, moll: false }, bpm: 104, zeiten: m.zeiten || null, noten: m.noten === undefined ? demoNoten() : m.noten, raster: m.raster || { t0: 0, per: 60 / 104, takt: 4, eins: 0, bpm: 104 }, dur: 58, stems: [['Schlagzeug', 'Schlagzeug'], ['Bass', 'Bass'], ['Gitarre', 'Gitarre'], ['Orgel', 'Orgel'], ['Solo-Gitarre', 'Gitarre']].map(([name, ins], i) => ({ id: 's' + i, name, ins, vol: 1 })), markers: m.markers || [{ t: 0, name: 'Strophe' }, { t: 12 * 240 / 104, name: 'Solo' }], notes: m.notes ?? 'A7  |  A7  |  A7  |  A7\nD7  |  D7  |  A7  |  A7\nE7  |  D7  |  A7  |  E7', set: m.set || {} }; const p = merk.get('demo-platz', 0); songs.splice(Math.min(p < 0 ? 0 : p, songs.length), 0, d); }
  zeigListe();
  let weiter = null; try { weiter = sessionStorage.getItem('weiter'); sessionStorage.removeItem('weiter'); } catch {}
  const abbruch = merk.get('trennt', null); if (abbruch) { const schon = merk.get('sparsam', false); merk.set('trennt', null); merk.set('sparsam', true); fenster('Das Zerlegen wurde unterbrochen', [el('p', { textContent: `„${abbruch}“ ist nicht fertig geworden. Die App muss dabei offen und der Bildschirm an bleiben.` }), el('p', { textContent: schon ? 'Der Speicher auf diesem Gerät reicht dafür vermutlich nicht. Zerlege den Song auf einem neueren Gerät und schick dir das Songpaket.' : 'Beim nächsten Versuch rechnet die App sparsamer, das kommt mit weniger Speicher aus.' }), el('div', { className: 'knoepfe' }, knopf('Verstanden', zu, 'haupt'))]); }
  else if (merk.get('oeffnet', null) && !weiter) { const s = songs.find(x => x.id === merk.get('oeffnet')); merk.set('oeffnet', null); if (s) gehtNicht(s, 'Beim letzten Mal ist die App beim Öffnen dieses Songs stehen geblieben. Meist reicht dann der Speicher nicht.'); }
  else if (merk.get('erkennt', null)) { const t = merk.get('erkennt'); merk.set('erkennt', null); merk.set('einkern', true); fenster('Der Text wurde nicht fertig', [el('p', { textContent: `Beim Mitschreiben von „${t}“ ist die App stehen geblieben. Sie muss dabei offen und der Bildschirm an bleiben.` }), el('p', { textContent: 'War beides der Fall, reicht der Speicher auf diesem Gerät vermutlich nicht. Schließe andere Apps, bevor du es noch einmal versuchst, oder nimm „Text einfügen“.' }), el('div', { className: 'knoepfe' }, knopf('Verstanden', zu, 'haupt'))]); }
  else if (weiter?.startsWith('text:')) { const s = songs.find(x => x.id === weiter.slice(5)); if (s) textErkennen(s); }
  else if (weiter) { const s = songs.find(x => x.id === weiter); if (s || weiter === 'neu') trennFenster(s); }
  if ('serviceWorker' in navigator && location.protocol === 'https:' && !imRahmen) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
