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
