from pathlib import Path
import os, hashlib, json, secrets, sys, getpass
p=Path.home()/'.config/boros/keys.json'
password=(getpass.getpass('New dashboard passphrase: ') if sys.stdin.isatty() else sys.stdin.readline().rstrip('\r\n'))
if len(password)<12:sys.exit('Choose at least 12 characters')
keys=json.loads(p.read_text())
if password in keys.values():sys.exit('Do not reuse a key')
salt=secrets.token_hex(16)
token=hashlib.pbkdf2_hmac('sha256',password.encode(),salt.encode(),600000,32).hex()
keys.update(LOGIN_SALT=salt,LOGIN_HASH=hashlib.sha256(token.encode()).hexdigest())
os.umask(0o077)
tmp=p.with_suffix('.new')
with tmp.open('x') as f:json.dump(keys,f)
tmp.replace(p)
print('Verifier ready')
