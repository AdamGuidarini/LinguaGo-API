#!/usr/bin/env bash
# Pull-based deploy agent for the LinguaGo laptop.
# Runs from a systemd USER timer (see linguago-deploy.timer in this dir).
# Polls GHCR for a new image; redeploys when the image, the config, or the
# pod state changed. Logs: journalctl -u linguago-deploy.service (system journal).
set -euo pipefail

SRC="$HOME/linguago-src"                 # clone of the repo (main branch)
ENV_FILE="$HOME/linguago/deploy.env"     # laptop-local: IMAGE_REPO, TAG, API_KEYS
WORK="$HOME/linguago"
MANIFEST="$WORK/pod.prod.yaml"

mkdir -p "$WORK"

# Prevent concurrent runs (a manual start overlapping the timer, or a slow
# run overlapping the next tick): skip if another run holds the lock.
exec 9>"$WORK/.deploy.lock"
flock -n 9 || { echo "another deploy run is in progress — skipping"; exit 0; }

# shellcheck disable=SC1090
source "$ENV_FILE"                       # provides IMAGE_REPO, TAG, API_KEYS
TAG="${TAG:-latest}"
IMAGE="${IMAGE_REPO}:${TAG}"

cd "$SRC"
git pull --ff-only -q                    # manifest + this script stay in sync with main

before="$(podman image inspect --format '{{.Digest}}' "$IMAGE" 2>/dev/null || true)"
podman pull -q "$IMAGE"
after="$(podman image inspect --format '{{.Digest}}' "$IMAGE")"

# Render the manifest every run so config changes are picked up too.
sed -e "s|__IMAGE__|${IMAGE_REPO}|g" \
    -e "s|__TAG__|${TAG}|g" \
    -e "s|__API_KEYS__|${API_KEYS}|g" \
    "$SRC/deploy/pod.prod.yaml" > "$MANIFEST"
chmod 600 "$MANIFEST"

# Redeploy if the image digest changed, the config changed, or the pod is
# simply not running (e.g. after a crash or manual pod rm).
newhash="$(cat "$ENV_FILE" "$MANIFEST" | sha256sum | cut -d' ' -f1)"
oldhash="$(cat "$WORK/.last-hash" 2>/dev/null || true)"

if [[ "$before" == "$after" && "$newhash" == "$oldhash" ]] && podman pod exists linguago-api; then
  echo "no changes (image, config, pod all unchanged) — nothing to do"
  exit 0
fi

echo "changes detected — (re)deploying $IMAGE"
podman kube play --replace "$MANIFEST"
echo "$newhash" > "$WORK/.last-hash"
sleep 5
if curl -sf http://localhost:3000/health >/dev/null; then
  echo "HEALTH OK"
else
  echo "HEALTH CHECK FAILED — check: podman pod logs linguago-api"
  exit 1
fi
