"""Trains all ten models on every season and writes the app's data file.

    python export.py <app>/src/data/generated/players.json <app>/src/data/generated/ml-impact.json
"""
import sys
from ensemble import *
import season_models as N
src,dst=sys.argv[1:3];data=json.load(open(src));app=data['players'];f=D['final'];pos={p:i for i,p in enumerate(f['ids'])};last=max(years)
X=np.array([pf(f['A'][pos[p['cricsheetId']]],f['lg']) for p in app]);mo=fit_all(range(2010,last+1))
P={n:(m[0].predict(X),m[1].predict(X)) for n,m in mo.items()};t=test(range(last-3,last+1))
# playing time: share of 14 matches, from ten more models
play=N.fit(range(2011,last+1));XP=np.array([N.feats(p['cricsheetId'],last+1) for p in app]);Q={n:np.clip(v[2],.02,1) for n,v in N.predict(play,XP).items()}
played=[]
for y in range(last-3,last+1):
    _,x,T=N.rows(y);played.append(spearmanr(N.predict(N.fit(range(2011,y)),x)['ALL'][2],np.minimum(T[:,0],14))[0])
r2=lambda x:round(float(x),2)
meta=dict(source=data['meta']['source'],matches=len(M),testedOn=[last-3,last],benchShare=r2(bench_share()[0]),
 playingTime=r2(np.mean(played)),
 models=[dict(name=n,batting=r2(t[n][0]),bowling=r2(t[n][1])) for n in mo],average=dict(batting=r2(t['ALL (average)'][0]),bowling=r2(t['ALL (average)'][1])),rating=dict(batting=r2(t['app rating'][0]),bowling=r2(t['app rating'][1])))
json.dump(dict(meta=meta,players={p['id']:[[r2(P[n][j][i]) for n in P] for j in(0,1)]+[[r2(Q[n][i]) for n in P]] for i,p in enumerate(app)}),open(dst,'w'),separators=(',',':'))
print(json.dumps(meta,indent=1))
