#!/usr/bin/env bash
# Never interrupt a running chat or stop the process that owns the VNC session.
set -euo pipefail
umask 077
[[ $(id -un) == aero && $(id -u) != 0 ]]
[[ -S /tmp/.X11-unix/X17 ]] || exit 51
cd "$HOME/Aero-VPS/current"
export DISPLAY=:17 AERO_OWNER_SIGNAL=1
unset SESSION_MANAGER DBUS_SESSION_BUS_ADDRESS
signal="$HOME/.config/aero-owner/window-ready"
ready(){
  [[ -f $signal ]] || return 1
  local pid
  pid=$(cat "$signal")
  [[ $pid =~ ^[1-9][0-9]*$ ]] && kill -0 "$pid" 2>/dev/null
}
if ready; then
  if [[ ${1:-} != restart ]]; then echo AERO_WINDOW; exit 0; fi
  # The owner closes their old window after saving drafts. Allow time for
  # Electron to release its profile lock before launching the current build.
  for _ in {1..80}; do
    if ! ready; then sleep 2; break; fi
    sleep 1
  done
  if ready; then exit 55; fi
fi
nohup setsid dbus-run-session -- ./owner.sh </dev/null >/dev/null 2>&1 &
for _ in {1..50}; do
  sleep 1
  if ready; then echo AERO_WINDOW; exit 0; fi
done
exit 52
