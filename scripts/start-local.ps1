# Start the local NutriGuard Offline Inference Bridge on http://127.0.0.1:8787
param(
    [string]$Model = "",
    [int]$Port = 8787,
    [ValidateSet("v2", "primary")]
    [string]$Bridge = "v2"
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot

if ($Model) {
    $env:NUTRIGUARD_MODEL = $Model
} else {
    Remove-Item Env:NUTRIGUARD_MODEL -ErrorAction SilentlyContinue
}
$env:NUTRIGUARD_BRIDGE_HOST = "127.0.0.1"
$env:NUTRIGUARD_BRIDGE_PORT = "$Port"

$ScriptPath = if ($Bridge -eq "primary" -and (Test-Path "$RepoRoot\ml\distil-content-guard\serve_local.py")) {
    "$RepoRoot\ml\distil-content-guard\serve_local.py"
} else {
    "$RepoRoot\ml\experiments\nutriscore-v2\serve_local.py"
}

$Label = if ($Model) { $Model } else { "auto-select best installed Distil SLM" }
Write-Host "Starting NutriGuard Local Bridge ($ScriptPath) on http://127.0.0.1:$Port (model=$Label)..." -ForegroundColor Green
Write-Host "Offline Demo Feed (Wi-Fi OFF ready, same-origin): http://127.0.0.1:$Port/demo-feed" -ForegroundColor Cyan
python $ScriptPath
