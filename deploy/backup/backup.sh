#!/bin/bash
# One backup now: dump, check, encrypt, upload, and remove copies older than BACKUP_KEEP_DAYS.
source common.sh

if [ -z "${BACKUP_AGE_PUBLIC_KEY:-}" ]; then echo "Set BACKUP_AGE_PUBLIC_KEY in backup.env." >&2; exit 1; fi

name="postone-$(date -u +%Y-%m-%dT%H-%M-%SZ).dump.age"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

# The plain copy exists only for a moment, inside this container.
pg_dump --format=custom --file="$work/plain" "${PGDATABASE:-postone}"
pg_restore --list "$work/plain" > /dev/null # stops here if the file is damaged
age --encrypt --recipient "$BACKUP_AGE_PUBLIC_KEY" --output "$work/$name" "$work/plain"
rm "$work/plain"

rclone copyto "$work/$name" "$FOLDER/$name"
local_size="$(stat -c %s "$work/$name")"
remote_size="$(rclone lsf --format s "$FOLDER/$name")"
if [ "$local_size" != "$remote_size" ]; then echo "The upload is not complete." >&2; exit 1; fi

# Only after a good backup, so a broken backup never removes the old ones.
rclone delete --min-age "${BACKUP_KEEP_DAYS:-30}d" --include "postone-*.dump.age" "$FOLDER"

echo "Backup saved: $name ($local_size bytes)"
if [ -n "${BACKUP_PING_URL:-}" ]; then
  curl --fail --silent --show-error --max-time 20 --retry 3 --output /dev/null "$BACKUP_PING_URL" || echo "The ping failed." >&2
fi
