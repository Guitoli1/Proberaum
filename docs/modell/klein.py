"""Gewichte verkleinern: int8 je Kanal, die empfindlichen als float16. onnxruntime rechnet beim Laden zurück auf float32."""
import sys, numpy as np, onnx
from onnx import helper as H, numpy_helper as NH, TensorProto as TP
FEIN = ('decoder.2.0.', 'decoder.1.1.convtrs', 'decoder.2.1.convtrs.0', 'dft', 'idft')
def klein(ein, aus):
    m = onnx.load(ein); g = m.graph; neu, vor = [], []; verb = {}
    for k in g.node:
        for n in k.input: verb.setdefault(n, k.op_type)
    for t in g.initializer:
        x = NH.to_array(t)
        if x.dtype != np.float32 or x.size < 1024: neu.append(t); continue
        if t.name.startswith(FEIN): neu.append(NH.from_array(x.astype(np.float16), t.name + '#h')); vor.append(H.make_node('Cast', [t.name + '#h'], [t.name], to=TP.FLOAT)); continue
        art = verb[t.name]; achsen = {'LSTM': (2,), 'MatMul': (0,), 'Conv': tuple(range(1, x.ndim)), 'ConvTranspose': (0, 2, 3)}[art]
        if x.ndim < 2 or (art == 'LSTM' and x.ndim == 2): neu.append(NH.from_array(x.astype(np.float16), t.name + '#h')); vor.append(H.make_node('Cast', [t.name + '#h'], [t.name], to=TP.FLOAT)); continue
        s = np.abs(x).max(axis=achsen, keepdims=True) / 127; s[s == 0] = 1; q = np.clip(np.round(x / s), -127, 127).astype(np.int8)
        neu += [NH.from_array(q, t.name + '#q'), NH.from_array(s.astype(np.float32), t.name + '#s')]; vor += [H.make_node('Cast', [t.name + '#q'], [t.name + '#f'], to=TP.FLOAT), H.make_node('Mul', [t.name + '#f', t.name + '#s'], [t.name])]
    alt = list(g.node); del g.node[:]; g.node.extend(vor + alt); del g.initializer[:]; g.initializer.extend(neu); onnx.checker.check_model(m); onnx.save(m, aus)
klein(sys.argv[1], sys.argv[2])
