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
app="$stage/bundle/Aero-linux-x64/Aero"
[[ -x $app && -x $stage/bundle/start.sh && -x $stage/bundle/desktop.sh ]]
# A first run in a disposable profile writes a greeting flag after the shell loads.
# Never touch the owner's active chat session or disable the Chromium sandbox.
ulimit -c 0
"$app" --user-data-dir="$stage/profile" --ozone-platform=headless --disable-gpu \
  >"$stage/app.log" 2>&1 </dev/null &
pid=$!
for _ in {1..10}; do
  sleep 1
  kill -0 "$pid" 2>/dev/null || break
  if grep -aqF 'greeted-v3' "$stage/profile/Local Storage/leveldb/"* 2>/dev/null; then break; fi
done
kill "$pid" 2>/dev/null || true
wait "$pid" || true
pid=
if ! grep -aqF 'greeted-v3' "$stage/profile/Local Storage/leveldb/"* 2>/dev/null; then
  if grep -Eqi 'no usable sandbox|setuid sandbox|failed to move to new namespace|zygote_host_impl' "$stage/app.log"; then exit 41; fi
  if grep -qi 'error while loading shared libraries' "$stage/app.log"; then exit 42; fi
  exit 43
fi
# Use immutable release directories. Swapping current never stops a running session.
release="releases/$2-$1"
if [[ ! -d $release ]]; then
  mv -T "$stage/bundle" "$release"
fi
if [[ -L current && $(readlink current) != "$release" ]]; then
  ln -s "$(readlink current)" "$stage/previous"
  mv -Tf "$stage/previous" previous
fi
ln -s "$release" "$stage/current"
mv -Tf "$stage/current" current
echo AERO_INSTALLED
