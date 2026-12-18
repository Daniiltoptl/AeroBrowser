#!/usr/bin/env bash
set -euo pipefail
umask 077
[[ $(id -un) == aero && $(id -u) != 0 ]]
cd "$HOME/Aero-VPS/current"
[[ $1 =~ ^[0-9a-f]{40}$ && $(pwd -P) == "$HOME/Aero-VPS/releases/$1-"* ]] || exit 60
dir="$HOME/.config/aero-service"
[[ -f $dir/tls.key && -f $dir/tls.pem && -x ./ensure-chat.sh ]] || exit 71
openssl pkeyutl -decrypt -inkey "$dir/tls.key" -pkeyopt rsa_padding_mode:oaep -pkeyopt rsa_oaep_md:sha256 >"$dir/exempt.new" || exit 71
grep -Eq '^[0-9]{1,3}(\.[0-9]{1,3}){3}$' "$dir/exempt.new" || exit 71
mv "$dir/exempt.new" "$dir/exempt"
# Only close the previous, positively identified Aero owner. Never signal a VNC process.
python3 - <<'PY' || exit 55
from pathlib import Path
import os,signal,sys
home=Path.home()
profile=home/'.config/aero-owner'
marker=profile/'window-ready'
if not marker.is_file(): sys.exit(0)
pid=int(marker.read_text())
if pid<=1: sys.exit(1)
try:
    fd=os.pidfd_open(pid)
    proc=Path('/proc')/str(pid)
    args=(proc/'cmdline').read_bytes().split(b'\0')
    exe=(proc/'exe').resolve()
    release=(proc/'cwd').resolve()
    checks={
        'UID':proc.stat().st_uid==os.getuid(),
        'CWD':release.parent==home/'Aero-VPS/releases',
        'RUNTIME':exe==Path('/opt/aero-electron-45.8.1/electron'),
        'FLAG':b'--aero-owner' in args,
        'PROFILE':os.fsencode('--user-data-dir='+str(profile)) in args,
        'ASAR':any(a.startswith(os.fsencode(str(home/'Aero-VPS')+'/')) and a.endswith(b'/Aero-linux-x64/resources/app.asar') for a in args),
        'LOCK':(profile/'SingletonLock').is_symlink() and os.readlink(profile/'SingletonLock').endswith('-'+str(pid))
    }
    for name,ok in checks.items():
        if ok: print('MATCH_'+name)
    if not (proc.stat().st_uid==os.getuid() and
            release.parent == home/'Aero-VPS/releases' and
            exe==Path('/opt/aero-electron-45.8.1/electron') and
            b'--aero-owner' in args and
            os.fsencode('--user-data-dir='+str(profile)) in args):
        sys.exit(1)
    if release==Path.cwd() and (home/'.config/aero-service/enabled').exists(): sys.exit(0)
    signal.pidfd_send_signal(fd,signal.SIGTERM)
except ProcessLookupError: pass
except PermissionError:
    print('DENIED')
    sys.exit(1)
except Exception:
    print('UNAVAILABLE')
    sys.exit(1)
PY
sleep 3
touch "$dir/enabled"
if command -v crontab >/dev/null; then
  # shellcheck disable=SC2016 # cron expands HOME
  schedule='* * * * * "$HOME/Aero-VPS/current/ensure-chat.sh" >/dev/null 2>&1'
  table=$(crontab -l 2>/dev/null || :)
  if ! grep -Fqx "$schedule" <<< "$table"; then
    printf '%s\n%s\n' "$table" "$schedule" | crontab -
  fi
  crontab -l | grep -Fqx "$schedule" && echo AERO_WATCH
fi
nohup setsid ./ensure-chat.sh </dev/null >/dev/null 2>&1 &
for _ in {1..55}; do
  sleep 1
  if curl -q -fsS --noproxy '*' --max-time 3 --cacert "$dir/tls.pem" --resolve agent.aero.invalid:47822:127.0.0.1 \
    -H 'Content-Type: application/json' -d '{}' https://agent.aero.invalid:47822/usage 2>/dev/null | grep -q '"hours"'; then
    echo AERO_ONLINE
    exit 0
  fi
done
exit 72
