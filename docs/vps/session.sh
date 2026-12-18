#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")"
unset SESSION_MANAGER DBUS_SESSION_BUS_ADDRESS
exec dbus-run-session -- bash -c 'openbox & exec bash ./start.sh'
