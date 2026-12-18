#!/usr/bin/env bash
# Manual only. Do not disturb an active profile or start a public VNC listener.
set -euo pipefail
umask 077
[[ $(id -un) == aero && $(id -u) != 0 ]]
cd "$HOME/Aero-VPS/current"
[[ $1 =~ ^[0-9a-f]{40}$ && $(pwd -P) == "$HOME/Aero-VPS/releases/$1-"* ]] || exit 60
profile="$HOME/.config/aero-owner"
[[ ! -e $profile/SingletonLock && ! -L $profile/SingletonLock ]] || exit 55
if [[ ! -S /tmp/.X11-unix/X17 ]]; then
  [[ -s "$HOME/.config/tigervnc/passwd" || -s "$HOME/.vnc/passwd" ]] || exit 51
  # Keep the private desktop alive when the diagnostic window exits.
  timeout 20 tigervncserver :17 -localhost yes -SecurityTypes VncAuth -geometry 1440x900 -depth 24 \
    -xstartup /usr/bin/openbox >/dev/null 2>&1 </dev/null || exit 51
fi
[[ -S /tmp/.X11-unix/X17 ]] || exit 51
export DISPLAY=:17
unset SESSION_MANAGER DBUS_SESSION_BUS_ADDRESS
status="$profile/probe-status"
rm -f -- "$status"
trap 'rm -f -- "$status"' EXIT
AERO_OWNER_PROBE=1 timeout -k 10 165 dbus-run-session -- ./owner.sh </dev/null >/dev/null 2>&1 || exit 61
[[ -s $status ]] || exit 61
case $(cat "$status") in
  verified) echo AERO_VERIFIED ;;
  loading) exit 62 ;;
  login|challenge) exit 63 ;;
  draft) exit 64 ;;
  composer) exit 65 ;;
  history) exit 66 ;;
  ready|pair) exit 67 ;;
  send) exit 68 ;;
  reply) exit 69 ;;
  mismatch) exit 70 ;;
  *) exit 61 ;;
esac
