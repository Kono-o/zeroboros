# Boros

PC availability monitor: a Linux agent sends heartbeats to a Cloudflare Worker, which serves a dashboard, a JSON API, phone alerts and a remote restart button.

The Linux user timer sends CPU and memory percentages, CPU temperature (°C, nullable) and boot uptime (seconds) every 30 seconds. It runs even before login because lingering is enabled. No desktop contents or process names are sent.

## Setup

Nothing private is stored in this repository. `wrangler.jsonc` is git-ignored, and keys live in `~/.config/boros/` and `/etc/`.

1. `npm ci`, then `cp wrangler.example.jsonc wrangler.jsonc`.
2. `npx wrangler d1 create zero-boros`, then put the database ID in `wrangler.jsonc`.
3. `npx wrangler d1 execute zero-boros --remote --file schema.sql`
4. Create `~/.config/boros/keys.json` (mode 600) with random `READ_KEY`, `WRITE_KEY` and `POLL_KEY`, plus a `VAPID_PUBLIC` / `VAPID_PRIVATE` pair. Then run `python3 set-password.py`.
5. Deploy and install the agent as described under Maintenance. Heartbeats before login need `loginctl enable-linger`.

For the restart button:

```sh
sudo useradd --system --no-create-home --shell /usr/sbin/nologin boros-control
sudo install -Dm644 poll.py /usr/local/lib/boros/poll.py
sudo install -m400 -o boros-control /path/to/file-with-POLL_KEY /etc/boros-control.key
echo https://YOUR_WORKER.YOUR_SUBDOMAIN.workers.dev | sudo tee /etc/boros-control.url
sudo install -m644 boros-control.service boros-control.timer /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now boros-control.timer
```

See [remote/](remote/README.md) for SSH and desktop access over ZeroTier.

## Read the API

Sign in with the dashboard passphrase. The browser session lasts 30 days or until Lock. To change the password, run `python3 set-password.py` locally and redeploy with the secrets file as below. This invalidates previous sessions. For API clients only, copy the read key with the command below. Clipboard history and remote desktop clipboard sharing can retain copies.

```sh
xclip -selection clipboard < ~/.config/boros/read.key
```

Use the deployed dashboard origin as BASE. All timestamps are Unix seconds. All telemetry GET requests require the same read key in the Authorization header. Never publish this key in a public front end. Use a server-side proxy with a limited response for a public status page. Keep keys.json and agent.json private to the PC.

```sh
BASE=$(python3 -c 'import json,pathlib;print(json.loads((pathlib.Path.home()/".config/boros/agent.json").read_text())["url"])')
printf 'Authorization: Bearer %s\n' "$(cat ~/.config/boros/read.key)" | curl -fsS -H @- "$BASE/api/status"
```

| Path | Response |
| --- | --- |
| /api/status | device, status, last_seen, age_seconds, now |
| /api/metrics | Status and last reported cpu_percent, ram_percent, temperature_c, uptime_seconds |
| /api/history | Last 24 hours of samples in chronological order with t, cpu, ram, temp, uptime |
| /api/uptime | Availability over the last 24 hours or since monitoring started, whichever is shorter |
| /api/outages | Recent missed-heartbeat intervals with start and stop. An open interval has a null stop. |

## Widget or lamp

Poll every 30–60 seconds. Map green to online, red to offline, and amber to unknown. Offline means the PC has not reported in 75 seconds. Possible causes include power loss, a PC crash, internet failure or a stopped agent. The service cannot distinguish these or verify AVNC availability.

```js
async function lampColor(base, readKey) {
  try {
    const response = await fetch(base + '/api/status', {
      headers: {Authorization: 'Bearer ' + readKey},
      signal: AbortSignal.timeout(8000)
    })
    if (!response.ok) return 'amber'
    const {status} = await response.json()
    return status === 'online' ? 'green' : status === 'offline' ? 'red' : 'amber'
  } catch { return 'amber' }
}
```

## Maintenance

Raw samples expire after seven days on the next heartbeat. Outage intervals persist. The read API returns up to 100 completed outages and the ongoing outage. To subscribe, open the dashboard on Android Chrome, tap Enable alerts, and allow notifications. Cloudflare checks every 15 seconds and pushes once per detected outage and once when the heartbeat resumes. Clear site permissions to stop alerts.

- Inspect with `systemctl --user status boros.timer` and `journalctl --user -u boros.service -n 20`.
- Pause with `systemctl --user disable --now boros.timer`. Restart with `systemctl --user enable --now boros.timer`.
- Test with `npm ci && npm test`. The tests use SQLite and local D1.
- Publish code changes with `npx wrangler deploy --secrets-file "$HOME/.config/boros/keys.json"` from this directory. Install the agent with `./install.sh https://YOUR_WORKER.YOUR_SUBDOMAIN.workers.dev`. Run `python3 verify.py` after deployment.

## Restart and notifications

Force restart requires an active browser session, explicit confirmation and re-entry of the dashboard password. A read key cannot queue restarts. The independent system timer polls every 15 seconds. Commands expire after 60 seconds, are consumed once and cannot cross boots. Linux ignores shutdown inhibitors but still uses systemd shutdown. Unsaved work can be lost. This requires a responsive OS and network.

Inspect with `systemctl list-timers boros-control.timer`. A skipped condition is normal when there is no command. Disable with `sudo systemctl disable --now boros-control.timer`. The poller runs as the non-login boros-control account. Keep /etc/boros-control.key private.

Install Boros from Android Chrome and open it from the launcher. Enable alerts, then use Test notification to send a real push after 10 seconds and inspect Android attribution. Android/Chrome decide whether to delegate notification display to the installed WebAPK.
