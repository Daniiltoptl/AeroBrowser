#!/usr/bin/env bash
# Send the app and launchers. The host reuses a verified Electron release.
set -euo pipefail
install -m 755 docs/vps/{start,desktop,session,owner,ensure-chat}.sh dist/
cd dist
version=$(cat Aero-linux-x64/version)
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
ELECTRON_CHECKSUMS="${ELECTRON_CHECKSUMS:-$PWD/../node_modules/electron/checksums.json}" node -e 'const file="electron-v"+process.argv[1]+"-linux-x64.zip"
const hash=require(process.env.ELECTRON_CHECKSUMS)[file]
if (!hash) process.exit(1)
console.log(hash)' "$version" > runtime.sha256
sha256sum Aero-linux-x64/Aero > executable.sha256
tar --mtime=@0 --owner=0 --group=0 -czf ../aero-vps.tar.gz Aero-linux-x64/resources/app.asar Aero-linux-x64/version \
  runtime.sha256 executable.sha256 start.sh desktop.sh session.sh owner.sh ensure-chat.sh
