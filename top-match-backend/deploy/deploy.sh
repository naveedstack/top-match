#!/usr/bin/env bash
#
# Deploy or roll back the Top Match API container on this EC2 host.
#
#   deploy.sh <image-tag>   pull that tag, run migrations, then swap the container
#   deploy.sh rollback      restart the image that was running before the last deploy
#
# Migrations run in a throwaway container BEFORE the running API is touched, so a
# failed migration leaves the current container serving traffic instead of taking
# the site down. Install this file at /home/ec2-user/deploy.sh.
#
# Rollback does not run migrations. That is safe only while migrations are additive
# (new nullable columns, new tables, new enum values), which the old code ignores.
# After a destructive migration, roll the database back by hand first.

set -euo pipefail

REGION="ap-south-1"
REGISTRY="436624560263.dkr.ecr.${REGION}.amazonaws.com"
REPO="${REGISTRY}/topmatch-api"
CONTAINER="topmatch-api"
ENV_FILE="/home/ec2-user/topmatch.env"
PREVIOUS_FILE="/home/ec2-user/topmatch-previous-image"
PORT=8000

log() { echo "[deploy] $*"; }

die() {
  echo "[deploy] ERROR: $*" >&2
  exit 1
}

# Immutable reference (repo@sha256:...) for the image the container is running,
# so a rollback cannot resolve back to a tag that has since moved.
running_image() {
  local container_image_id
  container_image_id=$(docker inspect --format '{{.Image}}' "$CONTAINER" 2>/dev/null) || return 0
  docker inspect \
    --format '{{if .RepoDigests}}{{index .RepoDigests 0}}{{else}}{{index .RepoTags 0}}{{end}}' \
    "$container_image_id" 2>/dev/null || true
}

ecr_login() {
  aws ecr get-login-password --region "$REGION" \
    | docker login --username AWS --password-stdin "$REGISTRY" >/dev/null
}

start_container() {
  local image="$1"
  docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
  # No command here: the Dockerfile CMD already starts uvicorn on 0.0.0.0:8000.
  docker run --detach \
    --name "$CONTAINER" \
    --restart unless-stopped \
    --env-file "$ENV_FILE" \
    --publish "${PORT}:8000" \
    "$image" >/dev/null
}

MODE="${1:-}"
[ -n "$MODE" ] || die "usage: deploy.sh <image-tag>|rollback"
[ -f "$ENV_FILE" ] || die "missing env file $ENV_FILE"

ecr_login

if [ "$MODE" = "rollback" ]; then
  [ -f "$PREVIOUS_FILE" ] || die "no previous image recorded at $PREVIOUS_FILE"
  IMAGE="$(cat "$PREVIOUS_FILE")"
  [ -n "$IMAGE" ] || die "previous image file is empty"
  log "rolling back to $IMAGE"
  docker pull "$IMAGE"
  start_container "$IMAGE"
  log "rollback complete"
  exit 0
fi

IMAGE="${REPO}:${MODE}"
log "deploying $IMAGE"
docker pull "$IMAGE"

PREVIOUS="$(running_image)"
log "currently running: ${PREVIOUS:-nothing}"

# The running container is untouched until this succeeds.
log "running database migrations"
docker run --rm --env-file "$ENV_FILE" "$IMAGE" alembic upgrade head

if [ -n "$PREVIOUS" ]; then
  echo "$PREVIOUS" >"$PREVIOUS_FILE"
fi

log "swapping container"
start_container "$IMAGE"

docker image prune --force >/dev/null 2>&1 || true
log "deployed $IMAGE"
