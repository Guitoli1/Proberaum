"""Schriften für die PDF-Ausgabe: auf westeuropäische Zeichen gekürzt, als TrueType, dazu die Breiten. python3 schriften.py fonts fonts/druck.json"""
import sys, json, base64, io
from fontTools.ttLib import TTFont
from fontTools import subset
V, Z = sys.argv[1:3]; zeichen = {c: bytes([c]).decode('cp1252', 'ignore') for c in range(32, 256)}; out = {}
for name, datei in (('normal', 'barlow-500'), ('fett', 'barlow-700'), ('stift', 'marker')):
    t = TTFont(f'{V}/{datei}.woff2'); t.flavor = None; o = subset.Options(); o.layout_features = []; o.hinting = False; o.name_IDs = [1, 2, 4, 6]; o.notdef_outline = True; s = subset.Subsetter(o); s.populate(unicodes=[ord(z) for z in zeichen.values() if z]); s.subset(t)
    c, h, e = t.getBestCmap(), t['hmtx'], t['head'].unitsPerEm; b = io.BytesIO(); t.save(b); k = 1000 / e
    out[name] = {'name': t['name'].getDebugName(6), 'w': [round(h[c[ord(z)]][0] * k) if z and ord(z) in c else 0 for z in zeichen.values()], 'box': [round(v * k) for v in (t['head'].xMin, t['head'].yMin, t['head'].xMax, t['head'].yMax)], 'auf': round(t['hhea'].ascent * k), 'ab': round(t['hhea'].descent * k), 'ttf': base64.b64encode(b.getvalue()).decode()}
    print(name, out[name]['name'], len(b.getvalue()), sum(1 for w in out[name]['w'] if not w))
json.dump(out, open(Z, 'w'), separators=(',', ':'))
