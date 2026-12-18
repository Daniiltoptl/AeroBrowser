#!/usr/bin/env bash
# Run once from the VPS administrator's console, never from an Actions job.
set -euo pipefail
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
umask 022
[[ $(id -u) == 0 && $(uname -m) == x86_64 ]] || { echo 'Нужна консоль администратора Ubuntu x86_64.'; exit 1; }
grep -Eq '^ID="?ubuntu"?$' /etc/os-release
[[ $(id -u aero) != 0 && $(id -gn aero) == aero ]]
[[ -r /proc/sys/kernel/apparmor_restrict_unprivileged_userns && $(cat /proc/sys/kernel/apparmor_restrict_unprivileged_userns) == 1 ]] || {
  echo 'Ограничение AppArmor для userns не обнаружено. Остановлено без изменений.'
  exit 1
}
version=45.8.1
archive=electron-v$version-linux-x64.zip
digest=d481723fa62485b11f9fb475f8d22b4d5646f39a500d4b4767f105c98140ed97
runtime=/opt/aero-electron-$version
policy=/etc/apparmor.d/aero-electron-$version
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
cd "$work"
# The cache belongs to the unprivileged account. Read as that account and
# verify the private copy against the official digest before extracting it.
if [[ ! -e $runtime && ! -L $runtime ]]; then
  runuser -u aero -- cat "/home/aero/Aero-VPS/cache/$archive" > "$archive"
  printf '%s  %s\n' "$digest" "$archive" | sha256sum -c -
else
  [[ -d $runtime && ! -L $runtime && $(stat -c %u "$runtime") == 0 ]]
  echo 'fc96d460c1647efaaf98726eb8e2c28aef58c1bc57055bb83571819bac6c1c11  /opt/aero-electron-45.8.1/electron' | sha256sum -c -
fi

# The AppArmor profile follows the Ubuntu Chromium user-namespace policy.
# It applies only to the exact root-owned executable, never to a home directory.
cat > profile <<'PROFILE'
abi <abi/4.0>,
include <tunables/global>
profile aero-electron-45.8.1 /opt/aero-electron-45.8.1/electron flags=(unconfined) {
  userns,
}
PROFILE
if [[ -e $policy || -L $policy ]]; then
  if [[ -L $policy ]] || ! cmp -s profile "$policy"; then echo "Обнаружен другой профиль. Остановлено."; exit 1; fi
fi
apparmor_parser -Q -T profile
apt-get update
apt-get install --no-remove -y unzip tigervnc-standalone-server tigervnc-tools openbox dbus-x11 fonts-dejavu-core
if [[ ! -e $runtime ]]; then
  unzip -q "$archive" -d runtime
  echo 'fc96d460c1647efaaf98726eb8e2c28aef58c1bc57055bb83571819bac6c1c11  runtime/electron' | sha256sum -c -
  chown -R root:aero runtime
  chmod -R u=rwX,g=rX,o= runtime
  mv -T runtime "$runtime"
fi
install -m 644 profile "$policy"
apparmor_parser -r "$policy"
echo 'Готово. Запустите Aero VPS в GitHub Actions с включённой установкой.'
