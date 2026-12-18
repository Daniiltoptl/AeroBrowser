#!/usr/bin/env bash
# Prepare a pinned leaf certificate. Only the public certificate leaves this host.
set -euo pipefail
umask 077
[[ $(id -un) == aero && $(id -u) != 0 ]]
mkdir -p "$HOME/.config/aero-service"
cd "$HOME/.config/aero-service"
if [[ ! -s tls.pem ]]; then
  [[ ! -e tls.key ]]
  openssl req -x509 -newkey rsa:3072 -nodes -days 825 \
    -keyout tls.key -out tls.pem -subj /CN=agent.aero.invalid \
    -addext "subjectAltName=DNS:agent.aero.invalid" -addext "basicConstraints=critical,CA:FALSE"
fi
openssl x509 -in tls.pem -outform DER | base64 -w0
echo
if systemctl --user show-environment >/dev/null 2>&1; then echo USER_MANAGER; fi
if [[ $(loginctl show-user aero -p Linger --value 2>/dev/null || :) == yes ]]; then echo LINGER; fi
if command -v crontab >/dev/null; then echo CRON; fi
