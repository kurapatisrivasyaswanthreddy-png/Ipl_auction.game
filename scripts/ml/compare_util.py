import numpy as np,season_models as N,ensemble as O
ix=N.ix;WO={0:1,1:.85,2:.7,3:.5,4:.35,5:.2,6:.1,7:.06,8:.05,9:.04,10:.03};oldF=['m','inns','runs','balls','outs','bi','bb','rc','wk','bnd','dot'];_lg={}
def oldX(P,y):
    if y not in _lg:_lg[y]=sum((WO.get(y-q,0)*np.array([v[ix['runs']],v[ix['balls']],v[ix['rc']],v[ix['wk']]]) for s in N.SEAS.values() for q,v in s.items() if q<y),np.zeros(4))
    A=[sum((WO.get(y-q,0)*v[[ix[f] for f in oldF]] for q,v in N.SEAS[p].items() if q<y),np.zeros(11)) for p in P];return np.array([O.pf(a,_lg[y]) for a in A]),np.array(A)
