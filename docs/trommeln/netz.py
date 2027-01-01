"""ADTOF Frame-RNN (Zehren u. a., CC BY-NC-SA 4.0, PyTorch-Fassung von xavriley) als kleines ONNX-Netz für den Browser"""
import sys,zipfile,pickle,collections,numpy as np,onnx
from onnx import TensorProto as TP,helper as H,numpy_helper as NH
def lade(p):
    z=zipfile.ZipFile(p); top=[n for n in z.namelist() if n.endswith('data.pkl')][0][:-8]
    class S: pass
    class U(pickle.Unpickler):
        def find_class(s,m,n):
            if n=='_rebuild_tensor_v2': return lambda st,off,size,stride,*a: np.lib.stride_tricks.as_strided(st[off:],size,[x*st.itemsize for x in stride]).copy() if size else st[off]
            if n=='OrderedDict': return collections.OrderedDict
            if n.endswith('Storage'): return n
            if m.startswith('torch') : return lambda *a,**k: None
            if m in('numpy','numpy.core.multiarray','numpy._core.multiarray','builtins','collections','_codecs'): return super().find_class(m,n)
            raise pickle.UnpicklingError(m+'.'+n)
        def persistent_load(s,pid): t={'FloatStorage':np.float32,'LongStorage':np.int64,'DoubleStorage':np.float64}[pid[1]]; return np.frombuffer(z.read(top+'data/'+pid[2]),t)
    return U(z.open(top+'data.pkl')).load()
W=lade(sys.argv[1]); W=W.get('model_weights',W) if isinstance(W,dict) else W
if __name__=='__main__':
    for k,v in W.items(): print(k,getattr(v,'shape',v))
    k=[]; w={}; z=[0]
    def n(): z[0]+=1; return f'x{z[0]}'
    def fest(a): a=np.asarray(a); q='c'+n(); w[q]=a; return q
    def op(art,ein,aus=1,**a): o=[n() for _ in range(aus)]; k.append(H.make_node(art,ein,o,**a)); return o[0]
    f=lambda a: np.asarray(a,np.float32); x=op('Unsqueeze',['bild',fest(np.array([1]))])
    for b,pad in ((0,0),(1,1)):
        for c,bn in ((0,2),(3,5)):
            x=op('Relu',[op('Conv',[x,fest(f(W[f'cnn_blocks.{b}.{c}.weight'])),fest(f(W[f'cnn_blocks.{b}.{c}.bias']))],kernel_shape=[3,3],pads=[1,1,1,1])]); P=f'cnn_blocks.{b}.{bn}.'; s=W[P+'weight']/np.sqrt(W[P+'running_var']+1e-3)
            x=op('Add',[op('Mul',[x,fest(f(s).reshape(1,-1,1,1))]),fest(f(W[P+'bias']-W[P+'running_mean']*s).reshape(1,-1,1,1))])
        x=op('MaxPool',[x],kernel_shape=[1,3],strides=[1,3],pads=[0,pad,0,pad])
    x=op('Reshape',[op('Transpose',[x],perm=[2,0,3,1]),fest(np.array([0,1,-1]))])   # [T, 1, 640]
    o=[60*1,0,120]; um=lambda a: np.concatenate([a[60:120],a[:60],a[120:]])          # Reihenfolge der Tore: torch r z n, ONNX z r h
    for i in range(3):
        G=lambda t: np.stack([um(W[f'gru_layers.{i}.{t}_l0']),um(W[f'gru_layers.{i}.{t}_l0_reverse'])])
        y=op('GRU',[x,fest(f(G('weight_ih'))),fest(f(G('weight_hh'))),fest(f(np.concatenate([G('bias_ih'),G('bias_hh')],1)))],2,direction='bidirectional',hidden_size=60,linear_before_reset=1); x=op('Reshape',[op('Transpose',[y],perm=[0,2,1,3]),fest(np.array([0,1,-1]))])
    k.append(H.make_node('Sigmoid',[op('Add',[op('MatMul',[op('Squeeze',[x,fest(np.array([1]))]),fest(f(W['output_layer.weight']).T)]),fest(f(W['output_layer.bias']))])],['schlaege']))
    m=H.make_model(H.make_graph(k,'g',[H.make_tensor_value_info('bild',TP.FLOAT,[1,None,84])],[H.make_tensor_value_info('schlaege',TP.FLOAT,[None,5])],[NH.from_array(a,b) for b,a in w.items()]),opset_imports=[H.make_opsetid('',17)],ir_version=9); onnx.checker.check_model(m); onnx.save(m,sys.argv[2]); import os; print(os.path.getsize(sys.argv[2]))
