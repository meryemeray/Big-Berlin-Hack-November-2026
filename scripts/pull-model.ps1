# Download our post-trained Distil Labs LFM2.5-350M v7 (219 MB Q4_K_M GGUF) from GitHub Releases
# and register it directly into local Ollama as `nutriguard-lfm2-350m-v7`.
$ErrorActionPreference = "Stop"

$Repo = if ($env:NUTRIGUARD_GH_REPO) { $env:NUTRIGUARD_GH_REPO } else { "meryemeray/Big-Berlin-Hack-November-2026" }
$Tag = if ($env:NUTRIGUARD_MODEL_TAG) { $env:NUTRIGUARD_MODEL_TAG } elseif ($env:NUTRIGUARD_RELEASE_TAG) { $env:NUTRIGUARD_RELEASE_TAG } else { "v0.7-lfm25-350m" }
$Asset = if ($env:NUTRIGUARD_GGUF_ASSET) { $env:NUTRIGUARD_GGUF_ASSET } else { "nutriguard-lfm25-350m-v7-q4_k_m.gguf" }
$LoraAsset = if ($env:NUTRIGUARD_LORA_ASSET) { $env:NUTRIGUARD_LORA_ASSET } else { "nutriguard-lfm25-350m-v7-lora.tar" }
$ModelName = if ($env:NUTRIGUARD_OLLAMA_MODEL) { $env:NUTRIGUARD_OLLAMA_MODEL } else { "nutriguard-lfm2-350m-v7" }

$RepoRoot = Split-Path -Parent $PSScriptRoot
$OutDir = Join-Path $RepoRoot "ml\experiments\nutriscore-v2\slm-artifact"
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
Remove-Item -Force -ErrorAction SilentlyContinue (Join-Path $OutDir "Modelfile")

Write-Host "[NutriGuard] Downloading post-trained LFM2.5-350M ($Asset, ~219 MB) from $Repo@$Tag..." -ForegroundColor Cyan
$GhOk = $false
if (Get-Command gh -ErrorAction SilentlyContinue) {
    gh release download $Tag --repo $Repo --dir $OutDir --clobber
    if ($LASTEXITCODE -eq 0) { $GhOk = $true }
    else { Write-Host "[NutriGuard] gh download failed (possibly unauthenticated); falling back to HTTPS..." -ForegroundColor Yellow }
}
if (-not $GhOk) {
    Invoke-WebRequest -Uri "https://github.com/$Repo/releases/download/$Tag/$Asset" -OutFile (Join-Path $OutDir $Asset)
    try {
        Invoke-WebRequest -Uri "https://github.com/$Repo/releases/download/$Tag/$LoraAsset" -OutFile (Join-Path $OutDir $LoraAsset)
    } catch {
        # Optional LoRA tarball may not be needed when running GGUF via Ollama.
    }
    try {
        Invoke-WebRequest -Uri "https://github.com/$Repo/releases/download/$Tag/Modelfile" -OutFile (Join-Path $OutDir "Modelfile")
    } catch {
        # Fall back to repo Modelfile.distil below.
    }
}

$GgufPath = Join-Path $OutDir $Asset
if ($Asset -eq "nutriguard-lfm25-350m-v7-q4_k_m.gguf" -and (Test-Path $GgufPath)) {
    $ExpectedSha = "746a04968b1ce543f5925d710733b3e371ed5b36867a0113a533b0bb75dd1e78"
    $ActualSha = (Get-FileHash -Algorithm SHA256 $GgufPath).Hash.ToLowerInvariant()
    if ($ActualSha -ne $ExpectedSha) {
        throw "[NutriGuard] SHA-256 integrity mismatch for $Asset (got $ActualSha)"
    }
}

$TargetModelfile = Join-Path $OutDir "Modelfile"
$Modelfile12b = Join-Path $OutDir "Modelfile.12b"
$LocalModelfile = Join-Path $RepoRoot "ml\experiments\nutriscore-v2\Modelfile.distil"
if (-not (Test-Path $TargetModelfile) -and ($Tag -like "*12b*") -and (Test-Path $Modelfile12b)) {
    Copy-Item -Force $Modelfile12b $TargetModelfile
} elseif (-not (Test-Path $TargetModelfile) -and (Test-Path $LocalModelfile)) {
    Copy-Item -Force $LocalModelfile $TargetModelfile
}

$LoraTarPath = Join-Path $OutDir $LoraAsset
if ((Test-Path $LoraTarPath) -and (Get-Command tar -ErrorAction SilentlyContinue)) {
    Write-Host "[NutriGuard] Extracting LoRA adapter ($LoraAsset) into $OutDir..." -ForegroundColor Cyan
    tar -xf $LoraTarPath -C $OutDir
}

if ((Get-Command ollama -ErrorAction SilentlyContinue) -and (Test-Path $TargetModelfile)) {
    Write-Host "[NutriGuard] Registering $ModelName in local Ollama..." -ForegroundColor Cyan
    Push-Location $OutDir
    try {
        ollama create $ModelName -f Modelfile
    } finally {
        Pop-Location
    }
} else {
    Write-Host "[NutriGuard] Skipping Ollama registration (ollama not installed or Modelfile missing)." -ForegroundColor Yellow
}

Write-Host "[NutriGuard] Ready! Start bridge with:" -ForegroundColor Green
Write-Host '  $env:NUTRIGUARD_MODEL = "distil-lfm2-350m-v7"; python ml/experiments/nutriscore-v2/serve_local.py' -ForegroundColor Green
