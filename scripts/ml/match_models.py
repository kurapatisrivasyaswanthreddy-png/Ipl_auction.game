import pickle,json,numpy as np,warnings;warnings.filterwarnings('ignore')
from sklearn.linear_model import Ridge,LogisticRegression
from sklearn.ensemble import HistGradientBoostingRegressor,HistGradientBoostingClassifier,RandomForestClassifier
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline
from sklearn.metrics import log_loss,roc_auc_score
D=pickle.load(open('data.pkl','rb'));M=[m for m in D['matches']];ix={f:i for i,f in enumerate(D['F'])}
WK=6.0
def pf(a,lg):
    """player features from decayed past sums, relative to league averages (so eras compare)"""
    g=lambda f:a[ix[f]];rpb=(lg[0]+1300)/(lg[1]+1000);cpb=(lg[2]+1330)/(lg[1]+1000);wpb=(lg[3]+48)/(lg[1]+1000)
    m=g('m');br=(g('runs')-rpb*g('balls'))/(g('balls')+80);outr=(g('outs')+4)/(g('balls')+4/wpb);bpm=(g('balls')+8)/(m+1.5)
    er=(cpb*g('bb')-g('rc'))/(g('bb')+100);wr=(g('wk')-wpb*g('bb'))/(g('bb')+150);wpm=(g('bb')+6)/(m+1.5)
    return [br*100,outr*100,bpm,(g('bnd')+9)/(g('balls')+60),np.log1p(m),er*100,wr*100,wpm,(g('dotb')+20)/(g('bb')+60),br*bpm,(er+WK*wr)*wpm]
def targets(gm,lg):
    rpb=(lg[0]+1300)/(lg[1]+1000);cpb=(lg[2]+1330)/(lg[1]+1000);wpb=(lg[3]+48)/(lg[1]+1000)
    g=lambda f:gm[ix[f]]
    # neutral player = 0: runs over par minus wickets lost over par; bowling the mirror image
    return g('runs')-rpb*g('balls')-WK*(g('outs')-wpb*g('balls')),cpb*g('bb')-g('rc')+WK*(g('wk')-wpb*g('bb'))
for m in M:
    m['P']=[np.array([pf(r[1],m['lg']) for r in t]) for t in m['xi']];m['T']=[np.array([targets(r[3],m['lg']) for r in t]) for t in m['xi']]
def stage1(ms,kind):
    X=np.vstack([p for m in ms for p in m['P']]);T=np.vstack([p for m in ms for p in m['T']])
    mk=(lambda:make_pipeline(StandardScaler(),Ridge(50))) if kind=='ridge' else (lambda:HistGradientBoostingRegressor(max_depth=3,learning_rate=.03,max_iter=120,min_samples_leaf=150,l2_regularization=20,random_state=0))
    return mk().fit(X,T[:,0]),mk().fit(X,T[:,1])
BWT=[1,1,1,.95,.9,.8,.7];OWT=[1,1,1,.9,.85,.4]
def top(v,w):v=np.sort(v)[::-1][:len(w)];v=np.pad(v,(0,len(w)-len(v)));return (v*w).sum()/sum(w)
def form(t):
    b=np.array([r[2][0] for r in t]);w=np.array([r[2][1] for r in t]);B,O=top(b,BWT),top(w,OWT);bo=(w>=45).sum();bd=(b>=60).sum();ar=((b>=55)&(w>=55)).sum();bal=100
    bal-= (10+15*(5-bo)) if bo<5 else 8 if bo==5 else 0
    if bd<7:bal-=7*(7-bd)
    bal-=12 if ar==0 else 5 if ar==1 else 0
    return .42*B+.42*O+.16*max(0,bal),B,O
for m in M:m['form']=[form(t) for t in m['xi']]
years=sorted({m['year'] for m in M});by={y:[m for m in M if m['year']==y] for y in years}
for kind in('ridge','gb'):
    for y in years:
        if y<2010:continue
        a,b=stage1([m for m in M if m['year']<y],kind)
        for m in by[y]:
            m[kind]=[(a.predict(p),b.predict(p)) for p in m['P']]
def feats(m,name):
    t=[]
    for i in(0,1):
        if name=='formula':t.append([m['form'][i][0]])
        elif name=='ratings':t.append(list(m['form'][i][1:]))
        else:
            b,w=m[name.split('-')[0]][i];tb=np.sort(b)[::-1][:7].sum();tw=np.sort(w)[::-1][:5].sum()
            t.append([tb,tw] if not name.endswith('+') else [tb,tw,*m['form'][i][1:],np.sort(m['P'][i][:,4])[-11:].mean()])
    return np.array(t[0],float)-np.array(t[1],float)
def XY(ms,name):
    ms=[m for m in ms if m['win'] is not None and m['ok']]
    return np.array([feats(m,name) for m in ms]),np.array([m['win'] for m in ms])
def walk(name,mk,ys):
    P=[];Y=[];S=[]
    for y in ys:
        X,t=XY([m for m in M if 2011<=m['year']<y],name);X2=np.vstack([X,-X]);t2=np.r_[t,1-t]  # A-vs-B and B-vs-A
        c=mk().fit(X2,t2);Q,u=XY(by[y],name);p=(c.predict_proba(Q)[:,1]+1-c.predict_proba(-Q)[:,1])/2
        P+=list(p);Y+=list(u);S+=[y]*len(u)
    return np.array(P),np.array(Y),np.array(S)
LR=lambda C=.05:(lambda:make_pipeline(StandardScaler(with_mean=False),LogisticRegression(C=C,fit_intercept=False)))
GB=lambda:HistGradientBoostingClassifier(max_depth=2,learning_rate=.03,max_iter=60,min_samples_leaf=60,l2_regularization=20,random_state=0)
RF=lambda:RandomForestClassifier(400,max_depth=4,min_samples_leaf=40,random_state=0)
C={'current formula + logistic':('formula',LR()),'app ratings + logistic':('ratings',LR()),'ridge players + logistic':('ridge',LR()),'boosted players + logistic':('gb',LR()),'ridge all + logistic':('ridge-+',LR(.02)),'boosted all + logistic':('gb-+',LR(.02)),'boosted all + forest':('gb-+',RF),'boosted all + boosting':('gb-+',GB)}
if __name__=='__main__':
    for lab,ys in(('CHOOSE on 2015-2022',range(2015,2023)),('HELD OUT 2023-2026',range(2023,2027))):
        print(lab)
        for k,(n,mk) in C.items():
            p,y,s=walk(n,mk,ys);print(f'  {k:28s} n={len(y)} logloss={log_loss(y,p):.4f} acc={((p>.5)==y).mean():.3f} auc={roc_auc_score(y,p):.3f}')
        print('  coin toss                    logloss=0.6931 acc=0.500')
    # player model quality
    for kind in('ridge','gb'):
        ms=[m for m in M if m['year']>=2015];r=[]
        for j in(0,1):
            q=np.concatenate([m[kind][i][j] for m in ms for i in(0,1)]);t=np.concatenate([m['T'][i][:,j] for m in ms for i in(0,1)]);r.append(np.corrcoef(q,t)[0,1])
        print('player corr',kind,'bat %.3f bowl %.3f'%tuple(r))
