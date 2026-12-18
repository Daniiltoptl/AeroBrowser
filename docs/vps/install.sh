#!/usr/bin/env bash
# Run via SSH as the deployment user with the tarball on stdin.
set -euo pipefail
umask 077
[[ $(id -un) == aero && $(id -u) != 0 ]]
[[ $1 =~ ^[a-f0-9]{64}$ && $2 =~ ^[a-f0-9]{40}$ ]]
base="$HOME/Aero-VPS"
mkdir -p "$base/releases"
cd "$base"
[[ ! -e current || -L current ]]
[[ ! -e previous || -L previous ]]
stage=$(mktemp -d "$base/.incoming.XXXXXXXX")
cleanup() {
  if [[ -n ${pid:-} ]]; then kill "$pid" 2>/dev/null || true; fi
  rm -rf -- "$stage"
}
trap cleanup EXIT
cat > "$stage/bundle.tar.gz"
printf '%s  %s\n' "$1" "$stage/bundle.tar.gz" | sha256sum -c --status
mkdir "$stage/bundle"
tar -xzf "$stage/bundle.tar.gz" --no-same-owner -C "$stage/bundle"
version=$(cat "$stage/bundle/Aero-linux-x64/version")
expected=$(cat "$stage/bundle/runtime.sha256")
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && $expected =~ ^[a-f0-9]{64}$ ]]
runtime="electron-v$version-linux-x64.zip"
verify() { printf '%s  %s\n' "$expected" "$1" | sha256sum -c --status; }
mkdir -p cache
if ! verify "cache/$runtime" 2>/dev/null; then
  curl --proto '=https' -fsSL --retry 2 --max-time 150 \
    "https://github.com/electron/electron/releases/download/v$version/$runtime" -o "$stage/runtime.zip" || exit 44
  verify "$stage/runtime.zip" || exit 45
  mv -f "$stage/runtime.zip" "cache/$runtime"
fi
if command -v unzip >/dev/null; then
  unzip -oq "cache/$runtime" -d "$stage/bundle/Aero-linux-x64" || exit 46
else
  python3 -m zipfile -e "cache/$runtime" "$stage/bundle/Aero-linux-x64" || exit 46
  chmod 700 "$stage/bundle/Aero-linux-x64/"{electron,chrome_crashpad_handler,chrome-sandbox}
fi
mv "$stage/bundle/Aero-linux-x64/electron" "$stage/bundle/Aero-linux-x64/Aero"
rm "$stage/bundle/Aero-linux-x64/resources/default_app.asar"
(cd "$stage/bundle" && sha256sum -c --status executable.sha256) || exit 45
release="releases/$2-$1"
if [[ ! -d $release ]]; then
  mv -T "$stage/bundle" "$release"
fi
app="$base/$release/Aero-linux-x64/Aero"
[[ -x $app && -x $release/start.sh && -x $release/desktop.sh ]]
# A first run in a disposable profile writes a greeting flag after the shell loads.
# Never touch the owner's active chat session or disable the Chromium sandbox.
ulimit -c 0
"$base/$release/start.sh" --ozone-platform=headless --user-data-dir="$stage/profile" --disable-gpu \
  >"$stage/app.log" 2>&1 </dev/null &
pid=$!
for _ in {1..20}; do
  sleep 1
  kill -0 "$pid" 2>/dev/null || break
  if grep -aqF 'greeted-v3' "$stage/profile/Local Storage/leveldb/"* 2>/dev/null; then break; fi
done
kill "$pid" 2>/dev/null || true
wait "$pid" || true
pid=
if ! grep -aqF 'greeted-v3' "$stage/profile/Local Storage/leveldb/"* 2>/dev/null; then
  cp "$stage/app.log" "$base/last-startup.log"
  if grep -Eqi 'no usable sandbox|setuid sandbox|suid sandbox|sandbox_linux|failed to move to new namespace|zygote_host_impl' "$stage/app.log"; then exit 41; fi
  if grep -qi 'error while loading shared libraries' "$stage/app.log"; then exit 42; fi
  if grep -qi 'permission denied' "$stage/app.log"; then exit 47; fi
  if grep -Eqi 'out of memory|cannot allocate memory' "$stage/app.log"; then exit 48; fi
  exit 43
fi
# Use immutable release directories. Swapping current never stops a running session.
if [[ -L current && $(readlink current) != "$release" ]]; then
  ln -s "$(readlink current)" "$stage/previous"
  mv -Tf "$stage/previous" previous
fi
ln -s "$release" "$stage/current"
mv -Tf "$stage/current" current
echo AERO_INSTALLED
