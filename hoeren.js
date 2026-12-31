// Nebenarbeiter: Akkorde und Textzeilen suchen, damit die Anzeige flüssig bleibt
importScripts('takt.js', 'blatt.js', 'akkorde.js', 'lautnetz.js', 'textlage.js');
self.onmessage = ({ data: d }) => {
  try { if (d.art === 'akkorde') { const e = findeAkkorde(d); postMessage({ fertig: akkordTakte(e.teile, d.lage.slice(0, d.schlaege.length - 1), d.takt, d.key) }); } else postMessage({ fertig: findeZeilen(d.x, d.sr, d.zeilen, { fort: v => postMessage({ anteil: v }) }) }); } catch (e) { postMessage({ fehler: String(e?.message || e) }); }
};
