#!/usr/bin/env bash
# Package a Linux x64 build. Do not include a chat profile, SSH keys or local configs.
set -euo pipefail
install -m 755 docs/vps/{start,desktop,session}.sh dist/
tar -C dist -czf aero-vps.tar.gz Aero-linux-x64 start.sh desktop.sh session.sh
