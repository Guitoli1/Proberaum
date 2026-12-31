"""Kleines Lautnetz lernen: Merkmale mit Umfeld -> Wahrscheinlichkeit je Lautklasse. python3 lern.py ZIEL TESTSONGS(kommagetrennt)"""
import json,sys,glob,os,numpy as np,base64,time,warnings; warnings.filterwarnings('ignore')
from sklearn.neural_network import MLPClassifier
ziel=sys.argv[1]; test=set(int(x) for x in sys.argv[2].split(',') if x) if len(sys.argv)>2 else set(); H=int(os.environ.get('H','64')); LAUT='SAEIOUZFNLP'; K=11; VER=[-6,-3,-1,0,1,3,6]
S=[]
for p in sorted(glob.glob('f/*.json')):
    s=int(os.path.basename(p)[:-5]); j=json.load(open(p)); 
    if s in test: continue
    S.append((s,j,np.fromfile(f'f/{s}.f32',np.float32).reshape(j['T'],j['D'])))
def dp(E,seq):  # E: Frames x K, Folge mit freier Stille am Rand
    q=[0]+[LAUT.index(c) for c in seq]+[0]; n,m=len(E),len(q); D=np.full((n,m),-1e9); W=np.zeros((n,m),int); D[0,0]=E[0,0]; D[0,1]=E[0,q[1]]; X=E[:,q]
    for t in range(1,n): a=D[t-1]; b=np.r_[-1e9,a[:-1]]; w=b>a; D[t]=np.where(w,b,a)+X[t]; W[t]=w
    s=m-1 if D[-1,m-1]>D[-1,m-2] else m-2; o=np.zeros(n,int)
    for t in range(n-1,-1,-1): o[t]=q[s]; s-=W[t,s]
    return o
def marken(emi,erste=False):
    L=[]
    for s,j,F in S:
        y=np.zeros(j['T'],int); E=None if erste else emi(F)
        for a,e,seq in j['w']:
            i,k=max(0,int(a/.02)),min(j['T'],int(np.ceil(e/.02))); n=k-i
            if n<len(seq) or n<2 or not seq: y[i:k]=-1; continue
            if erste: g=np.array([3. if c in 'AEIOU' else 1. for c in seq]); c=np.cumsum(g)/g.sum(); y[i:k]=[LAUT.index(seq[np.searchsorted(c,(q+.5)/n)]) for q in range(n)]
            else:
                i2,k2=max(0,i-3),min(j['T'],k+3); y[i2:k2]=dp(E[i2:k2],seq)
        L.append(y)
    return L
def umfeld(F): n=len(F); return np.concatenate([F[np.clip(np.arange(n)+v,0,n-1)] for v in VER],1)
t0=time.time(); Y=marken(None,True)
for r in range(5):
    X=np.concatenate([F for _,_,F in S]); y=np.concatenate(Y); mu=np.stack([X[y==k].mean(0) for k in range(K)]); va=np.stack([X[y==k].var(0)+.05 for k in range(K)]); g=-.5*np.log(va).sum(1)
    Y=marken(lambda F:.4*(g-.5*(((F[:,None,:]-mu)**2)/va).sum(2)))
X0=np.concatenate([umfeld(F) for _,_,F in S])
for r in range(3):
    y=np.concatenate(Y); ok=y>=0; idx=np.where(ok)[0]; st=idx[y[idx]==0]; rng=np.random.default_rng(r); idx=np.r_[idx[y[idx]>0],rng.choice(st,min(len(st),int((y>0).sum()*.35)),replace=False)]
    clf=MLPClassifier((H,),alpha=float(os.environ.get('AL','3e-3')),batch_size=512,learning_rate_init=1.5e-3,max_iter=[5,6,int(os.environ.get('IT','14'))][r],early_stopping=False,random_state=r,verbose=False); rng.shuffle(idx); clf.fit(X0[idx],y[idx]); pr=np.bincount(y[idx],minlength=K)/len(idx)
    def emi(F,c=clf,p=pr): return .7*(np.log(c.predict_proba(umfeld(F))+1e-6)-np.log(p))
    if r<2: Y=marken(emi)
NE=int(os.environ.get('NE','1')); netze=[clf]
for q in range(1,NE):
    r2=np.random.default_rng(10+q); i2=np.where(ok)[0]; s2=i2[y[i2]==0]; i2=np.r_[i2[y[i2]>0],r2.choice(s2,min(len(s2),int((y>0).sum()*.35)),replace=False)]; r2.shuffle(i2); i2=i2[:int(len(i2)*.8)]
    c2=MLPClassifier((H,),alpha=float(os.environ.get('AL','3e-3')),batch_size=512,learning_rate_init=1.5e-3,max_iter=int(os.environ.get('IT','14')),random_state=q); c2.fit(X0[i2],y[i2]); netze.append(c2)
W=[np.concatenate([c.coefs_[0].T for c in netze]),np.concatenate([c.intercepts_[0] for c in netze]),np.concatenate([(c.coefs_[1]-c.coefs_[1].mean(1,keepdims=True)).T for c in netze],1)/NE,sum(c.intercepts_[1]-c.intercepts_[1].mean() for c in netze)/NE]; H=H*NE
print('gelernt an',len(S),'Songs,',len(idx),'Fenster, Treffer',round(clf.score(X0[idx[:40000]],y[idx[:40000]]),3),'Zeit',round(time.time()-t0))
def q8(M): s=np.abs(M).max(1,keepdims=True)/127; return np.round(M/s).astype(np.int8),s.ravel().astype(np.float32)
b=lambda a:base64.b64encode(a.tobytes()).decode(); A,sa=q8(W[0]); B,sb=q8(W[2]); json.dump(dict(H=H,ver=VER,a=b(A),sa=[float(f'{x:.4g}') for x in sa],ba=[float(f'{x:.4g}') for x in W[1]],b=b(B),sb=[float(f'{x:.4g}') for x in sb],bb=[float(f'{x:.4g}') for x in W[3]],p=[float(f'{x:.4g}') for x in np.log(pr)]),open(ziel,'w')); print(os.path.getsize(ziel),'Bytes')
