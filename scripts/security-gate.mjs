#!/usr/bin/env node
/**
 * Cross-platform Aikido Pre-Flight Local Security & Hygiene Gate (macOS / Linux / Windows).
 *
 * Checks:
 *   1. Zero tracked `.env` or private-key files in git.
 *   2. Zero SAST/XSS/CORS/injection/credential-leak antipatterns across source, config, and HTML.
 *   3. Zero tracked binary model weights or archives (`*.gguf`, `*.safetensors`, `*.onnx`, etc.).
 *   4. All relative Markdown links in top-level docs (`README.md`, `JUDGES_DEMO_GUIDE.md`, `SECURITY.md`) resolve on disk.
 *
 * Run: node scripts/security-gate.mjs
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

const SKIP_DIRS = new Set([
  ".git",
  "node_modules",
  ".next",
  ".venv",
  "dist",
  "out",
  "release",
  ".wxt",
  "Planning",
  "slm-artifact",
  ".auth",
  "playwright-report",
  "test-results",
]);

const SCAN_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".py",
  ".sql",
  ".json",
  ".html",
  ".sh",
  ".ps1",
  ".yaml",
  ".yml",
]);

const SKIP_FILES = new Set(["security-gate.mjs", "security-gate.ps1", "test-demo.mjs"]);

// Build sensitive patterns without embedding literal forbidden sinks inside this script.
const PATTERNS = [
  { name: "unsafe React HTML prop", re: new RegExp("dangerously" + "SetInnerHTML") },
  { name: "innerHTML/outerHTML assignment", re: new RegExp("\\.(?:inner|outer)" + "HTML\\s*=") },
  { name: "insertAdjacentHTML sink", re: new RegExp("insertAdjacent" + "HTML\\s*\\("), skipE2E: true },
  { name: "document.write sink", re: new RegExp("document\\.write" + "ln?\\s*\\(") },
  { name: "eval() / new Function", re: new RegExp("(?<!\\.)\\b(?:eva" + "l\\s*\\(|new\\s+Func" + "tion\\s*\\()") },
  { name: "Wildcard CORS", re: /Access-Control-Allow-Origin['"\s:,]*\*|allow_origins\s*=\s*\[\s*['"]\*['"]/ },
  { name: "Non-loopback Python bind", re: /host\s*=\s*['"]0\.0\.0\.0['"]/ },
  { name: "Unsafe yaml.load", re: /\byaml\.load\s*\(/ },
  { name: "subprocess shell=True", re: /shell\s*=\s*True/ },
  { name: "API key in query string", re: /\?key=(?:\$\{|['"]|.*API_KEY)/ },
  { name: "Private key material", re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { name: "Google API key literal", re: /AIza[0-9A-Za-z\-_]{35}/ },
  { name: "Tavily API key literal", re: /tvly-[0-9A-Za-z\-_]{20,}/ },
  { name: "OpenAI-style key literal", re: /sk-[0-9A-Za-z]{20,}/ },
];

const failures = [];

function gitLsFiles(patterns) {
  const out = execFileSync("git", ["-C", REPO_ROOT, "ls-files", "--", ...patterns], {
    encoding: "utf8",
  }).trim();
  return out ? out.split(/\r?\n/).filter(Boolean) : [];
}

/**
 * Files git would commit: tracked plus untracked-but-not-ignored. Scanning git's view instead
 * of walking the disk skips gitignored local state (`.worktrees/`, `.venv/`, build output)
 * that never reaches the repository Aikido scans.
 */
function repoFiles() {
  const out = execFileSync(
    "git",
    ["-C", REPO_ROOT, "ls-files", "-z", "--cached", "--others", "--exclude-standard"],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  return [...new Set(out.split("\0").filter(Boolean))]
    .filter((rel) => !rel.split("/").some((part) => SKIP_DIRS.has(part)))
    .filter((rel) => !SKIP_FILES.has(path.basename(rel)))
    .filter((rel) => SCAN_EXTENSIONS.has(path.extname(rel).toLowerCase()))
    .map((rel) => path.join(REPO_ROOT, rel))
    .filter((full) => fs.existsSync(full) && fs.statSync(full).isFile());
}

console.log("=== Sift Cross-Platform Security Gate ===");

// 1. Tracked secret/env files
for (const file of gitLsFiles([".env", ".env.local", ".env.*.local", "*.pem", "*.key"])) {
  failures.push(`Secret/env file tracked in git: ${file}`);
}

// 2. SAST / XSS / CORS / credential scan
const files = repoFiles();
for (const filePath of files) {
  const relPath = path.relative(REPO_ROOT, filePath);
  const isE2E = /(?:^|[\\/])e2e(?:[\\/]|$)/.test(relPath);
  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (const pat of PATTERNS) {
      if (pat.skipE2E && isE2E) continue;
      if (pat.re.test(line)) {
        failures.push(`${pat.name} found in ${relPath}:${i + 1}`);
      }
    }
  }
}

// 3. Tracked large binary model weights
for (const file of gitLsFiles(["*.gguf", "*.safetensors", "*.bin", "*.onnx", "*.pt", "*.pth", "*.tar"])) {
  failures.push(`Large model weight tracked in git: ${file}`);
}

// 4. Relative link integrity across top-level documentation
for (const docName of ["README.md", "JUDGES_DEMO_GUIDE.md", "SECURITY.md"]) {
  const docPath = path.join(REPO_ROOT, docName);
  if (!fs.existsSync(docPath)) continue;
  const content = fs.readFileSync(docPath, "utf8");
  for (const match of content.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)) {
    const rawTarget = match[1].trim();
    if (/^(?:https?:|mailto:|#)/i.test(rawTarget)) continue;
    const cleanTarget = rawTarget.split("#")[0];
    if (!cleanTarget) continue;
    const resolved = path.resolve(REPO_ROOT, cleanTarget);
    if (!fs.existsSync(resolved)) {
      failures.push(`Broken relative link in ${docName}: "${rawTarget}"`);
    }
  }
}

if (failures.length > 0) {
  console.error("SECURITY GATE FAILED:");
  for (const item of failures) console.error(`  - ${item}`);
  process.exit(1);
}

console.log(`PASS: ${files.length} files scanned, 0 SAST antipatterns, 0 leaked secrets, 0 tracked weights, 0 broken doc links.`);
