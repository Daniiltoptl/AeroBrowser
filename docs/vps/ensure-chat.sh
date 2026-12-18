#!/usr/bin/env bash
# Run only for the dedicated account, in the private VNC session.
set -euo pipefail
umask 077
[[ $(id -un) == aero && $(id -u) != 0 ]]
cd "$HOME/Aero-VPS/current"
dir="$HOME/.config/aero-service"
[[ -f "$dir/enabled" ]] || exit 0
exec 9>"$dir/runner.lock"
flock -n 9 || exit 0
export DISPLAY=:17 AERO_OWNER_SIGNAL=1 AERO_PUBLIC=1
unset SESSION_MANAGER DBUS_SESSION_BUS_ADDRESS
if [[ ! -S /tmp/.X11-unix/X17 ]]; then
  [[ -s "$HOME/.config/tigervnc/passwd" || -s "$HOME/.vnc/passwd" ]]
  timeout 20 tigervncserver :17 -localhost yes -SecurityTypes VncAuth -geometry 1440x900 -depth 24 \
    -xstartup /usr/bin/openbox 9>&- </dev/null >/dev/null 2>&1
fi
[[ -S /tmp/.X11-unix/X17 ]]
dbus-run-session -- ./owner.sh 9>&- </dev/null >/dev/null 2>&1
