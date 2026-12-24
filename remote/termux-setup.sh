#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail
umask 077
# Fill these in on your own copy. Do not commit it.
PC_IP=''        # PC's ZeroTier address
PC_USER=''      # Linux login name
PC_HOST_KEY=''  # first two fields of /etc/ssh/ssh_host_ed25519_key.pub
PHONE_IP=''     # phone's ZeroTier address
[[ $PC_IP && $PC_USER && $PC_HOST_KEY && $PHONE_IP ]] || { echo 'Fill in the settings at the top first.'; exit 1; }
if [[ ${1:-} == --authorize ]]; then
  [[ ${SSH_CONNECTION%% *} == "$PHONE_IP" ]] || { echo "Connect from the phone over ZeroTier."; exit 1; }
  IFS= read -r line
  prefix="from=\"$PHONE_IP\",no-agent-forwarding,no-port-forwarding,no-X11-forwarding ssh-ed25519 "
  [[ $line == "$prefix"* ]] || exit 1
  pub=${line#"$prefix"}
  [[ $pub =~ ^[A-Za-z0-9+/]{68,}={0,2}[[:space:]]phone-boros$ ]] || exit 1
  printf 'ssh-ed25519 %s\n' "$pub" | ssh-keygen -lf - >/dev/null
  mkdir -p "$HOME/.ssh"
  file="$HOME/.ssh/authorized_keys"
  touch "$file"
  chmod 600 "$file"
  grep -qxF -- "$line" "$file" || printf '\n%s\n' "$line" >> "$file"
  exit 0
fi
: "${PREFIX:?Run this inside Termux}"
dir=$HOME/.ssh
key=$dir/boros_ed25519
mkdir -p "$dir"
chmod 700 "$dir"
printf '%s\n' "$PC_IP $PC_HOST_KEY" > "$dir/boros_hosts"
if [[ ! -e $key ]]; then
  echo 'Choose a passphrase to protect the key on your phone.'
  ssh-keygen -t ed25519 -a 64 -C phone-boros -f "$key"
fi
[[ -s $key.pub ]] || { echo 'Public key missing. No changes made to the PC.'; exit 1; }
cat > "$dir/boros_config" <<CONFIG
Host boros
    HostName $PC_IP
    User $PC_USER
    IdentityFile ~/.ssh/boros_ed25519
    IdentitiesOnly yes
    UserKnownHostsFile ~/.ssh/boros_hosts
    StrictHostKeyChecking yes
    HostKeyAlgorithms ssh-ed25519
    UpdateHostKeys no
    ServerAliveInterval 20
    ServerAliveCountMax 3
    ConnectTimeout 12
    ForwardAgent no
CONFIG
dest=$PREFIX/bin/boros
if [[ -e $dest ]] && ! grep -q '^# Boros Termux shortcut$' "$dest"; then
  echo "An unrelated command already exists at $dest"; exit 1
fi
{
  printf '#!%s/bin/bash\n' "$PREFIX"
  cat <<'CMD'
# Boros Termux shortcut
exec ssh -F "$HOME/.ssh/boros_config" boros "$@"
CMD
} > "$dest"
chmod 700 "$dest"
echo 'Enter your Linux login password to authorize the phone key.'
printf 'from="%s",no-agent-forwarding,no-port-forwarding,no-X11-forwarding %s\n' "$PHONE_IP" "$(cat "$key.pub")" |
 ssh -F "$dir/boros_config" -o PreferredAuthentications=password -T boros 'bash ~/boros-termux.sh --authorize'
echo 'Testing key login. Enter the key passphrase if prompted.'
ssh -F "$dir/boros_config" -o PasswordAuthentication=no -o KbdInteractiveAuthentication=no boros 'whoami; hostname'
echo 'Ready. Type boros to connect, or press Ctrl+D to disconnect.'
