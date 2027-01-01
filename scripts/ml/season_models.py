"""Ten models for each question about next season: value per ball with bat and ball, and how much a player plays.
Every test season is predicted from earlier seasons only."""
import pickle,json,numpy as np,warnings;warnings.filterwarnings('ignore')
from scipy.stats import spearmanr
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.linear_model import Ridge,BayesianRidge,ElasticNet,HuberRegressor
from sklearn.ensemble import RandomForestRegressor,ExtraTreesRegressor,HistGradientBoostingRegressor,VotingRegressor
from sklearn.svm import SVR
from sklearn.neighbors import KNeighborsRegressor
from sklearn.neural_network import MLPRegressor
D=pickle.load(open('balls.pkl','rb'));M=D['matches'];ix={f:i for i,f in enumerate(D['F'])};nf=len(ix)
years=sorted({m['year'] for m in M});SEAS={};TM={}
for m in M:
    for i,t in enumerate(m['xi']):
        TM[(m['year'],m['teams'][i])]=TM.get((m['year'],m['teams'][i]),0)+1
        for p,v in t:SEAS.setdefault(p,{}).setdefault(m['year'],np.zeros(nf)).__iadd__(v)
W=[1,.7,.5,.35,.25,.15]
def feats(p,y):
    """what was known about player p before season y"""
    ys=SEAS[p];past=[ys.get(y-1-i,np.zeros(nf)) for i in range(6)];w=sum(k*v for k,v in zip(W,past));l=past[0];car=sum((v for q,v in ys.items() if q<y),np.zeros(nf));g=lambda f,a=w:a[ix[f]]
    M_=g('m')+1.5
    return [100*g('bv')/(g('balls')+90),100*g('runs')/(g('balls')+1e-9) if g('balls')>30 else 120,(g('outs')+3)/(g('balls')+60),(g('bnd')+9)/(g('balls')+60),(g('balls')+5)/M_,(g('ppb')+2)/(g('balls')+8),(g('deb')+2)/(g('balls')+8),
      100*g('wv')/(g('bb')+110),6*(g('rc')+145)/(g('bb')+100),(g('wk')+5)/(g('bb')+100),(g('dot')+20)/(g('bb')+60),(g('bb')+4)/M_,(g('dew')+3)/(g('bb')+15),(g('ppw')+4)/(g('bb')+15),
      g('m'),l[0],past[1][0],np.log1p(car[0]),100*l[ix['bv']]/(l[ix['balls']]+90),100*l[ix['wv']]/(l[ix['bb']]+110),y-max(q for q in ys if q<y),y-min(ys)]
def pool(y):return [p for p,s in SEAS.items() if any(y-3<=q<y for q in s)]
LEN=14.
def rows(y,only_known=True):
    P=pool(y);X=np.array([feats(p,y) for p in P]);T=np.array([SEAS[p].get(y,np.zeros(nf)) for p in P]);return P,X,T
sc=lambda m:make_pipeline(StandardScaler(),m)
MODELS={
 'Ridge regression':lambda:sc(Ridge(60)),
 'Bayesian ridge':lambda:sc(BayesianRidge()),
 'Elastic net':lambda:sc(ElasticNet(alpha=.02,l1_ratio=.3)),
 'Huber regression':lambda:sc(HuberRegressor(alpha=20,epsilon=1.6,max_iter=3000)),
 'Random forest':lambda:RandomForestRegressor(300,max_depth=6,min_samples_leaf=20,max_features=.5,random_state=0,n_jobs=-1),
 'Extra trees':lambda:ExtraTreesRegressor(300,max_depth=7,min_samples_leaf=15,max_features=.7,random_state=0,n_jobs=-1),
 'Gradient boosting':lambda:HistGradientBoostingRegressor(max_depth=3,learning_rate=.03,max_iter=100,min_samples_leaf=40,l2_regularization=20,random_state=0),
 'Support vector machine':lambda:sc(SVR(C=.5,epsilon=.2,gamma=.02)),
 'Nearest neighbours':lambda:sc(KNeighborsRegressor(50)),
 'Neural network':lambda:sc(VotingRegressor([(str(i),MLPRegressor(hidden_layer_sizes=(16,),alpha=5,learning_rate_init=.01,max_iter=300,early_stopping=True,random_state=i)) for i in range(8)],n_jobs=-1)),
}
NOWT={'Nearest neighbours','Neural network'}
# three targets: bat value per 100 balls, bowl value per 100 balls (both standardised), matches played out of 14
def targets(T):
    b,o=T[:,ix['balls']],T[:,ix['bb']]
    return [(100*T[:,ix['bv']]/np.maximum(b,1),b),(100*T[:,ix['wv']]/np.maximum(o,1),o),(np.minimum(1,T[:,0]/LEN),np.full(len(T),1.))]
def fit(ys):
    R=[rows(y) for y in ys];X=np.vstack([r[1] for r in R]);T=np.vstack([r[2] for r in R]);out={n:[] for n in MODELS}
    for j,(t,w) in enumerate(targets(T)):
        keep=w>=(40 if j<2 else 0);lo,hi=np.percentile(t[keep],[1,99]);Y=np.clip(t[keep],lo,hi);mu,sd=Y.mean(),Y.std();ww=np.sqrt(w[keep]);ww/=ww.mean()
        for n,mk in MODELS.items():
            m=mk();kw={} if n in NOWT else ({m.steps[-1][0]+'__sample_weight':ww} if hasattr(m,'steps') else {'sample_weight':ww})
            out[n].append((m.fit(X[keep],(Y-mu)/sd,**kw),mu,sd))
    return out
def predict(mo,X):
    P={n:[m.predict(X)*sd+mu for m,mu,sd in v] for n,v in mo.items()}
    P['ALL']=[np.mean([P[n][j] for n in mo],0) for j in range(3)];return P
def usage(p,y):
    a=feats(p,y);return a[4],a[11]   # balls faced / bowled per match, shrunk
