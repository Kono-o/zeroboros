import json,urllib.request as u,urllib.error as e,pathlib
opener=u.build_opener();opener.addheaders=[("User-Agent","Boros-Verify/1.0")];u.install_opener(opener)
d=pathlib.Path.home()/'.config/boros'
url=json.loads((d/'agent.json').read_text())['url']
import agent
if not agent.verified(url,json.loads((d/"agent.json").read_text())["key"]): raise SystemExit("Unverified dashboard host")
key=(d/'read.key').read_text().strip()
for p in ['','/app.js','/api/status','/api/history','/api/outages','/api/uptime','/api/metrics']:
    with u.urlopen(u.Request(url+p,headers={'Authorization':'Bearer '+key} if p.startswith('/api') else {}),timeout=12) as r:
        print(p,r.status, (json.load(r) if p not in ('','/app.js','/api/history') else len(r.read())))
for p in ['status','heartbeat']:
    try:u.urlopen(u.Request(url+'/api/'+p,headers={'Authorization':'Bearer '+key} if p=='heartbeat' else {}))
    except e.HTTPError as err:assert err.code==401;print(p,'access control OK')
    else:raise AssertionError(p)
