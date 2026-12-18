#!/usr/bin/env bash
# Only a detached owner instance from this launcher can be restarted.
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
  # Avoid interrupting active clients. Never stop VNC, the main browser or a different process.
  if curl -q --noproxy '*' -s --max-time 3 -o /dev/null http://127.0.0.1:47821/step; then exit 53; fi
  pid=$(cat "$signal")
  [[ $pid =~ ^[1-9][0-9]*$ ]] || exit 54
  args="/proc/$pid/cmdline"
  grep -Fzxq -- '--aero-owner' "$args" || exit 54
  grep -Fzxq -- "--user-data-dir=$HOME/.config/aero-owner" "$args" || exit 54
  [[ $(readlink "/proc/$pid/exe") == /opt/aero-electron-*/electron ]] || exit 54
  kill -TERM "$pid"
  for _ in {1..15}; do
    if ! kill -0 "$pid" 2>/dev/null || [[ ! -f $signal ]]; then break; fi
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
