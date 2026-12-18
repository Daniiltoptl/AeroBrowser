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
    if grep -Fxq AERO_HTTPS "$tmp/out"; then
      echo '::notice::HTTPS chat usage check passed locally.'
    elif grep -Fxq AERO_LISTENING "$tmp/out"; then
      echo '::notice::Local relay answered the read-only check. Model replies have not been tested.'
    elif grep -Fxq AERO_WAITING "$tmp/out"; then
      echo '::notice::Owner window is running. The local relay is not responding.'
    elif grep -Fxq AERO_UNEXPECTED "$tmp/out"; then
      echo '::warning::Unexpected response on the local relay port.'
    else
      echo '::notice::No live owner window signal.'
    fi
    for item in desktop libraries; do
      if grep -Fxq "missing-$item" "$tmp/out"; then
        echo "::warning::Missing optional host prerequisites for $item. See docs/vps."
      fi
    done
    ;;
  owner|restart)
    rc=0
    remote bash -s -- "$1" < docs/vps/open-owner.sh || rc=$?
    case $rc in
      0) grep -Fxq AERO_WINDOW "$tmp/out" || fail 'Window signal missing.' ;;
      51) fail 'Start the private desktop first.' ;;
      55) fail 'The owner window has not finished closing.' ;;
      *) fail 'The owner window did not confirm loading. Check the private desktop.' ;;
    esac
    echo 'Owner window loaded. The web service chooses the model.'
    ;;
  activate)
    revision=$(head -n1 docs/vps/revision)
    [[ $revision =~ ^[0-9a-f]{40}$ ]] || fail 'Invalid release metadata.'
    script=$(python3 -c 'import shlex, sys; print(shlex.quote(sys.stdin.read()))' < docs/vps/activate.sh)
    base64 -d docs/vps/exempt.enc >"$tmp/config"
    rc=0
    remote "bash -c $script -- $revision" <"$tmp/config" || rc=$?
    case $rc in
      0) grep -Fxq AERO_ONLINE "$tmp/out" || fail 'Startup did not finish.' ;;
      55)
        for item in DENIED UNAVAILABLE; do
          if grep -Fxq "$item" "$tmp/out"; then echo "::notice::$item"; fi
        done
        fail 'Owner profile busy. Close the previous owner window.' ;;
      60) fail 'Install the approved revision first.' ;;
      71) fail 'Service settings unavailable.' ;;
      72) fail 'The private desktop is not ready to answer.' ;;
      *) fail 'Could not activate the chat.' ;;
    esac
    if grep -Fxq AERO_WATCH "$tmp/out"; then echo '::notice::Recovery schedule installed.'; fi
    echo '::notice::Local HTTPS verified.'
    if getent ahostsv4 "$VPS_HOST" | awk '{print $1}' | grep -Fxq '195.179.231.14'; then
      echo '::notice::Chat and SSH use the same host.'
    else
      echo '::warning::Chat and SSH hosts differ.'
    fi
    ;;
  verify-files)
    card=$(base64 -w0 docs/vps/test-card.jpg)
    rc=0
    remote python3 - "$card" < docs/vps/verify-local.py || rc=$?
    case $rc in
      0) grep -Fxq LIVE_REPLY "$tmp/out" || fail 'No matching attachment reply.' ;;
      42) fail 'The web composer did not accept the image.' ;;
      43) fail 'The answer did not match both files.' ;;
      *) fail 'The attachment check failed.' ;;
    esac
    echo '::notice::Real chat read the test image and the text file together.'
    ;;
  verify-local)
    remote python3 - < docs/vps/verify-local.py || fail 'Local chat request failed.'
    grep -Fxq LIVE_REPLY "$tmp/out" || fail 'No matching reply.'
    echo '::notice::Signed-in chat and percentage debit verified locally.'
    ;;
  tls)
    remote bash -s < docs/vps/tls.sh || fail 'Certificate preparation failed.'
    head -n1 "$tmp/out" | base64 -d | openssl x509 -inform DER -out "$tmp/cert"
    echo "::notice::AERO_CERT_$(openssl x509 -in "$tmp/cert" -outform DER | xxd -p -c 4096)"
    for item in USER_MANAGER LINGER CRON; do
      if grep -Fxq "$item" "$tmp/out"; then echo "::notice::$item available."; fi
    done
    if getent ahostsv4 mine-hub.fun | awk '{print $1}' | grep -Fxq "$VPS_HOST"; then
      echo '::notice::Domain points to host.'
    else
      echo '::notice::Use a dedicated endpoint.'
    fi
    ;;
  probe)
    revision=$(head -n1 docs/vps/revision)
    [[ $revision =~ ^[0-9a-f]{40}$ ]] || fail 'Invalid release metadata.'
    rc=0
    remote bash -s -- "$revision" < docs/vps/probe.sh || rc=$?
    case $rc in
      0) grep -Fxq AERO_VERIFIED "$tmp/out" || fail 'Missing fresh reply confirmation.' ;;
      51) fail 'Private desktop is unavailable.' ;;
      55) fail 'Owner profile locked. Close the owner window first.' ;;
      60) fail 'Install the pinned owner build first.' ;;
      61) fail 'Owner check exited without a result.' ;;
      62) fail 'Chat page did not finish loading.' ;;
      63) fail 'Manual sign-in or verification required.' ;;
      64) fail 'Skipped to protect unsent input.' ;;
      65) fail 'Message composer unavailable.' ;;
      66) fail 'The chat did not open a fresh conversation.' ;;
      67) fail 'Local pairing or fresh conversation check failed.' ;;
      68) fail 'The composer could not send the test.' ;;
      69) fail 'No valid action received after pressing Send.' ;;
      70) fail 'Response did not match the challenge.' ;;
      *) fail 'Owner check could not run.' ;;
    esac
    echo '::notice::Verified pairing, test step, fresh turn ID and exact live chat reply.'
    ;;
  deploy)
    digest=$(sha256sum aero-vps.tar.gz | cut -d ' ' -f 1)
    revision=$(head -n1 docs/vps/revision)
    [[ $revision =~ ^[0-9a-f]{40}$ && $digest =~ ^[0-9a-f]{64}$ ]] || fail 'Invalid release metadata.'
    script=$(python3 -c 'import shlex, sys; print(shlex.quote(sys.stdin.read()))' < docs/vps/install.sh)
    rc=0
    remote "bash -c $script -- $digest $revision" < aero-vps.tar.gz || rc=$?
    case $rc in
      0) grep -Fxq AERO_INSTALLED "$tmp/out" || fail 'Missing installation confirmation.' ;;
      41) fail 'The VPS blocked the Chromium sandbox. A local administrator must configure it.' ;;
      42) fail 'Missing Linux shared libraries. See docs/vps.' ;;
      43) fail 'Browser startup test failed. The active build was left unchanged.' ;;
      44) fail 'Unable to download the official Electron runtime over HTTPS.' ;;
      45) fail 'Electron runtime failed checksum verification.' ;;
      46) fail 'Install unzip on the host before trying again.' ;;
      47) fail 'Permission denied when starting the application.' ;;
      48) fail 'Insufficient memory to launch the browser.' ;;
      *) fail 'The upload or release installation failed.' ;;
    esac
    echo 'Verified archive and browser startup. The new release is ready in ~/Aero-VPS/current.'
    ;;
  *) fail 'Unknown operation.' ;;
esac
