"""Does playing time improve predictions of a whole season? (live = ensemble.py, new = season_models.py)"""
import season_models as N,numpy as np,ensemble as O
from compare_util import oldX
from scipy.stats import spearmanr
ix=N.ix;R={}
for y in range(2015,2027):
    P,X,T=N.rows(y);new=N.predict(N.fit(range(2011,y)),X);xo,A=oldX(P,y);om=O.fit_all(range(2010,y));old=[np.mean([om[n][j].predict(xo) for n in om],0) for j in(0,1)]
    use=np.array([N.usage(p,y)[0] for p in P]);av=np.clip(new['ALL'][2],.02,1);bat=new['ALL'][0]*use/100;era='15-22' if y<2023 else '23-26'
    isbat=use>=8;isbowl=np.array([N.usage(p,y)[1] for p in P])>=9
    fr=lambda v,k:np.percentile(v[k],25)
    act_b=T[:,ix['bv']]-np.percentile((T[:,ix['bv']]/np.maximum(T[:,0],1))[(T[:,0]>=5)&isbat],25)*T[:,0]
    act_w=T[:,ix['wv']]-np.percentile((T[:,ix['wv']]/np.maximum(T[:,0],1))[(T[:,0]>=5)&isbowl],25)*T[:,0]
    e=lambda v,k:np.maximum(0,v-fr(v,k))
    for lab,k,act,S in(('bat',isbat,act_b,{'live now':old[0],'new':bat,'live x plays':e(old[0],isbat)*av,'new x plays':e(bat,isbat)*av,'avg x plays':e((old[0]+bat)/2,isbat)*av,'avg':(old[0]+bat)/2,'plays only':av}),('bowl',isbowl,act_w,{'live now':old[1],'live x plays':e(old[1],isbowl)*av,'plays only':av})):
        for n,v in S.items():R.setdefault((era,lab,n),[]).append(spearmanr(v[k],act[k])[0])
        if lab=='bat':
            g=T[:,ix['balls']]>=60;r=T[:,ix['bv']]/np.maximum(T[:,ix['balls']],1);q=T[:,ix['bv']]/np.maximum(T[:,0],1)
            for n,v in S.items():R.setdefault((era,'reg',n),[]).append((spearmanr(v[g],r[g])[0]+spearmanr(v[g],q[g])[0])/2)
for k,v in sorted(R.items()):print('%-6s%-5s%-14s %.3f'%(*k,np.mean(v)),np.round(v,2))
