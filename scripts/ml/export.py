"""Trains all ten models on every season and writes the app's data file.

    python export.py <app>/src/data/generated/players.json <app>/src/data/generated/ml-impact.json
"""
import sys
from ensemble import *
src,dst=sys.argv[1:3];data=json.load(open(src));app=data['players'];f=D['final'];pos={p:i for i,p in enumerate(f['ids'])};last=max(years)
X=np.array([pf(f['A'][pos[p['cricsheetId']]],f['lg']) for p in app]);mo=fit_all(range(2010,last+1))
P={n:(m[0].predict(X),m[1].predict(X)) for n,m in mo.items()};t=test(range(last-3,last+1));r2=lambda x:round(float(x),2)
meta=dict(source=data['meta']['source'],matches=len(M),testedOn=[last-3,last],benchShare=r2(bench_share()[0]),
 models=[dict(name=n,batting=r2(t[n][0]),bowling=r2(t[n][1])) for n in mo],average=dict(batting=r2(t['ALL (average)'][0]),bowling=r2(t['ALL (average)'][1])),rating=dict(batting=r2(t['app rating'][0]),bowling=r2(t['app rating'][1])))
json.dump(dict(meta=meta,players={p['id']:[[r2(P[n][j][i]) for n in P] for j in(0,1)] for i,p in enumerate(app)}),open(dst,'w'),separators=(',',':'))
print(json.dumps(meta,indent=1))
