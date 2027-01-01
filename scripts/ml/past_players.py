"""Adds everyone who has played in the IPL but is not in the current pool, and fixes wrong countries.

    python past_players.py <folder with IPL match json> <player_meta.csv> ../../src/data/generated

Run after export.py. player_meta.csv is the `player_meta` table of the R package cricketdata
(Hyndman et al., github.com/robjhyndman/cricketdata): full names, countries and playing roles.

Past players are rated on their whole IPL career, not on form:
- Ratings: career numbers, moved to today's scoring level season by season, on the current pool's scale.
  A career counts as at most 45 matches, so it isn't trusted more than a current player's record.
- AI ranking: the models' prediction after each season he played, averaged by matches played.
"""
import sys,glob,csv,re,unicodedata
from collections import Counter,defaultdict
from ensemble import *
import season_models as N
SRC,META,OUT=sys.argv[1:4]
MAX_MATCHES=45
FULL_MATCHES=25
W={0:1,1:.85,2:.7,3:.5,4:.35,5:.2,6:.1,7:.06,8:.05,9:.04,10:.03}
FR={'Chennai Super Kings':'csk','Mumbai Indians':'mi','Royal Challengers Bangalore':'rcb','Royal Challengers Bengaluru':'rcb','Kolkata Knight Riders':'kkr','Sunrisers Hyderabad':'srh','Rajasthan Royals':'rr','Gujarat Titans':'gt','Delhi Daredevils':'dc','Delhi Capitals':'dc','Kings XI Punjab':'pbks','Punjab Kings':'pbks','Lucknow Super Giants':'lsg'}
# the name fans know, where initials + register name don't give it
NAMES={'AB de Villiers':'AB de Villiers','CH Gayle':'Chris Gayle','SL Malinga':'Lasith Malinga','P Kumar':'Praveen Kumar','R Vinay Kumar':'Vinay Kumar','SPD Smith':'Steve Smith','JA Morkel':'Albie Morkel','JP Duminy':'JP Duminy','RP Singh':'RP Singh','CH Morris':'Chris Morris','DPMD Jayawardene':'Mahela Jayawardene','BJ Hodge':'Brad Hodge','Y Venugopal Rao':'Venugopal Rao','LRPL Taylor':'Ross Taylor','TG Southee':'Tim Southee','DT Christian':'Dan Christian','LR Shukla':'Laxmi Ratan Shukla','BA Stokes':'Ben Stokes','CA Lynn':'Chris Lynn','Gurkeerat Singh':'Gurkeerat Singh Mann','NLTC Perera':'Thisara Perera','CJ Jordan':'Chris Jordan','DB Ravi Teja':'Ravi Teja','A Ashish Reddy':'Ashish Reddy','SW Billings':'Sam Billings','DE Bollinger':'Doug Bollinger','RS Bopara':'Ravi Bopara','GH Vihari':'Hanuma Vihari','CR Woakes':'Chris Woakes','BCJ Cutting':'Ben Cutting','GB Hogg':'Brad Hogg','VVS Laxman':'VVS Laxman','MF Maharoof':'Farveez Maharoof','VRV Singh':'VRV Singh','VY Mahesh':'Yo Mahesh','KB Arun Karthik':'Arun Karthik','BW Hilfenhaus':'Ben Hilfenhaus','AN Ahmed':'Abu Nechim','MJ Lumb':'Michael Lumb','WPUJC Vaas':'Chaminda Vaas','AD Mascarenhas':'Dimitri Mascarenhas','TK Curran':'Tom Curran','PBB Rajapaksa':'Bhanuka Rajapaksa','KP Appanna':'KP Appanna','CM Gautam':'CM Gautam','PA Reddy':'Prasanth Reddy','AG Murtaza':'Ali Murtaza','R Rampaul':'Ravi Rampaul','KC Cariappa':'KC Cariappa','J Syed Mohammad':'Syed Mohammad','CRD Fernando':'Dilhara Fernando','KS Bharat':'KS Bharat','BAW Mendis':'Ajantha Mendis','J Theron':'Rusty Theron','V Pratap Singh':'Veer Pratap Singh','AUK Pathan':'Asad Pathan','IS Sodhi':'Ish Sodhi','RJ Quiney':'Rob Quiney','KM Asif':'KM Asif','AD Hales':'Alex Hales','GC Viljoen':'Hardus Viljoen','KMDN Kulasekara':'Nuwan Kulasekara','JR Philippe':'Josh Philippe','T Thushara':'Thilan Thushara','JE Root':'Joe Root','DNT Zoysa':'Nuwan Zoysa','BMAJ Mendis':'Jeevan Mendis','NJ Maddinson':'Nic Maddinson','LPC Silva':'Chamara Silva','HE van der Dussen':'Rassie van der Dussen','PM Sarvesh Kumar':'Sarvesh Kumar','TD Paine':'Tim Paine','MDKJ Perera':'Kusal Perera','NB Singh':'Nathu Singh','Y Gnaneswara Rao':'Gnaneswara Rao','Y Prithvi Raj':'Prithvi Raj','Jalaj S Saxena':'Jalaj Saxena','R Sanjay Yadav':'Sanjay Yadav','DAJ Bracewell':'Doug Bracewell','RW Price':'Ray Price','X Thalaivan Sargunam':'Thalaivan Sargunam','CJ Dala':'Junior Dala','CJ Green':'Chris Green','JL Denly':'Joe Denly','BJ Haddin':'Brad Haddin','S Aravind':'S Aravind','S Badrinath':'S Badrinath','TL Suman':'T Suman','TP Sudhindra':'TP Sudhindra','S Anirudha':'Anirudha Srikkanth','FH Edwards':'Fidel Edwards','KAJ Roach':'Kemar Roach','S Vidyut':'S Vidyut','J Suchith':'J Suchith','JJ van der Wath':'Johan van der Wath','DP Vijaykumar':'DP Vijaykumar','C Ganapathy':'C Ganapathy','P Parameswaran':'P Parameswaran','B Chipli':'Bharat Chipli','R Sathish':'R Sathish','D Kalyankrishna':'D Kalyankrishna','MA Khote':'Musavir Khote','MC Juneja':'Manpreet Juneja','SSB Magala':'Sisanda Magala','J Arunkumar':'J Arunkumar','S Sriram':'Sridharan Sriram','B Akhil':'Balachandra Akhil','KL Nagarkoti':'Kamlesh Nagarkoti','WA Mota':'Wilkin Mota'}
# they played in the IPL for these countries; the register lists where they played later
ROLE={'CH Gayle':'BAT'}
COUNTRY={'S Sohal':'India','J Theron':'South Africa'}

f0=D['F'];nf=len(f0)
players=json.load(open(OUT+'/players.json'));impact=json.load(open(OUT+'/ml-impact.json'))
current=[p for p in players['players'] if not p.get('past')];known={p['cricsheetId'] for p in current}
meta={r['cricsheet_id']:r for r in csv.DictReader(open(META))}
for p in current:
    m=meta.get(p['cricsheetId'])
    if m and p['country']=='India' and m['country'] not in('India','United Arab Emirates',''):
        print('country fixed:',p['name'],m['country']);p['country']=m['country'];p['isOverseas']=True

# career numbers, counted like build-ipl-data.mjs
BW={'bowled','caught','lbw','stumped','caught and bowled','hit wicket'};NO={'retired hurt','retired not out'}
S=defaultdict(lambda:defaultdict(Counter));team={};names={}
for fn in sorted(glob.glob(SRC+'/**/*.json',recursive=True)):
    d=json.load(open(fn))
    if 'innings' not in d:continue
    i=d['info'];date=i['dates'][0];y=int(date[:4]);reg=i['registry']['people']
    for t,ns in i['players'].items():
        for n in ns:
            k=reg[n];S[k][y]['m']+=1;names.setdefault(k,Counter())[n]+=1
            if date>=team.get((k,y),('',))[0]:team[k,y]=(date,FR.get(t,t))
    for inn in d['innings']:
        if inn.get('super_over'):continue
        runs=Counter()
        for o in inn.get('overs',[]):
            for x in o['deliveries']:
                b,w=reg[x['batter']],reg[x['bowler']];e=x.get('extras',{});wd,nb=e.get('wides',0),e.get('noballs',0);r=x['runs']['batter']
                runs[b]+=r;S[b][y]['balls']+=not wd;S[b][y]['runs']+=r;S[w][y]['bb']+=not(wd or nb);S[w][y]['rc']+=r+wd+nb
                for q in x.get('wickets',[]):
                    if q['kind'] not in NO:S[reg[q['player_out']]][y]['outs']+=1
                    if q['kind'] in BW:S[w][y]['wk']+=1
                    if q['kind']=='stumped' and q.get('fielders',[{}])[0].get('name') in reg:S[reg[q['fielders'][0]['name']]][y]['st']+=1
        for b,r in runs.items():
            c=S[b][y];c['hs']=max(c['hs'],r);c['100']+=r>=100;c['50']+=50<=r<100

for k in list(S):  # a substitute fielder can have a stumping in a season without playing
    S[k]={y:c for y,c in S[k].items() if c['m']}
    if not S[k]:del S[k]

# season sums in the models' own format
V=defaultdict(dict);LG=defaultdict(lambda:np.zeros(4))
for m in M:
    for t in m['xi']:
        for r in t:
            v=V[r[0]].setdefault(m['year'],np.zeros(nf));v+=r[3];v[0]+=1
            LG[m['year']]+=[r[3][ix['runs']],r[3][ix['balls']],r[3][ix['rc']],r[3][ix['wk']]]
last=max(LG);now=sum(LG[y] for y in range(last-2,last+1))
def level(y):
    """how much today's scoring, runs conceded and wickets per ball exceed that season's"""
    a,b=now/now[1],LG[y]/LG[y][1];return a/b
fin=D['final'];A,recent=fin['A'],fin['last']>=last-2
def scores(A):
    g=lambda f:A[:,ix[f]]
    return ((g('runs')+72)/(g('balls')+60),(g('runs')+36)/(g('outs')+2),(g('runs')+24)/(g('inns')+2)),(-(g('rc')+86)/(g('bb')+60),-(g('bb')+66)/(g('wk')+3),(g('wk')+.5)/(g('bi')+2))
def rank(v):s=np.sort(v);return lambda x:np.minimum(1,np.searchsorted(s,x,'left')/(len(s)-1))
def scale(k,f,need):
    """the current pool's rating scale for batting (0) or bowling (1)"""
    q=A[recent&(A[:,ix[f]]>=need)];R=[rank(v) for v in scores(q)[k]];mix=lambda X:sum(w*r(v) for w,r,v in zip((.45,.3,.25),R,scores(X)[k]))
    final=rank(mix(q));return lambda X:(np.minimum(1,X[:,ix[f]]/need),final(mix(X)))
batting,bowling=scale(0,'balls',40),scale(1,'bb',60)

past=sorted((k for k in S if k not in known),key=lambda k:(-sum(c['m'] for c in S[k].values()),k))
C=[]
for k in past:
    t=np.zeros(nf)
    for y,v in V[k].items():
        r,_,c,w=level(y);v=v.copy();v[ix['runs']]*=r;v[ix['rc']]*=c;v[ix['wk']]*=w;t+=v
    C.append(t*min(1,MAX_MATCHES/t[0]))
C=np.array(C);cb,pb=batting(C);cw,pw=bowling(C)
bat=np.round(np.where(cb>=1,40+57*pb,10+40*cb*pb)).astype(int);bowl=np.round(np.where(cw>=1,40+57*pw,5+40*cw*pw)).astype(int)

# a few good games don't make a star: high ratings need 25 matches to count in full
mt=np.array([sum(c['m'] for c in S[k].values()) for k in past]);full=np.minimum(1,np.sqrt(mt/FULL_MATCHES))
bat,bowl=[np.where(v>60,np.round(60+(v-60)*full),v).astype(int) for v in(bat,bowl)]

# the ten models after each season a player had, averaged by matches
mo=fit_all(range(2010,last+1));play=N.fit(range(2011,last+1))
rows_,who,wt=[],[],[];PX=[]
for n,k in enumerate(past):
    for y in V[k]:
        rows_.append(pf(sum(W.get(y-q,0)*v for q,v in V[k].items() if q<=y),sum(W.get(y-q,0)*LG[q] for q in LG if q<=y)));PX.append(N.feats(k,y+1));who.append(n);wt.append(V[k][y][0])
X,PX,who,wt=np.array(rows_),np.array(PX),np.array(who),np.array(wt);tot=np.bincount(who,wt)
avg=lambda v:np.bincount(who,wt*v)/tot
PB={n:(avg(m[0].predict(X)),avg(m[1].predict(X))) for n,m in mo.items()};PL={n:avg(np.clip(v[2],.02,1)) for n,v in N.predict(play,PX).items() if n!='ALL'}

r1=lambda x:round(float(x),1);r2=lambda x:round(float(x),2)
def line(c):return dict(m=c['m'],runs=c['runs'],sr=r1(100*c['runs']/c['balls']) if c['balls'] else 0,avg=r1(c['runs']/c['outs']) if c['outs'] else c['runs'],wkts=c['wk'],econ=r2(6*c['rc']/c['bb']) if c['bb'] else 0)
def name(k):
    u=names[k].most_common(1)[0][0]
    if u in NAMES:return NAMES[u]
    a=u.split()
    if len(a[0])>2 and not a[0].isupper():return u
    rest=' '.join(a[1:]);first=next((w for w in meta[k]['full_name'].split() if w[0]==a[0][0] and w not in a[1:]),None)
    return f'{first} {rest}' if first and len(first)>2 else u
slug=lambda s:re.sub('[^a-z0-9]+','-',unicodedata.normalize('NFKD',s).encode('ascii','ignore').decode().lower()).strip('-')
ids={p['id'] for p in current};shown={p['name'] for p in current};out=[]
for n,k in enumerate(past):
    c=sum(S[k].values(),Counter());hs=max(x['hs'] for x in S[k].values());ly=max(S[k]);u=names[k].most_common(1)[0][0];nm=name(k)
    if nm in shown:nm=f'{nm} ({team[k,ly][1].upper()} {ly})' if len(team[k,ly][1])<5 else f'{nm} ({ly})'
    shown.add(nm);i=slug(nm)
    while i in ids:i+='-2'
    ids.add(i);role=meta[k]['playing_role'];b,w=int(bat[n]),int(bowl[n]);bpm=c['bb']/c['m'];country=COUNTRY.get(u,meta[k]['country'])
    if 'keeper' in role.lower() or c['st']>=5:R='WK'
    elif 'llrounder' in role:R='AR' if min(b,w)>=40 else 'BOWL' if w>b else 'BAT'
    elif 'Bowler' in role:R='BOWL'
    elif 'atter' in role:R='BAT'
    else:R='BOWL' if bpm>=9 else 'BAT'
    R=ROLE.get(u,R)
    out.append(dict(id=i,cricsheetId=k,name=nm,role=R,country=country,isOverseas=country!='India',batting=b,bowling=w,past=True,
      stats=dict(career=dict(line(c),hs=hs,fifties=c['50'],hundreds=c['100'],stumpings=c['st']),last=dict(year=ly,team=team[k,ly][1],**line(S[k][ly])))))
    impact['players'][i]=[[r2(PB[q][j][n]) for q in PB] for j in(0,1)]+[[r2(PL[q][n]) for q in PL]]
keep={p['id'] for p in current+out};impact['players']={k:v for k,v in impact['players'].items() if k in keep}
players['players']=current+out
dump=lambda o,fn:open(f'{OUT}/{fn}','w').write(json.dumps(o,ensure_ascii=False,separators=(',',':')))
dump(players,'players.json');dump(impact,'ml-impact.json')
print(len(current),'current +',len(out),'past =',len(keep),Counter(p['role'] for p in out),'overseas',sum(p['isOverseas'] for p in out))
