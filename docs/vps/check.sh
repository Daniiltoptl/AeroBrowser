#!/usr/bin/env bash
# Read-only preflight. Send only fixed status markers to the runner.
set -euo pipefail
[[ $(id -un) == aero && $(id -u) != 0 && -w $HOME ]]
[[ $(uname -m) == x86_64 ]]
grep -Eq '^ID="?ubuntu"?$' /etc/os-release
[[ $(df -Pk "$HOME" | awk 'END {print $4}') -ge 786432 ]]
for program in tigervncserver tigervncpasswd openbox dbus-run-session; do
  command -v "$program" >/dev/null || { echo missing-desktop; break; }
done
libs=$(/sbin/ldconfig -p)
for library in libnss3.so libgtk-3.so.0 libasound.so.2 libgbm.so.1 libatomic.so.1 libxkbcommon.so.0; do
  [[ $libs == *"$library "* ]] || { echo missing-libraries; break; }
done
echo AERO_OK

# A window can finish loading while the loopback relay is still unavailable.
# No POSTs, device tokens, user prompts or browser data are needed here.
signal="$HOME/.config/aero-owner/window-ready"
if [[ -f $signal ]]; then
  pid=$(cat "$signal")
  if [[ $pid =~ ^[1-9][0-9]*$ ]] && kill -0 "$pid" 2>/dev/null; then
    code=$(curl -q --noproxy '*' --silent --max-time 4 --output /dev/null \
      --write-out '%{http_code}' http://127.0.0.1:47821/step) || code=000
    case $code in
      403) echo AERO_LISTENING ;;
      000) echo AERO_WAITING ;;
      *) echo AERO_UNEXPECTED ;;
    esac
  else
    echo AERO_STOPPED
  fi
else
  echo AERO_NO_SIGNAL
fi
