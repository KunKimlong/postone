#!/bin/bash
# Waits for the hour, makes the backup, and tries again an hour later if it failed.
set -uo pipefail
hour="${BACKUP_HOUR_UTC:-19}"

while true; do
  now="$(date -u +%s)"
  next="$(date -u -d "today $hour:00" +%s)"
  if [ "$next" -le "$now" ]; then next="$(date -u -d "tomorrow $hour:00" +%s)"; fi
  echo "Next backup: $(date -u -d "@$next" '+%Y-%m-%d %H:%M') UTC"
  sleep $((next - now))
  for try in 1 2 3; do
    backup.sh && break
    echo "Backup failed (try $try of 3)." >&2
    if [ "$try" -lt 3 ]; then sleep 3600; fi
  done
done
