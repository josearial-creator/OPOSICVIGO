#!/usr/bin/env bash
set -euo pipefail
umask 077
die() { echo "$*" >&2; exit 1; }
[[ $EUID -eq 0 ]] || die 'Ejecuta con sudo bash.'
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
base=https://raw.githubusercontent.com/josearial-creator/OPOSICVIGO/cb81418b42970f628d484d43045bcac1228fafb7/ops/rumbo-backup
for f in backup.py rumbo-backup.service rumbo-backup.timer; do
  curl -fsSL "$base/$f" -o "$work/$f"
done
command -v restic >/dev/null || { apt-get update && apt-get install -y restic; }
lsblk -o NAME,SIZE,FSTYPE,MOUNTPOINTS
read -r -p 'Punto de montaje exacto del disco de copias: ' mp </dev/tty
[[ "$mp" =~ ^/(mnt|media|srv)/[a-zA-Z0-9._/-]+$ && "$(realpath -e -- "$mp")" == "$mp" ]] || die 'Usa una ruta real bajo /mnt, /media o /srv.'
mountpoint -q "$mp" || die 'El disco no está montado en esa ruta.'
repo="$mp/rumbo-restic"
etc=/etc/rumbo-backup
if [[ -f "$etc/config" ]]; then
  grep -Fxq "RESTIC_REPOSITORY=$repo" "$etc/config" || die 'Ya hay otro destino configurado.'
fi
if ! id rumbo-backup >/dev/null 2>&1; then
  useradd --system --user-group --home-dir /var/lib/rumbo-backup --shell /usr/sbin/nologin rumbo-backup
fi
[[ "$(id -gn rumbo-backup)" == rumbo-backup ]] || die 'Revisa la cuenta de servicio existente.'
install -d -m 0750 -o root -g rumbo-backup "$etc"
[[ ! -L "$repo" ]] || die 'El destino es un enlace.'
if [[ -e "$repo" ]]; then
  [[ -f "$etc/config" && -s "$etc/restic-password" && ( -f "$repo/config" || -z "$(ls -A -- "$repo")" ) ]] || die 'El directorio ya existe y requiere revisión.'
fi
runuser -u rumbo-backup -- test -x "$mp" || die 'La cuenta rumbo-backup no puede acceder al disco seleccionado.'
if [[ ! -s "$etc/access" || "${1:-}" == --actualizar-token ]]; then
  read -rs -p 'Token de acceso de Rumbo: ' token </dev/tty
  echo
  [[ -n "$token" ]] || die 'Token vacío.'
  printf '%s\n' "$token" > "$etc/access"
  unset token
fi
if [[ ! -s "$etc/restic-password" ]]; then
  python3 -c 'import secrets; print(secrets.token_urlsafe(48))' > "$etc/restic-password"
fi
chown rumbo-backup:rumbo-backup "$etc/access" "$etc/restic-password"
chmod 0600 "$etc/access" "$etc/restic-password"
printf 'RUMBO_ACCESS_FILE=%s/access\nRESTIC_PASSWORD_FILE=%s/restic-password\nRESTIC_REPOSITORY=%s\n' "$etc" "$etc" "$repo" > "$etc/config"
if [[ ! -d "$repo" ]]; then install -d -m 0700 -o rumbo-backup -g rumbo-backup "$repo"; fi
if [[ ! -f "$repo/config" ]]; then
  runuser -u rumbo-backup -- restic --no-cache -r "$repo" -p "$etc/restic-password" init
fi
install -d -m 0755 /opt/rumbo-backup /etc/systemd/system/rumbo-backup.service.d
install -m 0644 "$work/backup.py" /opt/rumbo-backup/
install -m 0644 "$work"/rumbo-backup.{service,timer} /etc/systemd/system/
printf '[Unit]\nRequiresMountsFor=%s\n[Service]\nExecStartPre=/usr/bin/mountpoint -q %s\nReadWritePaths=%s\n' "$mp" "$mp" "$repo" > /etc/systemd/system/rumbo-backup.service.d/disco.conf
systemctl daemon-reload
if ! systemctl start rumbo-backup.service; then
  journalctl -u rumbo-backup.service -n 12 --no-pager
  die 'La primera copia ha fallado.'
fi
journalctl -u rumbo-backup.service -n 8 --no-pager
systemctl enable --now rumbo-backup.timer
systemctl list-timers --all rumbo-backup.timer
