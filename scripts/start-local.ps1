# Start the local NutriGuard Offline Inference Bridge on http://127.0.0.1:8787
param(
    [string]$Model = "heuristic-dev",
    [int]$Port = 8787,
    [ValidateSet("v2", "primary")]
    [string]$Bridge = "v2"
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot

$env:NUTRIGUARD_MODEL = $Model
$env:NUTRIGUARD_BRIDGE_HOST = "127.0.0.1"
$env:NUTRIGUARD_BRIDGE_PORT = "$Port"

$ScriptPath = if ($Bridge -eq "primary" -and (Test-Path "$RepoRoot\ml\distil-content-guard\serve_local.py")) {
    "$RepoRoot\ml\distil-content-guard\serve_local.py"
} else {
    "$RepoRoot\ml\experiments\nutriscore-v2\serve_local.py"
}

Write-Host "Starting NutriGuard Local Bridge ($ScriptPath) on http://127.0.0.1:$Port (model=$Model)..." -ForegroundColor Green
Write-Host "Offline Demo Feed (Wi-Fi OFF ready): $RepoRoot\demo-offline\demo-feed.html" -ForegroundColor Cyan
python $ScriptPath
