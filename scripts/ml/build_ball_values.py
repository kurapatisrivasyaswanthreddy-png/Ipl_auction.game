"""Values every ball of every IPL match by what it did to the expected score.

    python build_ball_values.py <folder with json/ Cricsheet IPL matches>    # writes balls.pkl

Expected score: average runs still to come for each (balls left, wickets lost) with the
Duckworth-Lewis curve shape, and
scaled to how high-scoring that season was. A ball is worth its runs plus the change in that number,
so a death over is judged against other death overs, and an early wicket costs more than a late one.
"""
import json,glob,sys,pickle,collections
import numpy as np
from scipy.optimize import least_squares
SRC=sys.argv[1]
BW={'bowled','caught','lbw','stumped','caught and bowled','hit wicket'};NO={'retired hurt','retired not out'}
ms=[]
for f in glob.glob(SRC+'/json/**/*.json',recursive=True):
    try:d=json.load(open(f))
    except Exception:continue
    if 'innings' in d and 'info' in d:ms.append((d['info']['dates'][0],int(d['info'].get('event',{}).get('match_number') or 999),f.split('/')[-1],d))
ms.sort(key=lambda x:x[:3])
def balls(inn):
    """(delivery, balls left before, wickets before, legal)"""
    left,wk=120,0
    for o in inn.get('overs',[]):
        for x in o['deliveries']:
            e=x.get('extras',{});legal=not(e.get('wides') or e.get('noballs'));outs=[k for k in x.get('wickets',[]) if k['kind'] not in NO]
            yield x,max(left,1),min(wk,9),legal,outs
            left-=legal;wk+=len(outs)
# run expectancy from completed first innings
S=np.zeros((121,10));N=np.zeros((121,10));tot=collections.defaultdict(list)
for date,_,_,d in ms:
    inn=[i for i in d['innings'] if not i.get('super_over')]
    if not inn or d['info'].get('outcome',{}).get('method'):continue
    b=list(balls(inn[0]));r=np.array([x['runs']['total'] for x,*_ in b])
    if len(b)<60:continue
    rem=r[::-1].cumsum()[::-1];tot[int(date[:4])].append(r.sum())
    for (x,l,w,*_),q in zip(b,rem):S[l,w]+=q;N[l,w]+=1
al=np.mean([t for v in tot.values() for t in v]);scale={y:np.mean(v)/al for y,v in tot.items()}
# Duckworth-Lewis shape: runs to come = Z[w] * (1 - exp(-b * balls / Z[w])), fitted to every first innings.
u=np.arange(121)
curve=lambda q:np.stack([z*(1-np.exp(-q[0]*u/z)) for z in np.cumsum(np.exp(q[1:])[::-1])[::-1]],1)  # Z falls with each wicket
fit=least_squares(lambda q:(np.sqrt(N)*(curve(q)-S/np.maximum(N,1))).ravel(),np.r_[1.6,np.log(np.full(10,25.))])
RE=np.zeros((121,11));RE[:,:10]=curve(fit.x)
F=['m','inns','runs','balls','outs','bi','bb','rc','wk','bnd','dot','bv','wv','ppb','deb','ppw','dew'];ix={f:i for i,f in enumerate(F)}
out=[]
for date,_,fn,d in ms:
    info=d['info'];y=int(date[:4]);reg=info.get('registry',{}).get('people',{});pid=lambda n:reg.get(n,'name:'+n);k=scale.get(y,1.)
    G=collections.defaultdict(lambda:np.zeros(len(F)))
    for inn in d['innings']:
        if inn.get('super_over'):continue
        bat=set();bowl=set()
        for x,l,w,legal,outs in balls(inn):
            b,n,o=pid(x['batter']),pid(x['non_striker']),pid(x['bowler']);bat|={b,n};bowl.add(o);r=x['runs']['batter'];e=x.get('extras',{});c=r+e.get('wides',0)+e.get('noballs',0)
            here=RE[l,w]*k;same=RE[l-legal,w]*k;drop=(RE[l-legal,w]-RE[l-legal,min(w+1,10)])*k
            pp,de=l>84,l<=24
            if not e.get('wides'):G[b][ix['balls']]+=1;G[b][ix['ppb']]+=pp;G[b][ix['deb']]+=de
            G[b][ix['runs']]+=r;G[b][ix['bnd']]+=r in(4,6)
            # batter: runs scored against what the ball should bring; bowler: the reverse
            if not e.get('wides'):G[b][ix['bv']]+=r+same-here
            G[o][ix['wv']]-=c+same-here
            if legal:G[o][ix['bb']]+=1;G[o][ix['ppw']]+=pp;G[o][ix['dew']]+=de
            G[o][ix['rc']]+=c;G[o][ix['dot']]+=c==0
            for q in outs:
                p=pid(q['player_out']);bat.add(p);G[p][ix['outs']]+=1;G[p][ix['bv']]-=drop
                if q['kind'] in BW:G[o][ix['wk']]+=1;G[o][ix['wv']]+=drop
        for p in bat:G[p][ix['inns']]+=1
        for p in bowl:G[p][ix['bi']]+=1
    oc=info.get('outcome',{});win=oc.get('winner') or oc.get('eliminator');T=info['teams'];xi=[]
    for t in T:
        r=[]
        for n in info['players'][t]:
            v=G[pid(n)].copy();v[0]=1;r.append((pid(n),v))
        xi.append(r)
    out.append(dict(date=date,year=y,teams=T,win=None if win not in T else int(win==T[0]),xi=xi))
pickle.dump(dict(F=F,matches=out,RE=RE,scale=scale),open('balls.pkl','wb'))
print(len(out),'matches | expected total',round(RE[120,0]),'| wicket cost: over 1',round(RE[114,0]-RE[114,1],1),'over 10',round(RE[60,2]-RE[60,3],1),'over 19',round(RE[8,5]-RE[8,6],1))
