#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")"
if [ "$(id -u)" = 0 ]; then
  echo 'Запустите под пользователем без root.'
  exit 1
fi
if [ "$(uname -m)" != x86_64 ]; then echo 'Требуется x86_64'; exit 1; fi
for exe in tigervncserver dbus-run-session openbox; do
  command -v "$exe" >/dev/null || { echo "Не установлено: $exe"; exit 1; }
done
exec tigervncserver :17 -localhost yes -SecurityTypes VncAuth -geometry 1440x900 -depth 24 -xstartup "$PWD/session.sh"
