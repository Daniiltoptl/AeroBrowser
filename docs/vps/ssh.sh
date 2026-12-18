#!/usr/bin/env bash
# GitHub runner only. No agent, no password fallback, no unverified host keys.
set -euo pipefail
umask 077
fail() { printf '::error::%s\n' "$1" >&2; exit 1; }
[[ ${VPS_USER:-} == aero ]] || fail 'VPS_USER must be the dedicated aero account.'
[[ ${VPS_HOST:-} =~ ^[a-zA-Z0-9][a-zA-Z0-9.-]*$ ]] || fail 'Check VPS_HOST. Use a hostname or IPv4 address only.'
[[ -n ${VPS_KNOWN_HOSTS:-} && -n ${VPS_SSH_KEY:-} ]] || fail 'Missing SSH secrets.'
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
printf '%s\n' "$VPS_SSH_KEY" | tr -d '\r' > "$tmp/key"
printf '%s\n' "$VPS_KNOWN_HOSTS" | tr -d '\r' > "$tmp/known_hosts"
unset VPS_SSH_KEY VPS_KNOWN_HOSTS
ssh-keygen -y -P '' -f "$tmp/key" >/dev/null 2>&1 || fail 'VPS_SSH_KEY is incomplete, invalid or encrypted.'
ssh-keygen -F "$VPS_HOST" -f "$tmp/known_hosts" >/dev/null 2>&1 || fail 'VPS_KNOWN_HOSTS has no matching host.'
remote() {
  local rc=0
  ssh -F /dev/null -T -i "$tmp/key" -o BatchMode=yes -o IdentitiesOnly=yes \
    -o UserKnownHostsFile="$tmp/known_hosts" -o GlobalKnownHostsFile=/dev/null \
    -o StrictHostKeyChecking=yes -o HostKeyAlgorithms=ssh-ed25519 \
    -o ConnectTimeout=15 -o ServerAliveInterval=15 -o ServerAliveCountMax=3 \
    -o ClearAllForwardings=yes -o ForwardAgent=no \
    "$VPS_USER@$VPS_HOST" "$@" >"$tmp/out" 2>"$tmp/err" || rc=$?
  # Never print SSH or remote shell output to a public Actions log.
  if ((rc == 255)); then
    if grep -qi 'Permission denied' "$tmp/err"; then
      fail 'SSH authentication rejected. Check the public key and permissions for the deployment user.'
    elif grep -Eqi 'host key verification failed|identification has changed|no matching host key' "$tmp/err"; then
      fail 'Host key check failed. Verify the server key in its trusted console.'
    elif grep -Eqi 'timed out|connection refused|no route to host|could not resolve' "$tmp/err"; then
      fail 'SSH endpoint unreachable from GitHub Actions.'
    fi
    fail 'SSH connection failed.'
  fi
  return "$rc"
}

case ${1:-} in
  check)
    remote bash -s < docs/vps/check.sh || fail 'Remote account, OS, architecture or free space check failed.'
    grep -Fxq AERO_OK "$tmp/out" || fail 'The expected remote check did not run.'
    echo 'Verified SSH, non-root account, Ubuntu x64 and available disk space.'
    for item in desktop libraries; do
      if grep -Fxq "missing-$item" "$tmp/out"; then
        echo "::warning::Missing optional host prerequisites for $item. See docs/vps."
      fi
    done
    ;;
  *) fail 'Unknown operation.' ;;
esac
