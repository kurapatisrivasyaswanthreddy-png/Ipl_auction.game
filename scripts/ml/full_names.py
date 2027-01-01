"""Gives current players their full names where Cricsheet only has initials.

Names are from cricketdata (Hyndman et al.) and the published IPL squads.
Ids never change, because saved rooms refer to players by id.

    python full_names.py <app>/src/data/generated/players.json
"""
import json,sys
NAMES={
 'ds-rathi':'Digvesh Rathi','e-malinga':'Eshan Malinga','v-nigam':'Vipraj Nigam','n-burger':'Nandre Burger','c-connolly':'Cooper Connolly',
 'a-mhatre':'Ayush Mhatre','md-choudhary':'Mukul Choudhary','jg-bethell':'Jacob Bethell','n-sindhu':'Nishant Sindhu','m-siddharth':'Manimaran Siddharth',
 'pp-hinge':'Praful Hinge','ra-bawa':'Raj Bawa','ja-duffy':'Jacob Duffy','pr-veer':'Prashant Veer','r-smaran':'Smaran Ravichandran','r-dhawan':'Rishi Dhawan',
 'n-thushara':'Nuwan Thushara','j-little':'Josh Little','mj-suthar':'Manav Suthar','m-tiwari':'Madhav Tiwari','v-puthur':'Vignesh Puthur','su-parakh':'Sahil Parakh',
 'sr-dubey':'Saurabh Dubey','tl-seifert':'Tim Seifert','aa-kulkarni':'Arshin Kulkarni','dg-nalkande':'Darshan Nalkande','w-o-rourke':"Will O'Rourke",
 'v-viyaskanth':'Vijayakanth Viyaskanth','t-kohler-cadmore':'Tom Kohler-Cadmore','da-payne':'David Payne','dv-malewar':'Danish Malewar','ss-mishra':'Sushant Mishra',
 't-dahiya':'Tejasvi Dahiya','pvsn-raju':'Satyanarayana Raju','l-wood':'Luke Wood','lb-williams':'Lizaad Williams','h-sharma':'Himanshu Sharma',
 'd-madushanka':'Dilshan Madushanka','rs-ghosh':'Ramakrishna Ghosh','t-vijay':'Tripurana Vijay','ks-rathore':'Kunal Singh Rathore','mj-owen':'Mitchell Owen',
 's-joseph':'Shamar Joseph','v-kaverappa':'Vidwath Kaverappa',
}
path=sys.argv[1];text=open(path,encoding='utf8').read();data=json.loads(text)
ids={p['id'] for p in data['players']};missing=set(NAMES)-ids
if missing:sys.exit(f'unknown ids: {missing}')
for p in data['players']:p['name']=NAMES.get(p['id'],p['name'])
names=[p['name'] for p in data['players']]
twice={n for n in names if names.count(n)>1}
if twice:sys.exit(f'two players share a name: {twice}')
open(path,'w',encoding='utf8').write(json.dumps(data,ensure_ascii=False,separators=(',',':'))+('\n' if text.endswith('\n') else ''))
print(len(NAMES),'names')
