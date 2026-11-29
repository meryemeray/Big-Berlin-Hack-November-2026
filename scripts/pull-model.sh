#!/usr/bin/env bash
# Pulls the team's canonical Distil Labs fine-tuned weights from GitHub Releases
# so every teammate runs the exact same model without retraining:
#   1) Downloads Q4_K_M GGUF + Modelfile + LoRA adapter tarball (gh CLI or curl fallback)
#   2) Extracts the LoRA adapter into gitignored ml/experiments/nutriscore-v2/slm-artifact/
#   3) Registers the quantized model directly in local Ollama when installed.
set -euo pipefail

REPO="${NUTRIGUARD_GH_REPO:-meryemeray/Big-Berlin-Hack-November-2026}"
TAG="${NUTRIGUARD_MODEL_TAG:-${NUTRIGUARD_RELEASE_TAG:-v0.7-lfm25-350m}}"
GGUF_ASSET="${NUTRIGUARD_GGUF_ASSET:-nutriguard-lfm25-350m-v7-q4_k_m.gguf}"
LORA_ASSET="${NUTRIGUARD_LORA_ASSET:-nutriguard-lfm25-350m-v7-lora.tar}"
OLLAMA_MODEL_NAME="${NUTRIGUARD_OLLAMA_MODEL:-nutriguard-lfm2-350m-v7}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
ARTIFACT_DIR="${REPO_ROOT}/ml/experiments/nutriscore-v2/slm-artifact"
mkdir -p "${ARTIFACT_DIR}"

echo "[NutriGuard] Downloading release ${TAG} from ${REPO}..."
if command -v gh >/dev/null 2>&1; then
  gh release download "${TAG}" --repo "${REPO}" --dir "${ARTIFACT_DIR}" --clobber
else
  curl -fL "https://github.com/${REPO}/releases/download/${TAG}/${GGUF_ASSET}" -o "${ARTIFACT_DIR}/${GGUF_ASSET}"
  curl -fL "https://github.com/${REPO}/releases/download/${TAG}/${LORA_ASSET}" -o "${ARTIFACT_DIR}/${LORA_ASSET}" || true
  curl -fL "https://github.com/${REPO}/releases/download/${TAG}/Modelfile" -o "${ARTIFACT_DIR}/Modelfile" || true
fi

if [[ ! -f "${ARTIFACT_DIR}/Modelfile" && -f "${REPO_ROOT}/ml/experiments/nutriscore-v2/Modelfile.distil" ]]; then
  cp "${REPO_ROOT}/ml/experiments/nutriscore-v2/Modelfile.distil" "${ARTIFACT_DIR}/Modelfile"
fi

LORA_TAR="$(find "${ARTIFACT_DIR}" -maxdepth 1 -name '*-lora.tar' | head -n 1 || true)"
if [[ -n "${LORA_TAR}" ]]; then
  echo "[NutriGuard] Extracting LoRA adapter into ${ARTIFACT_DIR}..."
  tar -xf "${LORA_TAR}" -C "${ARTIFACT_DIR}"
fi

if command -v ollama >/dev/null 2>&1 && [[ -f "${ARTIFACT_DIR}/Modelfile" ]]; then
  echo "[NutriGuard] Registering ${OLLAMA_MODEL_NAME} in local Ollama..."
  (cd "${ARTIFACT_DIR}" && ollama create "${OLLAMA_MODEL_NAME}" -f Modelfile)
else
  echo "[NutriGuard] Skipping Ollama registration (ollama not installed or Modelfile missing)."
fi

echo "[NutriGuard] Done! Model ${TAG} is ready locally."
echo "[NutriGuard] Start canonical bridge: NUTRIGUARD_MODEL=distil-lfm2-350m-v7 python ml/experiments/nutriscore-v2/serve_local.py"
