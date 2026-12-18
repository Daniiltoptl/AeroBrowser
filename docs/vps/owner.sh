#!/usr/bin/env bash
# Keep the web chat profile separate from ordinary browsing.
set -eu
umask 077
cd "$(dirname "$0")"
profile="$HOME/.config/aero-owner"
mkdir -p "$profile"
exec ./start.sh --aero-owner --user-data-dir="$profile"
