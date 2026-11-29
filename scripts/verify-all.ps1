# Run every automated check in one shot (Dataset Audit + Python Tests + Node Security Tests + Baseline Benchmark + Aikido Gate)
$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot

Write-Host "`n[1/5] Strict Zero-Leakage Dataset Audit (v1 + v7)..." -ForegroundColor Cyan
python "$RepoRoot\ml\experiments\nutriscore-v2\build_dataset.py" --strict
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
python "$RepoRoot\ml\experiments\nutriscore-v2\build_dataset_v7.py"
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "`n[2/5] Python ML, Policy & Local Bridge Tests..." -ForegroundColor Cyan
python -m unittest discover -s "$RepoRoot\ml\experiments\nutriscore-v2\tests" -v
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "`n[3/5] Node Shared Policy, Partner, Demo & SSRF Contract Tests..." -ForegroundColor Cyan
node --test "$RepoRoot\scripts\test-shared.mjs" "$RepoRoot\scripts\test-partners.mjs" "$RepoRoot\scripts\test-demo.mjs"
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "`n[4/5] 168-Row Frozen Eval Baseline Benchmark..." -ForegroundColor Cyan
python "$RepoRoot\ml\experiments\nutriscore-v2\benchmark.py" --models regex heuristic-dev --output "$env:TEMP\nutriguard-baseline-check.json"
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "`n[5/5] Aikido Pre-Flight Security Gates (Node + PowerShell)..." -ForegroundColor Cyan
node "$RepoRoot\scripts\security-gate.mjs"
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
powershell -ExecutionPolicy Bypass -File "$RepoRoot\scripts\security-gate.ps1"
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "`nALL 5 CHECKS PASSED!" -ForegroundColor Green
