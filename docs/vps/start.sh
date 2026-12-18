#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")"
if [ "$(id -u)" = 0 ]; then
  echo 'Запустите Aero под отдельным пользователем без root.'
  exit 1
fi
if [ "$(uname -m)" != x86_64 ]; then
  echo 'Эта сборка предназначена для Ubuntu x86_64.'
  exit 1
fi
if [ "${1:-}" != --ozone-platform=headless ] && [ -z "${DISPLAY:-}" ] && [ -z "${WAYLAND_DISPLAY:-}" ]; then
  echo 'Откройте графическую сессию. Для TigerVNC используйте bash desktop.sh'
  exit 1
fi
version=$(cat Aero-linux-x64/version)
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
runtime="/opt/aero-electron-$version/electron"
if [[ -x $runtime ]]; then
  read -r expected _ < executable.sha256
  printf '%s  %s\n' "$expected" "$runtime" | sha256sum -c --status
  exec "$runtime" "$PWD/Aero-linux-x64/resources/app.asar" "$@"
fi
exec ./Aero-linux-x64/Aero "$@"
