#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077
cfg="$HOME/.config/boros"
units="$HOME/.config/systemd/user"
mkdir -p "$units" "$HOME/.local/lib/boros"
python3 - "$1" <<'PY'
import sys,json,pathlib,re
url=sys.argv[1].rstrip('/')
if not re.fullmatch(r'https://[a-z0-9.-]+',url):sys.exit('Check URL')
d=pathlib.Path.home()/'.config/boros'
keys=json.loads((d/'keys.json').read_text())
(d/'agent.json').write_text(json.dumps(dict(url=url,key=keys['WRITE_KEY'])))
(d/'read.key').write_text(keys['READ_KEY']+'\n')
PY
install -m600 agent.py "$HOME/.local/lib/boros/"
install -m600 boros.service boros.timer "$units/"
systemctl --user daemon-reload
systemctl --user enable --now boros.timer
systemctl --user start boros.service
systemctl --user list-timers boros.timer
