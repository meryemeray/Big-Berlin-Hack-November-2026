#!/usr/bin/env bash
# Download our post-trained Distil Labs LFM2.5-350M (229 MB Q4_K_M GGUF) from GitHub Releases
# and register it directly into local Ollama as `nutriguard-lfm2-350m-v1`.
set -euo pipefail

REPO="${NUTRIGUARD_GH_REPO:-meryemeray/Big-Berlin-Hack-November-2026}"
TAG="${NUTRIGUARD_RELEASE_TAG:-v0.1-lfm25-350m}"
ASSET="nutriguard-lfm25-350m-v1-q4_k_m.gguf"
MODEL_NAME="nutriguard-lfm2-350m-v1"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
OUT_DIR="$REPO_ROOT/ml/experiments/nutriscore-v2/slm-artifact"
mkdir -p "$OUT_DIR"

echo "[NutriGuard] Downloading post-trained LFM2.5-350M ($ASSET, ~229 MB) from $REPO@$TAG..."
if command -v gh >/dev/null 2>&1; then
  gh release download "$TAG" --repo "$REPO" --pattern "$ASSET" --dir "$OUT_DIR" --clobber
else
  curl -fL "https://github.com/$REPO/releases/download/$TAG/$ASSET" -o "$OUT_DIR/$ASSET"
fi

cp "$REPO_ROOT/ml/experiments/nutriscore-v2/Modelfile.distil" "$OUT_DIR/Modelfile"

echo "[NutriGuard] Registering $MODEL_NAME in local Ollama..."
(cd "$OUT_DIR" && ollama create "$MODEL_NAME" -f Modelfile)

echo "[NutriGuard] Done! Verify with: ollama list"
echo "[NutriGuard] Start bridge with: NUTRIGUARD_MODEL=distil-lfm2-350m-v1 python ml/experiments/nutriscore-v2/serve_local.py"
