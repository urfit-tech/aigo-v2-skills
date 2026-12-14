#!/usr/bin/env bash
set -euo pipefail

: "${KUBE_CONTEXT:?Set KUBE_CONTEXT to target kubeconfig context}"
: "${AIGO_PROJECT:?Set AIGO_PROJECT to target project namespace}"
: "${TEMPLATE_ID:?Set TEMPLATE_ID (check 'aigo templates list --json' first)}"
: "${APP_DOMAIN:?Set APP_DOMAIN for template public route}"
: "${CLUSTER_ISSUER:?Set CLUSTER_ISSUER for TLS certificate}"

OUT_FILE="${OUT_FILE:-./${TEMPLATE_ID}-${AIGO_PROJECT}.yaml}"

aigo doctor --context "${KUBE_CONTEXT}" --output text

if [[ ! -f "${OUT_FILE}" ]]; then
  aigo templates export "${TEMPLATE_ID}" \
    --project "${AIGO_PROJECT}" \
    --domain "${APP_DOMAIN}" \
    --cluster-issuer "${CLUSTER_ISSUER}" \
    "$@" > "${OUT_FILE}"
fi

kubectl diff --server-side \
  --field-manager aigo-catalog \
  --context "${KUBE_CONTEXT}" \
  -f "${OUT_FILE}" || true

read -r -p "Apply ${OUT_FILE} to context '${KUBE_CONTEXT}'? Type 'yes' to continue: " REPLY
if [[ "${REPLY}" != "yes" ]]; then
  echo "Aborted without applying changes."
  exit 1
fi

kubectl apply --server-side \
  --field-manager aigo-catalog \
  --context "${KUBE_CONTEXT}" \
  -f "${OUT_FILE}"

aigo doctor --context "${KUBE_CONTEXT}" --output json
