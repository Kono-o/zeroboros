import json, pathlib, time, urllib.request, sys
from pathlib import Path
def cpu():
    v=list(map(int,Path('/proc/stat').read_text().splitlines()[0].split()[1:9]))
    return sum(v),sum(v[3:5])
def metrics():
    a,b=cpu()
    time.sleep(1)
    c,d=cpu()
    m={k:int(v.split()[0]) for k,v in (s.split(':',1) for s in Path('/proc/meminfo').read_text().splitlines())}
    temp=None
    for h in Path('/sys/class/hwmon').glob('hwmon*'):
        try:
            if (h/'name').read_text().strip() in ('k10temp','coretemp'):
                temp=round(int((h/'temp1_input').read_text())/1000,1)
        except (OSError,ValueError): pass
    return dict(cpu=round(100*(1-(d-b)/max(1,c-a)),1),ram=round(100*(1-m['MemAvailable']/m['MemTotal']),1),temp=temp,uptime=int(float(Path('/proc/uptime').read_text().split()[0])))
import hmac, secrets, base64, urllib.parse
def verified(url,key):
    nonce=secrets.token_hex(16)
    host=urllib.parse.urlsplit(url).hostname
    req=urllib.request.Request(url+'/api/identity?nonce='+nonce,headers={'User-Agent':'Boros-Agent/1.0'})
    try:
        with urllib.request.build_opener(NoRedirect).open(req,timeout=4) as response:
            proof=json.loads(response.read(512))['proof']
        expected=base64.b64encode(hmac.digest(key.encode(),f'boros-host:{host}:{nonce}'.encode(),'sha256')).decode()
        return hmac.compare_digest(proof,expected)
    except (OSError,ValueError,KeyError,TypeError):
        return False
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args):return None
if __name__=='__main__':
    data=metrics()
    if len(sys.argv)==1: print(json.dumps(data))
    else:
        cfg=json.loads(Path(sys.argv[1]).read_text())
        url=cfg['url']
        if not verified(url,cfg['key']):
            raise RuntimeError('Waiting for verified Boros endpoint')
        req=urllib.request.Request(url+'/api/heartbeat',json.dumps(data).encode(),{'User-Agent':'Boros-Agent/1.0','Authorization':'Bearer '+cfg['key'],'Content-Type':'application/json'})
        with urllib.request.build_opener(NoRedirect).open(req,timeout=12) as r:
            if r.status!=201: raise RuntimeError('Heartbeat rejected')
