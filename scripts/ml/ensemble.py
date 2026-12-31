"""Ten candidate models for next-season player impact, tested season by season."""
from player_models import *
from sklearn.linear_model import BayesianRidge,ElasticNet,HuberRegressor
from sklearn.ensemble import RandomForestRegressor,ExtraTreesRegressor
from sklearn.svm import SVR
from sklearn.neighbors import KNeighborsRegressor
from sklearn.neural_network import MLPRegressor
from sklearn.ensemble import VotingRegressor
sc=lambda m:make_pipeline(StandardScaler(),m)
MODELS={
 'Ridge regression':lambda:sc(Ridge(100)),
 'Bayesian ridge':lambda:sc(BayesianRidge()),
 'Elastic net':lambda:sc(ElasticNet(alpha=.08,l1_ratio=.3)),
 'Huber regression':lambda:sc(HuberRegressor(alpha=50,epsilon=1.5,max_iter=2000)),
 'Random forest':lambda:RandomForestRegressor(400,max_depth=6,min_samples_leaf=20,max_features=.5,random_state=0,n_jobs=-1),
 'Extra trees':lambda:ExtraTreesRegressor(400,max_depth=7,min_samples_leaf=15,max_features=.7,random_state=0,n_jobs=-1),
 'Gradient boosting':lambda:HistGradientBoostingRegressor(max_depth=3,learning_rate=.03,max_iter=100,min_samples_leaf=40,l2_regularization=20,random_state=0),
 'Support vector machine':lambda:sc(SVR(C=1,epsilon=.5,gamma=.03)),
 'Nearest neighbours':lambda:sc(KNeighborsRegressor(60)),
 'Neural network':lambda:sc(VotingRegressor([(str(i),MLPRegressor(hidden_layer_sizes=(16,),alpha=5,learning_rate_init=.01,max_iter=300,early_stopping=True,random_state=i)) for i in range(12)],n_jobs=-1)),
}
WEIGHTED={'Ridge regression','Bayesian ridge','Elastic net','Huber regression','Random forest','Extra trees','Gradient boosting','Support vector machine'}
def fit_all(ys,names=MODELS):
    X,T,n=train_rows(ys);n=n/n.mean();out={}
    for k in names:
        out[k]=[]
        for j in(0,1):
            m=MODELS[k]()
            kw={} if k not in WEIGHTED else ({m.steps[-1][0]+'__sample_weight':n} if hasattr(m,'steps') else {'sample_weight':n})
            out[k].append(m.fit(X,T[:,j],**kw))
    return out
def test(ys):
    acc={}
    for y in ys:
        mo=fit_all(range(2010,y));r=rows(y);X=np.array([q[1] for q in r])
        for j,k in((0,4),(1,5)):
            keep=np.array([q[k]>=60 for q in r]);t=np.array([q[3][j] for q in r])
            P={n:mo[n][j].predict(X) for n in mo};P['ALL (average)']=np.mean(list(P.values()),0);P['app rating']=np.array([q[2][j] for q in r],float)
            for n,v in P.items():acc.setdefault(n,([],[]))[j].append(spearmanr(v[keep],t[keep])[0])
    return {n:(np.mean(a),np.mean(b)) for n,(a,b) in acc.items()}
def bench_share():
    """Share of a team's appearances made by players outside its 11 most used, 2018 on."""
    s=[]
    for y in range(2018,max(years)+1):
        c={}
        for m in by[y]:
            for i in(0,1):
                d=c.setdefault(m['teams'][i],{})
                # bat and ball involvement, so an unused twelfth man counts for nothing
                for r in m['xi'][i]:d[r[0]]=d.get(r[0],0)+r[3][ix['balls']]+r[3][ix['bb']]
        for d in c.values():
            v=sorted(d.values())[::-1];s.append(sum(v[11:])/sum(v))
    return float(np.mean(s)),float(np.std(s))
if __name__=='__main__':
    a=test(range(2015,2023));b=test(range(2023,2027))
    print(f"{'':24s} 2015-22 bat bowl | 2023-26 bat bowl")
    for n in a:print(f'{n:24s} {a[n][0]:.3f} {a[n][1]:.3f} | {b[n][0]:.3f} {b[n][1]:.3f}')
    print('bench share of all balls',bench_share())
