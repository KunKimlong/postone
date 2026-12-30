#!/bin/bash
# Restores a backup into a NEW database. It never changes the live one.
#   restore.sh list
#   restore.sh latest postone_check  < age-key.txt
#   restore.sh postone-2027-02-01T19-00-00Z.dump.age postone_check  < age-key.txt
# The private key comes through the pipe and is never saved.
source common.sh

if [ "${1:-}" = "list" ]; then rclone lsf --format tsp "$FOLDER" | sort; exit 0; fi

name="${1:-}"
target="${2:-}"
if [ -z "$name" ] || ! [[ "$target" =~ ^[a-z][a-z0-9_]{2,40}$ ]]; then
  echo "Use: restore.sh list | restore.sh <latest or file name> <new database name> < age-key.txt" >&2
  exit 1
fi
if [ "$(psql -d postgres -Atc "select 1 from pg_database where datname = '$target'")" = "1" ]; then
  echo "The database $target exists already. Choose another name." >&2
  exit 1
fi
if [ "$name" = "latest" ]; then
  name="$(rclone lsf --include 'postone-*.dump.age' "$FOLDER" | sort | tail -n 1)"
  if [ -z "$name" ]; then echo "There is no backup." >&2; exit 1; fi
fi

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
rclone copyto "$FOLDER/$name" "$work/locked"
age --decrypt --identity - --output "$work/plain" "$work/locked"

createdb "$target"
# The admin page's rights are not in the copy: the "migrate" step gives them again.
if ! pg_restore --exit-on-error --no-owner --no-privileges --dbname="$target" "$work/plain"; then
  dropdb "$target"
  echo "The restore failed. $target was removed again." >&2
  exit 1
fi
echo "Restored $name into $target."
psql -d "$target" -c 'select (select count(*) from "user") as creators, (select count(*) from post) as posts,
  (select max(created_at) from post) as newest_post'
