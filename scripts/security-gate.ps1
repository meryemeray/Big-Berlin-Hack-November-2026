# Aikido Pre-Flight Local Security Gate (PowerShell)
# Run before every PR / push to keep Aikido at 0 vulnerabilities.
$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$Failures = @()

Write-Host "=== Sift Security Gate ===" -ForegroundColor Cyan

# 1. Check no .env files are tracked in git
$TrackedEnv = git -C $RepoRoot ls-files ".env" ".env.local" ".env.*.local" "*.pem" "*.key"
if ($TrackedEnv) {
    $Failures += "Secret/env file tracked in git: $TrackedEnv"
}

# 2. Scan code files for Aikido SAST/XSS/CORS/Secret antipatterns
# Only files git would commit (tracked + untracked-but-not-ignored), so gitignored local
# state such as .worktrees/, .venv/ and build output is never scanned.
$RepoPaths = git -C $RepoRoot ls-files --cached --others --exclude-standard | Sort-Object -Unique
$CodeFiles = $RepoPaths | ForEach-Object { Join-Path $RepoRoot $_ } | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | ForEach-Object { Get-Item -LiteralPath $_ } | Where-Object {
    $_.FullName -notmatch "[/\\](\.git|node_modules|\.next|\.venv|dist|out|release|\.wxt|Planning|slm-artifact|\.auth|playwright-report|test-results)[/\\]" -and
    $_.Extension -in @(".ts", ".tsx", ".js", ".jsx", ".mjs", ".py", ".sql", ".json", ".html", ".sh", ".ps1", ".yaml", ".yml") -and
    $_.Name -notin @("security-gate.ps1", "security-gate.mjs", "test-demo.mjs")
}

$Patterns = @(
    @{ Name = "dangerouslySetInnerHTML"; Regex = "dangerouslySetInnerHTML"; SkipE2E = $false },
    @{ Name = "innerHTML/outerHTML assignment"; Regex = "\.(?:inner|outer)HTML\s*="; SkipE2E = $false },
    @{ Name = "insertAdjacentHTML"; Regex = "insertAdjacentHTML\s*\("; SkipE2E = $true },
    @{ Name = "document.write"; Regex = "document\.writeln?\s*\("; SkipE2E = $false },
    @{ Name = "eval() / new Function"; Regex = "(?<!\.)\b(eval\s*\(|new\s+Function\s*\()"; SkipE2E = $false },
    @{ Name = "Wildcard CORS"; Regex = "Access-Control-Allow-Origin['""\s:,]*\*|allow_origins\s*=\s*\[\s*['""]\*['""]"; SkipE2E = $false },
    @{ Name = "Non-loopback Python bind"; Regex = "host\s*=\s*['""]0\.0\.0\.0['""]"; SkipE2E = $false },
    @{ Name = "Unsafe yaml.load"; Regex = "\byaml\.load\s*\("; SkipE2E = $false },
    @{ Name = "subprocess shell=True"; Regex = "shell\s*=\s*True"; SkipE2E = $false },
    @{ Name = "API key in query string"; Regex = "\?key=(?:\$\{|['""]|.*API_KEY)"; SkipE2E = $false },
    @{ Name = "Private key material"; Regex = "-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"; SkipE2E = $false },
    @{ Name = "Google API key literal"; Regex = "AIza[0-9A-Za-z\-_]{35}"; SkipE2E = $false },
    @{ Name = "Tavily API key literal"; Regex = "tvly-[0-9A-Za-z\-_]{20,}"; SkipE2E = $false },
    @{ Name = "OpenAI-style key literal"; Regex = "sk-[0-9A-Za-z]{20,}"; SkipE2E = $false }
)

foreach ($pat in $Patterns) {
    $hits = $CodeFiles | Select-String -Pattern $pat.Regex
    if ($hits) {
        foreach ($h in $hits) {
            if ($pat.SkipE2E -and ($h.Path -match "[/\\]e2e[/\\]")) { continue }
            $Failures += "$($pat.Name) found in $($h.Path):$($h.LineNumber)"
        }
    }
}

# 3. Ensure no large binary weights staged/tracked
$TrackedWeights = git -C $RepoRoot ls-files "*.gguf" "*.safetensors" "*.bin" "*.onnx" "*.pt" "*.pth" "*.tar"
if ($TrackedWeights) {
    $Failures += "Large model weight tracked in git: $TrackedWeights"
}

if ($Failures.Count -gt 0) {
    Write-Host "SECURITY GATE FAILED:" -ForegroundColor Red
    $Failures | ForEach-Object { Write-Host "  - $_" -ForegroundColor Red }
    exit 1
}

Write-Host "PASS: 0 SAST antipatterns, 0 leaked secrets, 0 tracked env/weights." -ForegroundColor Green
exit 0
