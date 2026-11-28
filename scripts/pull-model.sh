#!/usr/bin/env bash
set -euo pipefail

# Pulls the team's canonical Distil Labs fine-tuned weights from GitHub Releases
# so every teammate runs the exact same model without retraining.
REPO="${NUTRIGUARD_GH_REPO:-meryemeray/Big-Berlin-Hack-November-2026}"
MODEL_RELEASE_TAG="${NUTRIGUARD_MODEL_TAG:-v0.1-lfm25-350m}"
OLLAMA_MODEL_NAME="${NUTRIGUARD_OLLAMA_MODEL:-nutriguard-lfm2-350m-v1}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
ARTIFACT_DIR="${REPO_ROOT}/ml/experiments/nutriscore-v2/slm-artifact"
TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/nutriguard-model.XXXXXX")"
trap 'rm -rf "${TMP_DIR}"' EXIT

if ! command -v gh >/dev/null 2>&1; then
  echo "Error: GitHub CLI (gh) is required. Install it from https://cli.github.com/" >&2
  exit 1
fi

echo "[NutriGuard] Downloading release ${MODEL_RELEASE_TAG} from ${REPO}..."
gh release download "${MODEL_RELEASE_TAG}" \
  --repo "${REPO}" \
  --dir "${TMP_DIR}" \
  --clobber

mkdir -p "${ARTIFACT_DIR}"
LORA_TAR="$(find "${TMP_DIR}" -maxdepth 1 -name '*-lora.tar' | head -n 1 || true)"
if [[ -n "${LORA_TAR}" ]]; then
  echo "[NutriGuard] Extracting LoRA adapter into ${ARTIFACT_DIR}..."
  tar -xf "${LORA_TAR}" -C "${ARTIFACT_DIR}"
fi

if command -v ollama >/dev/null 2>&1 && [[ -f "${TMP_DIR}/Modelfile" ]]; then
  echo "[NutriGuard] Registering ${OLLAMA_MODEL_NAME} in local Ollama..."
  (cd "${TMP_DIR}" && ollama create "${OLLAMA_MODEL_NAME}" -f Modelfile)
else
  echo "[NutriGuard] Skipping Ollama registration (ollama not installed or Modelfile missing)."
fi

echo "[NutriGuard] Done. Model ${MODEL_RELEASE_TAG} is ready locally."
