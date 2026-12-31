"""Trains the final player models on every season and writes the app's data file.

    python export.py <app>/src/data/generated/players.json <app>/src/data/generated/ml-impact.json
"""
import sys
from player_models import *
src,dst=sys.argv[1:3];data=json.load(open(src));app=data['players'];f=D['final'];pos={p:i for i,p in enumerate(f['ids'])}
last=max(years)
X=np.array([pf(f['A'][pos[p['cricsheetId']]],f['lg']) for p in app]);mo=fit(range(2010,last+1))
bat=pred(mo,X,0)['blend'];bowl=pred(mo,X,1)['blend']
held=range(last-3,last+1);c={0:[],1:[],2:[],3:[]}
for y in held:
    m2=fit(range(2010,y));r=rows(y);X2=np.array([q[1] for q in r])
    for j,k in((0,4),(1,5)):
        keep=np.array([q[k]>=60 for q in r]);t=np.array([q[3][j] for q in r])[keep]
        c[j].append(spearmanr(pred(m2,X2,j)['blend'][keep],t)[0]);c[j+2].append(spearmanr(np.array([q[2][j] for q in r],float)[keep],t)[0])
mean=lambda j:round(float(np.mean(c[j])),2)
meta=dict(source=data['meta']['source'],matches=len(M),trainedOn=[2010,last],testedOn=[held[0],last],batting=dict(model=mean(0),rating=mean(2)),bowling=dict(model=mean(1),rating=mean(3)))
json.dump(dict(meta=meta,players={p['id']:[round(float(b),2),round(float(o),2)] for p,b,o in zip(app,bat,bowl)}),open(dst,'w'),separators=(',',':'))
print(meta)
