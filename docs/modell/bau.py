"""SCNet (starrytong, MIT) als ONNX bauen, ohne torch: Gewichte direkt aus der ckpt-Datei, Graph von Hand.
python3 bau.py ZIEL.onnx [Frames]   Frames gerade, 476 = 11 s wie im Training, die App nutzt 238
"""
import math, pickle, sys, zipfile
import numpy as np, onnx
from onnx import TensorProto as TP, helper as H, numpy_helper as NH

CKPT = 'scnet_checkpoint_musdb18.ckpt'   # github.com/ZFTurbo/Music-Source-Separation-Training, Release v.1.0.6


# ---------------------------------------------------------------- ckpt lesen (nur Tensoren, kein fremder Code)
def lade(pfad):
    z = zipfile.ZipFile(pfad); wurzel = z.namelist()[0].split('/')[0]
    typ = {'FloatStorage': np.float32, 'HalfStorage': np.float16, 'LongStorage': np.int64, 'DoubleStorage': np.float64}

    class U(pickle.Unpickler):
        def find_class(self, m, n):
            if m == 'collections' and n == 'OrderedDict': import collections; return collections.OrderedDict
            if m == 'torch' and n in typ: return n
            if m == 'torch._utils' and n == '_rebuild_tensor_v2':
                def f(st, off, form, schritt, *_):
                    if not form: return st[off:off + 1].reshape(())
                    return np.lib.stride_tricks.as_strided(st[off:], form, [s * st.itemsize for s in schritt]).copy()
                return f
            raise pickle.UnpicklingError(f'{m}.{n} nicht erlaubt')

        def persistent_load(self, pid):
            _, t, key, _, n = pid; return np.frombuffer(z.read(f'{wurzel}/data/{key}'), typ[t], n)
    return U(z.open(f'{wurzel}/data.pkl')).load()


P = lade(CKPT)
P = P.get('state_dict', P.get('state', P)) if isinstance(P, dict) else P


class G:
    def __init__(self): self.k, self.w, self.n, self.fest = [], {}, 0, {}
    def neu(self): self.n += 1; return f't{self.n}'
    def op(self, art, ein, aus=1, **a):
        o = [self.neu() for _ in range(aus)]; self.k.append(H.make_node(art, ein, o, **a)); return o[0] if aus == 1 else o
    def c(self, x, name=None):
        x = np.asarray(x); key = (x.tobytes(), x.dtype.str, x.shape) if x.size < 64 else None
        if key and key in self.fest: return self.fest[key]
        name = name or f'c{len(self.w)}'; self.w[name] = x
        if key: self.fest[key] = name
        return name
    def p(self, name): self.w.setdefault(name, P[name].astype(np.float32)); return name
    # Mittel achsenweise, damit die Summen in float32 genau bleiben
    def mittel(self, x, rang):
        for d in range(rang - 1, 0, -1): x = self.op('ReduceMean', [x], axes=[d], keepdims=1)
        return x
    def gruppe(self, x, name, rang):
        form = [1, -1] + [1] * (rang - 2); mu = self.mittel(x, rang); d = self.op('Sub', [x, mu]); var = self.mittel(self.op('Mul', [d, d]), rang)
        s = self.op('Sqrt', [self.op('Add', [var, self.c(np.float32(1e-5))])]); y = self.op('Div', [d, s]); g, b = P[name + '.weight'].astype(np.float32).reshape(form), P[name + '.bias'].astype(np.float32).reshape(form)
        return self.op('Add', [self.op('Mul', [y, self.c(g, name + '.g')]), self.c(b, name + '.b')])
    def glu(self, x): a, b = self.op('Split', [x], 2, axis=1); return self.op('Mul', [a, self.op('Sigmoid', [b])])
    def gelu(self, x): return self.op('Mul', [self.op('Mul', [x, self.op('Add', [self.op('Erf', [self.op('Mul', [x, self.c(np.float32(1 / math.sqrt(2)))])]), self.c(np.float32(1))])]), self.c(np.float32(.5))])
    def form(self, x, *s): return self.op('Reshape', [x, self.c(np.array(s, np.int64))])
    def dreh(self, x, *p): return self.op('Transpose', [x], perm=list(p))
    def teil(self, x, a, b, achse): return self.op('Slice', [x, self.c(np.array([a], np.int64)), self.c(np.array([b], np.int64)), self.c(np.array([achse], np.int64))])


def lstm(g, x, name, h):
    def w(art, r):
        q = P[f'{name}.weight_{art}_l0{r}'].astype(np.float32); i, f, c, o = np.split(q, 4); return np.concatenate([i, o, f, c])
    def b(r):
        t = []
        for art in ('ih', 'hh'): i, f, c, o = np.split(P[f'{name}.bias_{art}_l0{r}'].astype(np.float32), 4); t += [i, o, f, c]
        return np.concatenate(t)
    W, R, B = (np.stack([f('') if n == 'b' else w(n, ''), f('_reverse') if n == 'b' else w(n, '_reverse')]) for n, f in (('ih', None), ('hh', None), ('b', b)))
    y = g.op('LSTM', [x, g.c(W, name + '.W'), g.c(R, name + '.R'), g.c(B, name + '.B')], hidden_size=h, direction='bidirectional'); return g.dreh(y, 0, 2, 1, 3)


def linear(g, x, name): return g.op('Add', [g.op('MatMul', [x, g.c(P[name + '.weight'].astype(np.float32).T, name + '.WT')]), g.p(name + '.bias')])


def bau(T):
    g = G(); F, dims, S = 2049, [4, 32, 64, 128], [('low', 1, 3), ('mid', 4, 4), ('high', 16, 16)]; sr = (.175, .392); x = 'mix_spec'; ablage = []; Fr = F
    # ---- Encoder
    for e in range(3):
        c1, a, b = dims[e + 1], math.ceil(Fr * sr[0]), math.ceil(Fr * (sr[0] + sr[1])); baender, laengen, orig = [], [], []
        for q, ((_, st, ke), (von, bis)) in enumerate(zip(S, ((0, a), (a, b), (b, Fr)))):
            n = bis - von; orig.append(n); pad = ke - st if st == 1 else (st - n % st) % st; l = pad // 2; y = g.teil(x, von, bis, 2); m = f'encoder.{e}.SDlayer.convs.{q}'
            y = g.op('Conv', [y, g.p(m + '.weight'), g.p(m + '.bias')], kernel_shape=[ke, 1], strides=[st, 1], pads=[l, 0, pad - l, 0]); f = (n + pad - ke) // st + 1; laengen.append(f)
            y = g.form(g.dreh(y, 0, 2, 1, 3), f, c1, T)
            for d in range((3, 2, 1)[q]):
                k = f'encoder.{e}.conv_modules.{q}.layers.{d}'; h = c1 // 4; z = g.gruppe(y, k + '.0', 3); z = g.op('Conv', [z, g.p(k + '.1.weight'), g.p(k + '.1.bias')], kernel_shape=[3], pads=[1, 1]); z = g.glu(z)
                z = g.op('Conv', [z, g.p(k + '.3.weight'), g.p(k + '.3.bias')], kernel_shape=[3], pads=[1, 1], group=h); z = g.gruppe(z, k + '.4', 3); z = g.op('Mul', [z, g.op('Sigmoid', [z])])
                z = g.op('Conv', [z, g.p(k + '.6.weight'), g.p(k + '.6.bias')], kernel_shape=[1]); y = g.op('Add', [y, z])
            baender.append(g.gelu(g.dreh(g.form(y, 1, f, c1, T), 0, 2, 1, 3)))
        x = g.op('Concat', baender, axis=2); ablage.append((x, laengen, orig)); m = f'encoder.{e}.globalconv'; x = g.op('Conv', [x, g.p(m + '.weight'), g.p(m + '.bias')], kernel_shape=[3, 3], pads=[1, 1, 1, 1]); Fr = sum(laengen)
    # ---- Trennung: abwechselnd über Frequenz und Zeit, dazwischen Fourier über die Zeit
    t, k = np.arange(T), np.arange(T // 2 + 1); w = 2 * np.pi * k[:, None] * t[None] / T; gew = np.full((T // 2 + 1, 1), 2.); gew[0] = gew[-1] = 1; r = 1 / math.sqrt(T); Tn = T
    hin = [g.c((np.cos(w).T * r).astype(np.float32), 'dft.c'), g.c((-np.sin(w).T * r).astype(np.float32), 'dft.s')]; her = [g.c((gew * np.cos(w) * r).astype(np.float32), 'idft.c'), g.c((-gew * np.sin(w) * r).astype(np.float32), 'idft.s')]
    for i in range(6):
        C = 128 * (1 + i % 2); m = f'separation_net.dp_modules.{i}'
        for weg in range(2):
            y = g.gruppe(x, f'{m}.norm_layers.{weg}', 4); vor = (2, 3, 0, 1) if not weg else (3, 2, 0, 1); a, b = (Fr, Tn) if not weg else (Tn, Fr)
            y = lstm(g, g.form(g.dreh(y, *vor), a, b, C), f'{m}.lstm_layers.{weg}', C); y = linear(g, g.form(y, a, b, 2 * C), f'{m}.linear_layers.{weg}'); y = g.form(y, a, b, 1, C); x = g.op('Add', [x, g.dreh(y, 2, 3, 0, 1) if not weg else g.dreh(y, 2, 3, 1, 0)])
        if i % 2 == 0: x = g.op('Concat', [g.op('MatMul', [x, hin[0]]), g.op('MatMul', [x, hin[1]])], axis=1); Tn = T // 2 + 1
        else: a, b = g.op('Split', [x], 2, axis=1); x = g.op('Add', [g.op('MatMul', [a, her[0]]), g.op('MatMul', [b, her[1]])]); Tn = T
    # ---- Decoder
    for d in range(3):
        skip, laengen, orig = ablage.pop(); x = g.op('Add', [x, skip]); x = g.op('Concat', [x, x], axis=1); m = f'decoder.{d}.0.conv'; x = g.glu(g.op('Conv', [x, g.p(m + '.weight'), g.p(m + '.bias')], kernel_shape=[3, 3], pads=[1, 1, 1, 1])); teile = []; von = 0
        for q, (_, st, ke) in enumerate(S):
            n = laengen[q]; m = f'decoder.{d}.1.convtrs.{q}'; voll = (n - 1) * st + ke; ab = abs(orig[q] - voll) // 2; y = g.op('ConvTranspose', [g.teil(x, von, von + n, 2), g.p(m + '.weight'), g.p(m + '.bias')], kernel_shape=[ke, 1], strides=[st, 1]); teile.append(g.teil(y, ab, ab + orig[q], 2)); von += n
        x = g.op('Concat', teile, axis=2)
    g.k.append(H.make_node('Identity', [x], ['stems_spec']))
    benutzt = {n for k in g.k for n in k.input}; init = [NH.from_array(np.ascontiguousarray(v), n) for n, v in g.w.items() if n in benutzt]
    graph = H.make_graph(g.k, 'SCNet', [H.make_tensor_value_info('mix_spec', TP.FLOAT, [1, 4, F, T])], [H.make_tensor_value_info('stems_spec', TP.FLOAT, [1, 16, F, T])], init)
    mod = H.make_model(graph, opset_imports=[H.make_opsetid('', 17)], producer_name='Proberaum'); mod.ir_version = 9; genutzt = sum(P[n].size for n in P); da = sum(v.size for n, v in g.w.items() if n in benutzt and not n.startswith(('dft', 'idft')) and v.size >= 1 and v.dtype == np.float32)
    print(f'{len(g.k)} Knoten, Parameter ckpt {genutzt}, im Graph {da}'); onnx.checker.check_model(mod, full_check=True); return mod


if __name__ == '__main__':
    onnx.save(bau(int(sys.argv[2]) if len(sys.argv) > 2 else 476), sys.argv[1])
