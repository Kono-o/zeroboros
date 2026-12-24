# Remote access

SSH and the desktop are reached over a private ZeroTier network. VNC listens on localhost only, so it needs an SSH tunnel.

## ZeroTier and UFW

ZeroTier opens extra random UDP ports that UFW blocks, which makes phone connections drop. Pin it to 9993 and allow that port:

```sh
sudo install -m644 zerotier-local.conf /var/lib/zerotier-one/local.conf  # merge by hand if one exists
sudo ufw allow 9993/udp
sudo systemctl restart zerotier-one
```

After switching between Wi-Fi and mobile data, allow a minute or two for ZeroTier to reconnect.

If large packets stall over mobile data, lower the MTU for the phone's route:

```sh
sudo ip route replace PHONE_IP/32 dev ZT_INTERFACE mtu 1200
```

## SSH from Termux

Copy `termux-setup.sh` to the PC's home folder as `boros-termux.sh`, fill in the settings at the top, copy it to the phone with `scp`, and run it in Termux. It creates a phone key limited to the phone's ZeroTier address and adds a `boros` command.

## Desktop

`boros-vnc.service` shares the LightDM and X11 desktop with x11vnc, including the login screen. Create its password first with `sudo x11vnc -storepasswd /etc/boros-vnc.rfbauth`.

## Starting after a power cut

Enable the BIOS option that powers the PC on when electricity returns. On Gigabyte boards: Power > AC BACK > Always On.
