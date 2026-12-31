from match_models import *
from scipy.stats import spearmanr
# before each season: features frozen at a player's first match of the season; truth: that season's impact per match
def rows(y):
    first={};tot={}
    for m in by[y]:
        for i in(0,1):
            for j,r in enumerate(m['xi'][i]):
                first.setdefault(r[0],(m['P'][i][j],r[2],r[1][0]));tot.setdefault(r[0],[]).append((m['T'][i][j],r[3]))
    R=[]
    for p,(x,f,mm) in first.items():
        if len(tot[p])<7 or mm<=0:continue
        T=np.mean([t[0] for t in tot[p]],0);bb=sum(t[1][ix['balls']] for t in tot[p]);ob=sum(t[1][ix['bb']] for t in tot[p])
        R.append((p,x,f,T,bb,ob,len(tot[p])))
    return R
def train_rows(ys):
    r=[q for y in ys for q in rows(y)];return np.array([q[1] for q in r]),np.array([q[3] for q in r]),np.array([q[6] for q in r])
def fit(ys):
    X,T,n=train_rows(ys);out=[]
    for j in(0,1):
        a=make_pipeline(StandardScaler(),Ridge(100)).fit(X,T[:,j],ridge__sample_weight=n)
        b=HistGradientBoostingRegressor(max_depth=3,learning_rate=.03,max_iter=100,min_samples_leaf=40,l2_regularization=20,random_state=0).fit(X,T[:,j],sample_weight=n);out.append((a,b))
    return out
def pred(ms,X,j):a,b=ms[j];return {'ridge':a.predict(X),'boosted':b.predict(X),'blend':(a.predict(X)+b.predict(X))/2}
def main():
    for lab,ys in(('CHOOSE 2015-2022',range(2015,2023)),('HELD OUT 2023-2026',range(2023,2027))):
        acc={0:{},1:{}}
        for y in ys:
            mo=fit(range(2010,y));r=rows(y);X=np.array([q[1] for q in r])
            for j,k in((0,4),(1,5)):
                keep=np.array([q[k]>=60 for q in r]);t=np.array([q[3][j] for q in r])
                P=pred(mo,X,j);P['app rating']=np.array([q[2][j] for q in r],float)
                for n,v in P.items():
                    acc[j].setdefault(n,[]).append((spearmanr(v,t)[0],spearmanr(v[keep],t[keep])[0],keep.sum(),len(r)))
        print(lab)
        for j,nm in((0,'batting'),(1,'bowling')):
            for n,v in acc[j].items():
                v=np.array(v);print(f'  {nm} {n:11s} rank-corr all={v[:,0].mean():.3f}  regulars={v[:,1].mean():.3f}  by season',np.round(v[:,1],2),'n',int(v[:,2].sum()))
if __name__=='__main__':main()
