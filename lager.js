// Songs auf dem Gerät ablegen, Songpakete packen und öffnen (ein Paket ist eine gewöhnliche ZIP-Datei)
const Lager = {
  db: null, mem: new Map(),
  async open() {
    try { this.db = await new Promise((ok, no) => { const r = indexedDB.open('proberaum', 1); r.onupgradeneeded = () => { r.result.createObjectStore('songs', { keyPath: 'id' }); r.result.createObjectStore('dateien'); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); navigator.storage?.persist?.().catch(() => {}); }
    catch (e) { console.warn('kein Speicher', e); }
  },
  tx(store, mode, f) { return new Promise((ok, no) => { const t = this.db.transaction(store, mode), r = f(t.objectStore(store)); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error); }); },
  async list() { return this.db ? this.tx('songs', 'readonly', s => s.getAll()) : [...this.mem.values()].filter(v => v.id); },
  async save(song) { return this.db ? this.tx('songs', 'readwrite', s => s.put(JSON.parse(JSON.stringify(song)))) : this.mem.set(song.id, song); },
  // Im privaten Modus kann Safari keine Dateien ablegen, reine Daten aber schon
  async putFile(key, blob) {
    if (!this.db) return this.mem.set('f' + key, blob); const leg = v => this.tx('dateien', 'readwrite', s => s.put(v, key)), voll = e => e?.name === 'QuotaExceededError' ? Error('Der Speicher auf diesem Gerät ist voll. Lösche alte Songs oder schaffe Platz.') : e || Error('Speichern hat nicht geklappt.');
    if (!this.roh) try { return await leg(blob); } catch (e) { if (e?.name === 'QuotaExceededError') throw voll(e); this.roh = true; }
    try { return await leg({ b: await blob.arrayBuffer(), t: blob.type }); } catch (e) { throw voll(e); }
  },
  async file(key) { const v = await (this.db ? this.tx('dateien', 'readonly', s => s.get(key)) : this.mem.get('f' + key)); return v?.b instanceof ArrayBuffer ? new Blob([v.b], { type: v.t }) : v; },
  async weg(key) { return this.db ? this.tx('dateien', 'readwrite', s => s.delete(key)) : this.mem.delete('f' + key); },
  async remove(song) { if (!this.db) { for (const k of [...this.mem.keys()]) if (k.startsWith('f' + song.id + '/')) this.mem.delete(k); return this.mem.delete(song.id); } await this.tx('songs', 'readwrite', s => s.delete(song.id)); await this.tx('dateien', 'readwrite', s => s.delete(IDBKeyRange.bound(song.id + '/', song.id + '/\uffff'))); },
};

const crcT = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[i] = c; } return t; })();
function crc32(u8) { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = crcT[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

async function zip(entries, step) {
  const parts = [], dir = []; let at = 0, i = 0; const enc = new TextEncoder();
  for (const { name, blob } of entries) {
    const n = enc.encode(name), crc = crc32(new Uint8Array(await blob.arrayBuffer())), h = new DataView(new ArrayBuffer(30)), d = new DataView(new ArrayBuffer(46)), s = blob.size;
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true); h.setUint16(12, 0x5c21, true); h.setUint32(14, crc, true); h.setUint32(18, s, true); h.setUint32(22, s, true); h.setUint16(26, n.length, true);
    d.setUint32(0, 0x02014b50, true); d.setUint16(4, 20, true); d.setUint16(6, 20, true); d.setUint16(8, 0x800, true); d.setUint16(14, 0x5c21, true); d.setUint32(16, crc, true); d.setUint32(20, s, true); d.setUint32(24, s, true); d.setUint16(28, n.length, true); d.setUint32(42, at, true);
    parts.push(h, n, blob); dir.push(d, n); at += 30 + n.length + s; step?.(++i / entries.length);
  }
  const size = dir.reduce((a, b) => a + b.byteLength, 0), e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, entries.length, true); e.setUint16(10, entries.length, true); e.setUint32(12, size, true); e.setUint32(16, at, true);
  return new Blob([...parts, ...dir, e], { type: 'application/zip' });
}
async function unzip(file) {
  const tail = new DataView(await file.slice(Math.max(0, file.size - 66000)).arrayBuffer()); let p = tail.byteLength - 22; while (p >= 0 && tail.getUint32(p, true) !== 0x06054b50) p--; if (p < 0) throw Error('Das ist kein Songpaket.');
  const count = tail.getUint16(p + 10, true), size = tail.getUint32(p + 12, true), off = tail.getUint32(p + 16, true), d = new DataView(await file.slice(off, off + size).arrayBuffer()), dec = new TextDecoder(), out = []; let q = 0;
  for (let i = 0; i < count; i++) {
    const method = d.getUint16(q + 10, true), cs = d.getUint32(q + 20, true), nl = d.getUint16(q + 28, true), xl = d.getUint16(q + 30, true), cl = d.getUint16(q + 32, true), at = d.getUint32(q + 42, true), name = dec.decode(new Uint8Array(d.buffer, q + 46, nl)); q += 46 + nl + xl + cl;
    if (name.endsWith('/') || name.includes('__MACOSX') || /(^|\/)\._/.test(name)) continue;
    const h = new DataView(await file.slice(at, at + 30).arrayBuffer()), s = at + 30 + h.getUint16(26, true) + h.getUint16(28, true); let b = file.slice(s, s + cs);
    if (method === 8) b = await new Response(b.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob(); else if (method) continue; out.push({ name, blob: b });
  }
  return out;
}

// Welches Instrument steckt in der Datei? Erkennt deutsche und englische Namen, auch die vom Stem Splitter in Logic
const INSTRUMENTE = [
  ['Schlagzeug', /drum|schlagz|percus|kick|snare|\bdr\b|cajon/i], ['Bass', /\bbass|bass\b|bassgit/i], ['Gesang', /vocal|gesang|\bvox|sing|stimme|lead ?voc/i], ['Chor', /chor|backing|bgv|background/i], ['Gitarre', /guit|gitarre|\bgit\b|\bgtr/i],
  ['Orgel', /orgel|organ|hammond/i], ['Keyboard', /key|piano|klavier|synth|rhodes|\bepi/i], ['Bläser', /brass|horn|bläs|blaes|sax|trump|trompet|posaun/i], ['Klick', /click|klick|metron/i], ['Alles andere', /other|rest|sonst/i], ['Ganzer Mix', /mix|master|full/i],
];
const FARBEN = { Schlagzeug: '#e4573d', Bass: '#f0b429', Gitarre: '#58aee0', Gesang: '#f7f3e8', Chor: '#d9c7f2', Orgel: '#a98be0', Keyboard: '#b7a0e8', Bläser: '#f08a3c', Klick: '#9fb4b3', 'Alles andere': '#7fc7a4', 'Ganzer Mix': '#7fc7a4' };
const GITARREN = ['#58aee0', '#4cc3a5', '#8fb8f0'];
function instrumentOf(name) { return INSTRUMENTE.find(([, r]) => r.test(name))?.[0] || null; }
// aus mehreren Dateinamen Titel und Spurnamen ableiten
function readNames(names) {
  const base = names.map(n => n.replace(/^.*\//, '').replace(/\.[a-z0-9]+$/i, '').replace(/_+/g, ' ').replace(/\s*\(?bip\)?$/i, '').trim()); let pre = base[0] || '';
  if (base.length > 1) { for (const b of base) while (!b.startsWith(pre)) pre = pre.slice(0, -1); if (pre && !/[\s\-–.:]$/.test(pre) && base.some(b => /^[a-zäöü]/i.test(b[pre.length] || ''))) pre = pre.replace(/[^\s\-–.:]*$/, ''); }
  const clean = s => s.replace(/^[\s\-–._:#\d]+(?=\D)/, '').replace(/[\s\-–._:]+$/, '').trim(), title = pre.replace(/[\s\-–._:#(]+$/, '').trim(), used = {};
  const stems = base.map(b => { const rest = clean(b.slice(base.length > 1 ? pre.length : 0)), ins = instrumentOf(rest || b) || (base.length === 1 ? 'Ganzer Mix' : null); let n = /[a-zäöü]{3}/i.test(rest) && !/^(drums?|bass|vocals?|guitar|piano|other|keys?|organ)$/i.test(rest) && base.length > 1 ? rest : ins || rest || 'Spur'; if (used[n]) n += ' ' + ++used[n]; else used[n] = 1; return { name: n, ins: ins || 'Alles andere' }; });
  return { title: base.length === 1 ? clean(base[0]) || base[0] : title || 'Neuer Song', stems };
}
