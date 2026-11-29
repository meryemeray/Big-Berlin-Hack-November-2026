# Download our post-trained Distil Labs LFM2.5-350M v7 (219 MB Q4_K_M GGUF) from GitHub Releases
# and register it directly into local Ollama as `nutriguard-lfm2-350m-v7`.
$ErrorActionPreference = "Stop"

$Repo = if ($env:NUTRIGUARD_GH_REPO) { $env:NUTRIGUARD_GH_REPO } else { "meryemeray/Big-Berlin-Hack-November-2026" }
$Tag = if ($env:NUTRIGUARD_RELEASE_TAG) { $env:NUTRIGUARD_RELEASE_TAG } else { "v0.7-lfm25-350m" }
$Asset = "nutriguard-lfm25-350m-v7-q4_k_m.gguf"
$ModelName = "nutriguard-lfm2-350m-v7"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$OutDir = Join-Path $RepoRoot "ml\experiments\nutriscore-v2\slm-artifact"
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

Write-Host "[NutriGuard] Downloading post-trained LFM2.5-350M ($Asset, ~219 MB) from $Repo@$Tag..." -ForegroundColor Cyan
if (Get-Command gh -ErrorAction SilentlyContinue) {
    gh release download $Tag --repo $Repo --pattern $Asset --dir $OutDir --clobber
} else {
    Invoke-WebRequest -Uri "https://github.com/$Repo/releases/download/$Tag/$Asset" -OutFile (Join-Path $OutDir $Asset)
}

Copy-Item -Force (Join-Path $RepoRoot "ml\experiments\nutriscore-v2\Modelfile.distil") (Join-Path $OutDir "Modelfile")

Write-Host "[NutriGuard] Registering $ModelName in local Ollama..." -ForegroundColor Cyan
Push-Location $OutDir
try {
    ollama create $ModelName -f Modelfile
} finally {
    Pop-Location
}

Write-Host "[NutriGuard] Ready! Start bridge with:" -ForegroundColor Green
Write-Host '  $env:NUTRIGUARD_MODEL = "distil-lfm2-350m-v7"; python ml/experiments/nutriscore-v2/serve_local.py' -ForegroundColor Green
