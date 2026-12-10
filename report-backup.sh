#!/usr/bin/env bash
# Run on an approved private host with a preconfigured PostgreSQL service and GPG key.
set -euo pipefail
umask 077
: "${DOOR_BACKUP_DIR:?Set an existing, absolute approved private backup directory}"
: "${DOOR_BACKUP_PG_SERVICE:?Set a PostgreSQL service name}"
: "${DOOR_BACKUP_GPG_RECIPIENT:?Set the recovery key fingerprint}"
case "$DOOR_BACKUP_DIR" in /*) ;; *) exit 2 ;; esac
test -d "$DOOR_BACKUP_DIR"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
target="$DOOR_BACKUP_DIR/door-tracker-$stamp.dump.gpg"
if [[ -e "$target" ]]; then exit 3; fi
tmp="$(mktemp "$DOOR_BACKUP_DIR/.door-tracker.XXXXXXXX")"
trap 'rm -f -- "$tmp"' EXIT
PGSERVICE="$DOOR_BACKUP_PG_SERVICE" pg_dump --no-password --format=custom --schema=door_private |
  gpg --batch --yes --recipient "$DOOR_BACKUP_GPG_RECIPIENT" --encrypt --output "$tmp"
test -s "$tmp"
ln -- "$tmp" "$target"
printf 'Encrypted tracker backup created: %s\n' "$stamp"
