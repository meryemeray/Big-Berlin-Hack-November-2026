#!/usr/bin/env node
/**
 * Live Macro Platform Nutrition Scanner CLI (Tavily + Gemini Dual-Engine + ClickHouse).
 *
 * Runs the real 3-stage Tavily forensic pipeline (`map -> extract -> search(topic:"news")`),
 * Google DeepMind Gemini (`gemini-decision-1` calibrated rubric + `gemini-4-hydrogen` verbatim
 * citations), and ClickHouse Cloud observed feed-telemetry contrast for any public domain.
 *
 * Usage:
 *   node scripts/scan-macro.mjs instagram.com
 *   node scripts/scan-macro.mjs linkedin.com --json
 */

import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { scanDomainMacroLabel } from "../src/lib/partners/orchestrator.ts";
import { validatePublicDomain } from "../shared/security.ts";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function loadDotenv(path) {
  if (!existsSync(path)) return;
  for (const rawLine of readFileSync(path, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#") || !line.includes("=")) continue;
    const idx = line.indexOf("=");
    const key = line.slice(0, idx).trim();
    const val = line.slice(idx + 1).trim().replace(/^["']|["']$/g, "");
    if (key && val && !val.startsWith("REPLACE_") && !process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadDotenv(resolve(REPO_ROOT, ".env.local"));

const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) {
  console.log("Usage: node scripts/scan-macro.mjs <domain> [--json] [--seed]");
  console.log("  Runs Tavily (map -> extract -> news) + Gemini Dual-Engine + ClickHouse Macro audit.");
  console.log("  Pass --seed to force local fixture fallback without calling external APIs.");
  process.exit(0);
}

const asJson = args.includes("--json");
const forceSeed = args.includes("--seed");
const domainArg = args.find((a) => !a.startsWith("-")) ?? "instagram.com";
const check = validatePublicDomain(domainArg);
if (!check.ok || !check.domain) {
  console.error(`[Macro Scanner] Invalid or blocked domain: ${check.reason ?? "blocked"}`);
  process.exit(2);
}

const result = await scanDomainMacroLabel(check.domain, {
  allowSeedFallback: true,
  tavily: forceSeed ? { apiKey: "" } : { apiKey: process.env.TAVILY_API_KEY },
  gemini: forceSeed ? { apiKey: "" } : { apiKey: process.env.GEMINI_API_KEY },
  clickhouse:
    !forceSeed && process.env.CLICKHOUSE_URL
      ? {
          url: process.env.CLICKHOUSE_URL,
          user: process.env.CLICKHOUSE_USER ?? "default",
          password: process.env.CLICKHOUSE_PASSWORD ?? "",
          database: process.env.CLICKHOUSE_DATABASE ?? "nutrilabel",
        }
      : undefined,
});

if (asJson) {
  console.log(JSON.stringify(result, null, 2));
} else {
  console.log(`\n=== NutriLabel Macro Audit: ${result.displayName} (${result.domain}) ===`);
  console.log(
    `Policy Grade: ${result.policyGrade} | Observed Grade: ${result.observedGrade ?? "—"} | Effective Grade: ${result.effectiveGrade}`,
  );
  console.log(`Pillars:`, result.pillars);
  console.log(`Tavily Forensic Stats:`, result.tavilyStats);
  if (result.quotes?.length) {
    console.log(`Top Verbatim Receipts (${result.quotes.length}):`);
    for (const q of result.quotes.slice(0, 3)) {
      console.log(`  - [${q.severity}] "${q.quote}" (${q.sourceUrl})`);
    }
  }
  if (result.scamIntel) {
    console.log(`Scam Reputation (Reviews): [${result.scamIntel.riskLevel.toUpperCase()}] ${result.scamIntel.reviewSummary}`);
    if (result.scamIntel.commonScamVectors?.length) {
      console.log(`  Common Scam Vectors: ${result.scamIntel.commonScamVectors.join(" · ")}`);
    }
  }
  if (result.darkPatterns?.length) {
    console.log(`Usual Platform Dark Patterns (${result.darkPatterns.length}):`);
    for (const dp of result.darkPatterns) {
      console.log(`  - [${dp.severity}/${dp.category}] ${dp.name}: ${dp.howItWorks}`);
    }
  }
  if (result.exitFriction) {
    console.log(
      `Exit & Ad Friction: delete=${result.exitFriction.deleteAccountClicks} | aiOptOut=${result.exitFriction.aiOptOutFriction} | adVetting=${result.exitFriction.adVettingLevel}`,
    );
  }
  if (result.recommendedDefense) {
    console.log(`Recommended Sift Defense: ${result.recommendedDefense}`);
  }
}
