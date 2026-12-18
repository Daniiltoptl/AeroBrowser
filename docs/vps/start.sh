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
if [ -z "${DISPLAY:-}" ] && [ -z "${WAYLAND_DISPLAY:-}" ]; then
  echo 'Откройте графическую сессию. Для TigerVNC используйте bash desktop.sh'
  exit 1
fi
exec ./Aero-linux-x64/Aero
