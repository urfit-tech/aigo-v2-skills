#!/usr/bin/env bash
set -euo pipefail

: "${AIGO_API_URL:?Set AIGO_API_URL to target control plane}"
: "${AIGO_TOKEN:?Set AIGO_TOKEN to a scoped ServiceAccount or CLI token}"
: "${AIGO_PROJECT:?Set AIGO_PROJECT to target project namespace}"

MANIFEST="${1:-wrangler.toml}"
ROUTE_HOST="${AIGO_ROUTE_HOST:-}"

aigo --version
aigo auth whoami

aigo types -c "${MANIFEST}" --check
aigo doctor -c "${MANIFEST}" --json

DEPLOY_ARGS=(
  deploy
  --project "${AIGO_PROJECT}"
  -c "${MANIFEST}"
)

if [[ -n "${ROUTE_HOST}" ]]; then
  DEPLOY_ARGS+=(--route-host "${ROUTE_HOST}")
fi

if [[ "${AIGO_ACCESS_GATED:-false}" == "true" ]]; then
  DEPLOY_ARGS+=(--access-gated)
fi

for secret_name in ${AIGO_SECRET_REFS:-}; do
  DEPLOY_ARGS+=(--secret "${secret_name}")
done

aigo "${DEPLOY_ARGS[@]}"

WORKER_NAME="$(sed -n 's/^name[[:space:]]*=[[:space:]]*"\([^"]*\)".*/\1/p' "${MANIFEST}" | head -n 1)"
if [[ -n "${WORKER_NAME}" ]]; then
  aigo logs --project "${AIGO_PROJECT}" --service "${WORKER_NAME}" --tail 50 --timestamps
fi
