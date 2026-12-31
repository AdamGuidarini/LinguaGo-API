#!/usr/bin/env bash
# Pull-based deploy agent for the LinguaGo laptop.
# Runs from a systemd USER timer (see linguago-deploy.timer in this dir).
# Polls GHCR for a new image; if the digest changed, re-renders the pod
# manifest from the repo clone and restarts the pod. Logs: journalctl --user -u linguago-deploy.service
set -euo pipefail

SRC="$HOME/linguago-src"                 # clone of the repo (main branch)
ENV_FILE="$HOME/linguago/deploy.env"     # laptop-local: IMAGE_REPO, TAG, API_KEYS
WORK="$HOME/linguago"
MANIFEST="$WORK/pod.prod.yaml"

# shellcheck disable=SC1090
source "$ENV_FILE"                       # provides IMAGE_REPO, TAG, API_KEYS
TAG="${TAG:-latest}"
IMAGE="${IMAGE_REPO}:${TAG}"

mkdir -p "$WORK"
cd "$SRC"
git pull --ff-only -q                    # manifest + this script stay in sync with main

before="$(podman image inspect --format '{{.Digest}}' "$IMAGE" 2>/dev/null || true)"
podman pull -q "$IMAGE"
after="$(podman image inspect --format '{{.Digest}}' "$IMAGE")"

if [[ "$before" == "$after" ]]; then
  echo "no new image ($IMAGE) — nothing to do"
  exit 0
fi

echo "new image detected — redeploying $IMAGE"
sed -e "s|__IMAGE__|${IMAGE_REPO}|g" \
    -e "s|__TAG__|${TAG}|g" \
    -e "s|__API_KEYS__|${API_KEYS}|g" \
    "$SRC/deploy/pod.prod.yaml" > "$MANIFEST"
chmod 600 "$MANIFEST"

podman kube play --replace "$MANIFEST"
sleep 5
if curl -sf http://localhost:3000/health >/dev/null; then
  echo "HEALTH OK"
else
  echo "HEALTH CHECK FAILED — pod is up but /health did not answer; check: podman pod logs linguago-api"
  exit 1
fi
