"""Point-in-time features: for every IPL match, what was known about each player before the toss."""
import json,glob,sys,pickle,collections
import numpy as np
SRC=sys.argv[1]
W={0:1,1:.85,2:.7,3:.5,4:.35,5:.2,6:.1,7:.06,8:.05,9:.04,10:.03}
BW={'bowled','caught','lbw','stumped','caught and bowled','hit wicket'}; NO={'retired hurt','retired not out'}
F=['m','inns','runs','balls','outs','bi','bb','rc','wk','bnd','dotb']; ix={f:i for i,f in enumerate(F)}
ms=[]
for f in glob.glob(SRC+'/json/**/*.json',recursive=True):
    try:d=json.load(open(f))
    except Exception:continue
    if 'innings' in d and 'info' in d: ms.append((d['info']['dates'][0],int(d['info'].get('event',{}).get('match_number') or 999),f.split('/')[-1],d))
ms.sort(key=lambda x:(x[0],x[1],x[2]))
S={}  # pid -> {year: sums}
out=[]
def rank(vals):
    s=np.sort(vals); n=len(s)
    return lambda v:(np.searchsorted(s,v,'left')/(n-1) if n>1 else np.full(np.shape(v),.5))
lg=collections.defaultdict(lambda:np.zeros(4)) # year -> runs,balls,bowlruns,wkts
def known(year):
    ids=[];A=[];last=[]
    for p,ys in S.items():
        a=np.zeros(len(F))
        for y,v in ys.items(): a+=W.get(year-y,0)*v
        if a[0]>0: ids.append(p);A.append(a);last.append(max(ys))
    return ids,np.array(A),np.array(last)
def formula(A,last,year):
    g=lambda f:A[:,ix[f]]
    act=last>=year-2
    sr=(g('runs')+72)/(g('balls')+60);av=(g('runs')+36)/(g('outs')+2);rpi=(g('runs')+24)/(g('inns')+2)
    ec=(g('rc')+86)/(g('bb')+60);bs=(g('bb')+66)/(g('wk')+3);wpm=(g('wk')+.5)/(g('bi')+2)
    bq=act&(g('balls')>=40);wq=act&(g('bb')>=60)
    if bq.sum()<20 or wq.sum()<20:return None
    b=.45*rank(sr[bq])(sr)+.3*rank(av[bq])(av)+.25*rank(rpi[bq])(rpi)
    w=.45*rank(-ec[wq])(-ec)+.3*rank(-bs[wq])(-bs)+.25*rank(wpm[wq])(wpm)
    pb=rank(b[bq])(b);pw=rank(w[wq])(w);cb=np.minimum(1,g('balls')/40);cw=np.minimum(1,g('bb')/60)
    return np.round(np.where(cb>=1,40+57*pb,10+40*cb*pb)),np.round(np.where(cw>=1,40+57*pw,5+40*cw*pw))
for date,_,fn,d in ms:
    info=d['info'];year=int(date[:4]);reg=info.get('registry',{}).get('people',{});pid=lambda n:reg.get(n,'name:'+n)
    ids,A,last=known(year) if S else ([],np.zeros((0,len(F))),np.array([]))
    pos={p:i for i,p in enumerate(ids)};fr=formula(A,last,year) if len(ids)>60 else None
    prevlg=sum((lg[y]*W.get(year-y,0) for y in list(lg)),np.zeros(4))
    # ball by ball
    G=collections.defaultdict(lambda:np.zeros(len(F)))
    for inn in d['innings']:
        if inn.get('super_over'):continue
        bat=set();bowl=set()
        for o in inn.get('overs',[]):
            for x in o['deliveries']:
                b,n,w=pid(x['batter']),pid(x['non_striker']),pid(x['bowler']);bat|={b,n};bowl.add(w)
                wd=x.get('extras',{}).get('wides',0);nb=x.get('extras',{}).get('noballs',0);r=x['runs']['batter']
                if not wd:G[b][ix['balls']]+=1
                G[b][ix['runs']]+=r
                if r in(4,6):G[b][ix['bnd']]+=1
                if not wd and not nb:G[w][ix['bb']]+=1
                G[w][ix['rc']]+=r+wd+nb
                if r+wd+nb==0:G[w][ix['dotb']]+=1
                for k in x.get('wickets',[]):
                    o_=pid(k['player_out']);bat.add(o_)
                    if k['kind'] not in NO:G[o_][ix['outs']]+=1
                    if k['kind'] in BW:G[w][ix['wk']]+=1
        for p in bat:G[p][ix['inns']]+=1
        for p in bowl:G[p][ix['bi']]+=1
    teams=info['teams'];pl=info['players'];oc=info.get('outcome',{});win=oc.get('winner') or oc.get('eliminator')
    rows=[]
    for t in teams:
        R=[]
        for n in pl[t]:
            p=pid(n);i=pos.get(p)
            R.append((p,A[i] if i is not None else np.zeros(len(F)),(fr[0][i],fr[1][i]) if fr and i is not None else (10.,5.),G[p].copy()))
        rows.append(R)
    out.append(dict(date=date,year=year,teams=teams,win=None if win not in teams else int(win==teams[0]),toss=int(info['toss']['winner']==teams[0]),xi=rows,lg=prevlg,ok=fr is not None,method=oc.get('method')))
    for t in teams:
        for n in pl[t]:
            p=pid(n);v=S.setdefault(p,{}).setdefault(year,np.zeros(len(F)));v+=G[p];v[0]+=1
    L=sum((G[p] for p in G),np.zeros(len(F)));lg[year]+=[L[ix['runs']],L[ix['balls']],L[ix['rc']],L[ix['wk']]]
year=int(ms[-1][0][:4]);ids,A,last=known(year)
pickle.dump(dict(F=F,matches=out,final=dict(ids=ids,A=A,last=last,lg=sum(lg[y]*W.get(year-y,0) for y in lg),form=formula(A,last,year))),open('data.pkl','wb'))
print(len(out),'matches; decided',sum(m['win'] is not None for m in out))
