#!/bin/bash
# Starts one version of PostOne. GitHub runs this after every merge; you can run it by hand too.
#   bash deploy.sh <tag>        a version, for example the long number of a commit
#   bash deploy.sh previous     back to the version before this one
set -euo pipefail
cd "$(dirname "$0")"

tag="${1:?Use: bash deploy.sh <tag>, or: bash deploy.sh previous}"
current="$(sed -n 's/^POSTONE_TAG=//p' .env)"
if [ "$tag" = "previous" ]; then
  tag="$(cat .previous-tag 2>/dev/null || true)"
  if [ -z "$tag" ]; then echo "There is no previous version." >&2; exit 1; fi
fi
if ! [[ "$tag" =~ ^[A-Za-z0-9._-]{1,128}$ ]]; then echo "This is not a tag." >&2; exit 1; fi

export POSTONE_TAG="$tag" # wins over .env until the new version really runs
image="$(sed -n 's/^POSTONE_IMAGE=//p' .env):$tag"
docker image inspect "$image" > /dev/null 2>&1 || docker compose pull web

docker compose build --quiet backup
# First the database changes, then the restart. The worker finishes its current post before it stops.
if ! docker compose up --detach --remove-orphans --wait --wait-timeout 300 postgres redis web worker caddy backup; then
  docker compose ps --all
  echo "Version $tag did not start. Go back with: POSTONE_TAG=$current docker compose up -d" >&2
  exit 1
fi

if [ "$current" != "$tag" ]; then
  [ "$current" = "none" ] || echo "$current" > .previous-tag
  sed -i "s|^POSTONE_TAG=.*|POSTONE_TAG=$tag|" .env
fi
# A running Caddy keeps its old settings. Give it the new file, without interrupting anybody.
docker compose exec -T caddy caddy reload --config - --adapter caddyfile < Caddyfile 2> /dev/null ||
  { echo "Caddy refused the Caddyfile and keeps the old one." >&2; exit 1; }

echo "Running: $tag"
