"""Whisper small (OpenAI, MIT) als zwei kleine ONNX-Netze für den Browser: Hören (Encoder) und Schreiben (Decoder samt Schleife).
python3 bau.py QUELLE ZIEL [Bits] [Block]   QUELLE: Ordner mit small-encoder.onnx und small-decoder.onnx
"""
import sys, numpy as np, onnx
from onnx import TensorProto as TP, helper as H, numpy_helper as NH
Q, Z = sys.argv[1:3]; BITS = int(sys.argv[3]) if len(sys.argv) > 3 else 4; BLOCK = int(sys.argv[4]) if len(sys.argv) > 4 else 32; L, D, KOPF, V = 12, 768, 12, 51865
MS = 'com.microsoft'

def gewichte(datei):
    g = onnx.load(datei).graph; return [(i.name, NH.to_array(i).astype(np.float32)) for i in g.initializer if i.data_type == TP.FLOAT and i.dims and max(i.dims) > 300]

def runde(W):
    """W [N, K] blockweise auf BITS: je Block Bereich von bis, kleinster Fehler über ein paar Spannweiten"""
    N, K = W.shape; nb = -(-K // BLOCK); W = np.pad(W, ((0, 0), (0, nb * BLOCK - K))).reshape(N, nb, BLOCK); m = (1 << BITS) - 1; lo, hi = np.minimum(W.min(-1), 0), np.maximum(W.max(-1), 0); best = None
    for f in (1, .95, .9, .85, .8) if BITS == 4 else (1,):
        s = np.maximum((hi - lo) * f / m, 1e-9); zp = np.clip(np.round(-lo * f / s), 0, m); q = np.clip(np.round(W / s[..., None]) + zp[..., None], 0, m); e = (((q - zp[..., None]) * s[..., None] - W) ** 2).sum(-1)
        if best is None: best = [e, s, zp, q]
        else: w = e < best[0]; best[0] = np.where(w, e, best[0]); best[1] = np.where(w, s, best[1]); best[2] = np.where(w, zp, best[2]); best[3] = np.where(w[..., None], q, best[3])
    _, s, zp, q = best; q = q.astype(np.uint8); zp = zp.astype(np.uint8)
    if BITS == 4:
        q = q[..., 0::2] | q[..., 1::2] << 4; zp = np.pad(zp, ((0, 0), (0, nb % 2))); zp = zp[:, 0::2] | zp[:, 1::2] << 4
    return q, s.astype(np.float32), zp

STUFEN = int(sys.argv[5]) if len(sys.argv) > 5 else 127   # weniger Stufen: gepackt viel kleiner, gerechnet wird trotzdem mit 8 Bit
def runde8(W):
    """W [K, N] je Spalte auf ganze Zahlen von -STUFEN bis STUFEN, mit der Schrittweite, die den kleinsten Fehler macht"""
    top = np.maximum(np.abs(W).max(0), 1e-9); best = None
    for f in (1,) if STUFEN > 100 else (1, .9, .8, .7, .6, .5):
        s = top * f / STUFEN; q = np.clip(np.round(W / s), -STUFEN, STUFEN); e = ((q * s - W) ** 2).sum(0)
        if best is None: best = [e, s, q]
        else: w = e < best[0]; best = [np.where(w, e, best[0]), np.where(w, s, best[1]), np.where(w, q, best[2])]
    return best[2].astype(np.int8), best[1].astype(np.float32)

class Netz:
    def __init__(s, eltern=None): s.k, s.w, s.e = [], eltern.w if eltern else {}, eltern; s.zaehler = eltern.zaehler if eltern else [0]
    def n(s): s.zaehler[0] += 1; return f'x{s.zaehler[0]}'
    def op(s, art, ein, aus=1, **a):
        o = [s.n() for _ in range(aus)]; s.k.append(H.make_node(art, ein, o, **a)); return o[0] if aus == 1 else o
    def fest(s, w, name=None):
        w = np.asarray(w); name = name or 'c' + s.n(); s.w[name] = w; return name
    def mal(s, x, W, name, b=None):
        K, N = W.shape
        if BITS == 8: q, sk = runde8(W); return s.op('DynamicQuantizeMatMul', [x, s.fest(q, name + '.q'), s.fest(sk, name + '.s'), s.fest(np.zeros(N, np.int8), f'null{N}')] + ([s.fest(b)] if b is not None else []), domain=MS)
        q, sk, zp = runde(W.T); ein = [x, s.fest(q, name + '.q'), s.fest(sk.reshape(-1), name + '.s'), s.fest(zp.reshape(-1), name + '.z')]
        y = s.op('MatMulNBits', ein, domain=MS, K=K, N=N, bits=BITS, block_size=BLOCK, accuracy_level=4); return s.op('Add', [y, s.fest(b)]) if b is not None else y
    def norm(s, x, w, b): return s.op('LayerNormalization', [x, s.fest(w), s.fest(b)], axis=-1, epsilon=1e-5)
    def gelu(s, x): return s.op('Gelu', [x], domain=MS)
    def modell(s, ein, aus, pfad):
        g = H.make_graph(s.k, 'g', ein, aus, [NH.from_array(w, n) for n, w in s.w.items()]); m = H.make_model(g, opset_imports=[H.make_opsetid('', 18), H.make_opsetid(MS, 1)], ir_version=9); o = pfad.rsplit('/', 1)[-1].replace('.onnx', '.dat'); import os; os.path.exists(pfad.replace('.onnx', '.dat')) and os.remove(pfad.replace('.onnx', '.dat')); onnx.save(m, pfad, save_as_external_data=True, all_tensors_to_one_file=True, location=o, size_threshold=2048)   # Gewichte getrennt: So müssen sie nicht doppelt in den Speicher

f32 = lambda n, s: H.make_tensor_value_info(n, TP.FLOAT, s); i64 = lambda n, s: H.make_tensor_value_info(n, TP.INT64, s)

def hoeren():
    G = gewichte(f'{Q}/small-encoder.onnx'); benannt = dict(x for x in G if not x[0].startswith('onnx::')); roh = [w for n, w in G if n.startswith('onnx::')]; it = iter(roh); n = Netz(); w = lambda: next(it); B = 'audioEncoder.'
    c1, b1, c2, b2 = w(), w(), w(), w(); x = n.gelu(n.op('Conv', ['mel', n.fest(c1), n.fest(b1)], kernel_shape=[3], pads=[1, 1])); x = n.gelu(n.op('Conv', [x, n.fest(c2), n.fest(b2)], kernel_shape=[3], pads=[1, 1], strides=[2])); x = n.op('Transpose', [x], perm=[0, 2, 1])
    a = n.op('Shape', [x], start=1, end=2); x = n.op('Add', [x, n.op('Slice', [n.fest(benannt[B + 'positional_embedding']), n.fest(np.array([0])), a, n.fest(np.array([0]))])])
    for i in range(L):
        P = f'{B}blocks.{i}.'; y = n.norm(x, benannt[P + 'attn_ln.weight'], benannt[P + 'attn_ln.bias']); qb, q, k, vb, v, ob, o = (w() for _ in range(7))
        y = n.op('MultiHeadAttention', [n.mal(y, q, f'e{i}q', qb), n.mal(y, k, f'e{i}k'), n.mal(y, v, f'e{i}v', vb)], domain=MS, num_heads=KOPF); x = n.op('Add', [x, n.mal(y, o, f'e{i}o', ob)])
        y = n.norm(x, benannt[P + 'mlp_ln.weight'], benannt[P + 'mlp_ln.bias']); fb, f, gb, g = (w() for _ in range(4)); x = n.op('Add', [x, n.mal(n.gelu(n.mal(y, f, f'e{i}f', fb)), g, f'e{i}g', gb)])
    n.k.append(H.make_node('Identity', [n.norm(x, benannt[B + 'ln_post.weight'], benannt[B + 'ln_post.bias'])], ['gehoert'])); hoeren.rest = [(w(), w(), w()) for _ in range(L)]
    assert next(it, None) is None; n.modell([f32('mel', [1, 80, None])], [f32('gehoert', [1, None, D])], f'{Z}/hoeren.onnx')

def kreuz(n):
    aus = []; form = n.fest(np.array([1, -1, KOPF, D // KOPF]))
    for i, (k, vb, v) in enumerate(hoeren.rest): aus += [n.op('Transpose', [n.op('Reshape', [y, form])], perm=[0, 2, 1, 3]) for y in (n.mal('gehoert', k, f'c{i}k'), n.mal('gehoert', v, f'c{i}v', vb))]
    return aus

def kern(n, tok, ab, selbst, kreuz):
    """ein Schritt: Wörter tok [1, n] ab Stelle ab [1], Gedächtnis selbst, Gehörtes kreuz -> Werte [V], neues Gedächtnis"""
    G = kern.G; benannt = dict(x for x in G if not x[0].startswith('onnx::')); it = iter([w for na, w in G if na.startswith('onnx::')]); w = lambda: next(it); B = 'textDecoder.'; E = benannt[B + 'token_embedding.weight']
    # Die Wortliste steckt einmal gepackt im Netz und dient zum Nachschlagen und zum Auswählen
    if BITS == 8:
        q, sk = runde8(E.T); eq, es = n.fest(q, 'wort.q'), n.fest(sk, 'wort.s'); t = n.op('Reshape', [tok, n.fest(np.array([-1]))]); x = n.op('Mul', [n.op('Cast', [n.op('Gather', [eq, t], axis=1)], to=TP.FLOAT), n.op('Gather', [es, t])]); x = n.op('Unsqueeze', [n.op('Transpose', [x], perm=[1, 0]), n.fest(np.array([0]))])
    else:
        q, sk, zp = runde(E); nb = sk.shape[1]; eq, es, ez = n.fest(q, 'wort.q'), n.fest(sk.reshape(-1), 'wort.s'), n.fest(zp.reshape(-1), 'wort.z'); t = n.op('Reshape', [tok, n.fest(np.array([-1]))]); z = n.op('Gather', [eq, t])
        if BITS == 4: z = n.op('Reshape', [n.op('Concat', [n.op('Unsqueeze', [n.op('BitwiseAnd', [z, n.fest(np.uint8(15))]), n.fest(np.array([-1]))]), n.op('Unsqueeze', [n.op('BitShift', [z, n.fest(np.uint8(4))], direction='RIGHT'), n.fest(np.array([-1]))])], axis=-1), n.fest(np.array([0, 0, -1]))])
        zf = n.op('Gather', [n.op('Reshape', [ez, n.fest(np.array([V, -1]))]), t])
        if BITS == 4: zf = n.op('Reshape', [n.op('Concat', [n.op('Unsqueeze', [n.op('BitwiseAnd', [zf, n.fest(np.uint8(15))]), n.fest(np.array([-1]))]), n.op('Unsqueeze', [n.op('BitShift', [zf, n.fest(np.uint8(4))], direction='RIGHT'), n.fest(np.array([-1]))])], axis=-1), n.fest(np.array([0, -1]))]); zf = n.op('Slice', [zf, n.fest(np.array([0])), n.fest(np.array([nb])), n.fest(np.array([1]))])
        sf = n.op('Gather', [n.op('Reshape', [es, n.fest(np.array([V, nb]))]), t]); u = n.fest(np.array([-1])); x = n.op('Mul', [n.op('Sub', [n.op('Cast', [z], to=TP.FLOAT), n.op('Unsqueeze', [n.op('Cast', [zf], to=TP.FLOAT), u])]), n.op('Unsqueeze', [sf, u])]); x = n.op('Reshape', [x, n.fest(np.array([1, -1, nb * BLOCK]))])
    x = n.op('Add', [x, n.op('Slice', [n.fest(benannt[B + 'positional_embedding']), ab, n.op('Add', [ab, n.op('Shape', [tok], start=1, end=2)]), n.fest(np.array([0]))])]); neu = []
    for i in range(L):
        P = f'{B}blocks.{i}.'; y = n.norm(x, benannt[P + 'attn_ln.weight'], benannt[P + 'attn_ln.bias']); qb, q, k, vb, v, ob, o = (w() for _ in range(7))
        y, pk, pv = n.op('MultiHeadAttention', [n.mal(y, q, f'd{i}q', qb), n.mal(y, k, f'd{i}k'), n.mal(y, v, f'd{i}v', vb), '', '', '', selbst[2 * i], selbst[2 * i + 1]], 3, domain=MS, num_heads=KOPF, unidirectional=1); neu += [pk, pv]; x = n.op('Add', [x, n.mal(y, o, f'd{i}o', ob)])
        y = n.norm(x, benannt[P + 'cross_attn_ln.weight'], benannt[P + 'cross_attn_ln.bias']); qb, q, ob, o = (w() for _ in range(4)); y = n.op('MultiHeadAttention', [n.mal(y, q, f'd{i}x', qb), kreuz[2 * i], kreuz[2 * i + 1]], domain=MS, num_heads=KOPF); x = n.op('Add', [x, n.mal(y, o, f'd{i}y', ob)])
        y = n.norm(x, benannt[P + 'mlp_ln.weight'], benannt[P + 'mlp_ln.bias']); fb, f, gb, g = (w() for _ in range(4)); x = n.op('Add', [x, n.mal(n.gelu(n.mal(y, f, f'd{i}f', fb)), g, f'd{i}g', gb)])
    assert next(it, None) is None; x = n.op('Slice', [n.norm(x, benannt[B + 'ln.weight'], benannt[B + 'ln.bias']), n.fest(np.array([-1])), n.fest(np.array([1 << 31])), n.fest(np.array([1]))])
    y = n.op('DynamicQuantizeMatMul', [x, eq, es, n.fest(np.zeros(V, np.int8), f'null{V}')], domain=MS) if BITS == 8 else n.op('MatMulNBits', [x, eq, es, ez], domain=MS, K=D, N=V, bits=BITS, block_size=BLOCK, accuracy_level=4); return n.op('Reshape', [y, n.fest(np.array([-1]))]), neu

T0, EOT = 50364, 50257   # ab T0 stehen Zeitmarken, EOT heißt fertig

def schreiben():
    """Die ganze Schleife im Netz: So muss das Gehörte nicht für jedes Wort neu in den Rechenspeicher. Mit den Regeln für Zeitmarken von OpenAI."""
    h = Netz(); K = kreuz(h); n = Netz(h); S = [f'{a}{i}' for i in range(L) for a in ('sk', 'sv')]; c = lambda v, t=np.int64: n.fest(np.array(v, t)); NEIN = c(-1e9, np.float32)
    y, neu = kern(n, 'tok', 'ab', S, K); y = n.op('Add', [y, 'maske']); idx = c(np.arange(V)); zeit = n.op('GreaterOrEqual', [idx, c(T0)]); wort = n.op('Less', [idx, c(EOT)]); und = lambda *q: q[0] if len(q) == 1 else n.op('And', [q[0], und(*q[1:])]); nicht = lambda q: n.op('Not', [q]); oder = lambda *q: q[0] if len(q) == 1 else n.op('Or', [q[0], oder(*q[1:])])
    erst = n.op('Equal', ['i', c(0)]); lz = n.op('GreaterOrEqual', ['letzt', c(T0)]); vz = n.op('GreaterOrEqual', ['vor', c(T0)])   # vor und letzt beginnen als Zeitmarken
    weg = oder(und(erst, oder(nicht(zeit), n.op('Greater', [idx, c(T0 + 50)]))), und(nicht(erst), lz, vz, zeit), und(nicht(erst), lz, nicht(vz), wort), und(zeit, n.op('Less', [idx, 'ab_zeit'])))
    r = n.op('Where', [und('zeiten', weg), NEIN, y]); l = n.op('LogSoftmax', [r], axis=-1); tz = n.op('ReduceLogSumExp', [n.op('Slice', [l, c([T0]), c([V]), c([0])]), c([0])], keepdims=0); tw = n.op('ReduceMax', [n.op('Slice', [l, c([0]), c([T0]), c([0])]), c([0])], keepdims=0)
    l = n.op('LogSoftmax', [n.op('Where', [und('zeiten', n.op('Greater', [tz, tw]), nicht(zeit)), NEIN, r])], axis=-1); t = n.op('ArgMax', [l], axis=0, keepdims=0); lp = n.op('Gather', [l, t]); tz2 = n.op('GreaterOrEqual', [t, c(T0)])
    # nach einer einzelnen Marke darf dieselbe noch einmal kommen (Ende = nächster Anfang), sonst geht die Zeit weiter
    az = n.op('Where', [tz2, n.op('Where', [und(lz, nicht(erst)), n.op('Add', [t, c(1)]), t]), n.op('Where', [und(lz, nicht(erst)), n.op('Add', ['letzt', c(1)]), 'ab_zeit'])])
    aus = [('weiter', n.op('Not', [n.op('Equal', [t, c(EOT)])]), TP.BOOL, []), ('ntok', n.op('Reshape', [t, c([1, 1])]), TP.INT64, [1, None]), ('nab', n.op('Add', ['ab', n.op('Shape', ['tok'], start=1, end=2)]), TP.INT64, [1]), ('nvor', n.op('Identity', ['letzt']), TP.INT64, []), ('nletzt', t, TP.INT64, []), ('naz', az, TP.INT64, [])] + [('n' + b, a, TP.FLOAT, [1, KOPF, None, 64]) for a, b in zip(neu, S)] + [('wahl', t, TP.INT64, []), ('sicher', lp, TP.FLOAT, [])]
    for na, x, _, _ in aus: n.k.append(H.make_node('Identity', [x], [na]))
    info = H.make_tensor_value_info; ein = [info('i', TP.INT64, []), info('cond', TP.BOOL, []), info('tok', TP.INT64, [1, None]), info('ab', TP.INT64, [1]), info('vor', TP.INT64, []), info('letzt', TP.INT64, []), info('ab_zeit', TP.INT64, [])] + [f32(s, [1, KOPF, None, 64]) for s in S]
    rumpf = H.make_graph(n.k, 'rumpf', ein, [info(na, t, f) for na, _, t, f in aus]); leer = h.fest(np.zeros((1, KOPF, 0, 64), np.float32)); z0, n0 = h.fest(np.array(T0)), h.fest(np.array([0]))
    h.k.append(H.make_node('Loop', ['hoechstens', h.fest(np.array(True)), 'anfang', n0, z0, z0, z0] + [leer] * (2 * L), [f'_{j}' for j in range(5 + 2 * L)] + ['woerter', 'sicherheit'], body=rumpf))
    h.modell([i64('anfang', [1, None]), i64('hoechstens', []), H.make_tensor_value_info('zeiten', TP.BOOL, []), f32('maske', [V]), f32('gehoert', [1, None, D])], [i64('woerter', [None]), f32('sicherheit', [None])], f'{Z}/schreiben.onnx')

if __name__ == '__main__':
    import os; os.makedirs(Z, exist_ok=True); hoeren(); kern.G = gewichte(f'{Q}/small-decoder.onnx'); schreiben()
    for f in os.listdir(Z): print(f, round(os.path.getsize(f'{Z}/{f}') / 1e6, 1), 'MB')
