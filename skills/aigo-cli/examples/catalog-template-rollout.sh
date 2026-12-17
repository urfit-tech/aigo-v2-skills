#!/usr/bin/env bash
set -euo pipefail
umask 077

: "${AIGO_API_URL:?Set AIGO_API_URL to target control plane}"
: "${KUBE_CONTEXT:?Set KUBE_CONTEXT to target kubeconfig context}"
: "${AIGO_PROJECT:?Set AIGO_PROJECT to target project namespace}"
: "${TEMPLATE_ID:?Set TEMPLATE_ID (check 'aigo templates list --json' first)}"

OUT_FILE="${OUT_FILE:-./${TEMPLATE_ID}-${AIGO_PROJECT}.yaml}"
REUSE_EXPORT="${REUSE_EXPORT:-false}"

abort() {
  printf '%s\n' "$1" >&2
  exit 1
}

case "${REUSE_EXPORT}" in
  true)
    (( $# == 0 )) || abort "REUSE_EXPORT=true does not accept export arguments."
    [[ -f "${OUT_FILE}" && -s "${OUT_FILE}" ]] || abort "Expected a nonempty export at ${OUT_FILE}."
    echo "Reusing ${OUT_FILE}. APP_DOMAIN and CLUSTER_ISSUER do not change this export."
    ;;
  false)
    [[ ! -e "${OUT_FILE}" && ! -L "${OUT_FILE}" ]] ||
      abort "${OUT_FILE} exists. Choose a new OUT_FILE or set REUSE_EXPORT=true to review it."
    : "${APP_DOMAIN:?Set APP_DOMAIN for template public route}"
    : "${CLUSTER_ISSUER:?Set CLUSTER_ISSUER for TLS certificate}"
    for arg in "$@"; do
      case "${arg}" in
        --api-url|--api-url=*) abort "Set the target with AIGO_API_URL only." ;;
      esac
    done
    ;;
  *) abort "REUSE_EXPORT must be true or false." ;;
esac

printf 'Project: %s  Context: %s  File: %s\n' "${AIGO_PROJECT}" "${KUBE_CONTEXT}" "${OUT_FILE}"
aigo doctor --context "${KUBE_CONTEXT}" --output text

work_dir="$(mktemp -d "${OUT_FILE}.XXXXXX")"
trap 'rm -rf -- "${work_dir}"' EXIT
if [[ "${REUSE_EXPORT}" == false ]]; then
  aigo templates export "${TEMPLATE_ID}" \
    --project "${AIGO_PROJECT}" \
    --domain "${APP_DOMAIN}" \
    --cluster-issuer "${CLUSTER_ISSUER}" \
    "$@" > "${work_dir}/export.yaml"
  [[ -s "${work_dir}/export.yaml" ]] || abort "Template export was empty."
  ln "${work_dir}/export.yaml" "${OUT_FILE}"
fi

review="${work_dir}/review.yaml"
cat < "${OUT_FILE}" > "${review}"
[[ -s "${review}" ]] || abort "Nothing to review."
kube_args=(--server-side --field-manager aigo-catalog --context "${KUBE_CONTEXT}" -f "${review}")
diff_status=0
kubectl diff "${kube_args[@]}" || diff_status=$?
case "${diff_status}" in
  0) echo "No changes to apply."; exit 0 ;;
  1) ;;
  *) echo "kubectl diff failed (exit ${diff_status})." >&2; exit "${diff_status}" ;;
esac

if ! IFS= read -r -p "Apply ${OUT_FILE} to context '${KUBE_CONTEXT}'? Type 'yes' to continue: " REPLY ||
  [[ "${REPLY}" != "yes" ]]; then
  abort "Aborted without applying changes."
fi

cmp -s "${review}" "${OUT_FILE}" || abort "Export changed. Review the diff again."
kubectl apply "${kube_args[@]}"

aigo doctor --context "${KUBE_CONTEXT}" --output json
