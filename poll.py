import json,os,secrets,sys,urllib.request
from pathlib import Path

class Direct(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args): return None

def accepted(reply,boot,nonce):
    return reply==dict(nonce=nonce,boot=boot,action='restart')

def poll():
    key=Path('/etc/boros-control.key').read_text().strip()
    url=Path('/etc/boros-control.url').read_text().strip().rstrip('/')
    if not url.startswith('https://'):raise ValueError('HTTPS URL required')
    boot=Path('/proc/sys/kernel/random/boot_id').read_text().strip().replace('-','')
    nonce=secrets.token_hex(16)
    req=urllib.request.Request(url+'/api/control/poll',
        json.dumps(dict(boot=boot,nonce=nonce)).encode(),
        {'User-Agent':'Boros-Control/1','Authorization':'Bearer '+key,'Content-Type':'application/json'})
    with urllib.request.build_opener(Direct).open(req,timeout=8) as r:
        if r.status!=200:return False
        return accepted(json.loads(r.read(1024)),boot,nonce)

if __name__=='__main__':
    sys.exit(42 if poll() else 0)
