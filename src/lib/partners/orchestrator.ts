/**
 * Macro Claims-vs.-Reality Digital Nutrition Label Orchestrator
 *
 * Combines:
 *   1. Tavily 3-stage pipeline (map -> extract -> news)
 *   2. Google DeepMind Gemini Dual-Engine (gemini-decision-1 + gemini-4-hydrogen)
 *   3. ClickHouse Observed Feed Nutri-Score rollup (Claims vs. Reality grade!)
 */

import type { MacroLabelResponse, NutriGrade } from "../../../shared/contracts.ts";
import { validatePublicDomain } from "../../../shared/security.ts";
import {
  type ClickHouseConfig,
  loadLocalSeedLabels,
  queryObservedDomainStats,
} from "./clickhouse.ts";
import {
  type GeminiOptions,
  runGeminiDecisionAudit,
  runGeminiPolicyCitations,
} from "./gemini.ts";
import { type TavilyOptions, runTavilyForensicPipeline } from "./tavily.ts";

const GRADE_RANK: Record<NutriGrade, number> = { A: 5, B: 4, C: 3, D: 2, E: 1 };
const RANK_TO_GRADE: Record<number, NutriGrade> = { 5: "A", 4: "B", 3: "C", 2: "D", 1: "E" };

/**
 * Claims-vs.-Reality Grade Fusion:
 * If observed feed reality is worse than ToS policy claims, downgrade the effective grade!
 */
export function computeEffectiveGrade(
  policyGrade: NutriGrade,
  observedGrade: NutriGrade | null
): NutriGrade {
  if (!observedGrade) return policyGrade;
  const policyRank = GRADE_RANK[policyGrade];
  const obsRank = GRADE_RANK[observedGrade];
  if (obsRank < policyRank) {
    return RANK_TO_GRADE[Math.max(1, Math.round((policyRank + obsRank * 2) / 3))];
  }
  return policyGrade;
}

export async function scanDomainMacroLabel(
  rawDomain: string,
  opts: {
    screenshotBase64?: string;
    tavily?: TavilyOptions;
    gemini?: GeminiOptions;
    clickhouse?: ClickHouseConfig;
    allowSeedFallback?: boolean;
  } = {}
): Promise<MacroLabelResponse> {
  const checked = validatePublicDomain(rawDomain);
  if (!checked.ok || !checked.domain) {
    throw new Error(`Invalid domain: ${checked.reason ?? "blocked"}`);
  }
  const domain = checked.domain;

  const hasLiveKeys = Boolean(
    (opts.tavily?.apiKey ?? process.env.TAVILY_API_KEY) &&
      !(opts.tavily?.apiKey ?? process.env.TAVILY_API_KEY ?? "").startsWith("REPLACE_") &&
      (opts.gemini?.apiKey ?? process.env.GEMINI_API_KEY) &&
      !(opts.gemini?.apiKey ?? process.env.GEMINI_API_KEY ?? "").startsWith("REPLACE_")
  );

  if (!hasLiveKeys && opts.allowSeedFallback !== false) {
    const seed = loadLocalSeedLabels().find((s) => s.domain === domain);
    if (seed) return seed;
  }

  const [evidence, observed] = await Promise.all([
    runTavilyForensicPipeline(domain, opts.tavily),
    queryObservedDomainStats(domain, opts.clickhouse),
  ]);

  const [decisionAudit, citations] = await Promise.all([
    runGeminiDecisionAudit(domain, evidence.combinedMarkdown, opts.gemini),
    runGeminiPolicyCitations(domain, evidence.combinedMarkdown, {
      ...opts.gemini,
      screenshotBase64: opts.screenshotBase64,
      allowedSourceUrls: evidence.sourceUrls,
    }),
  ]);

  const effectiveGrade = computeEffectiveGrade(decisionAudit.policyGrade, observed.observedGrade);
  const displayName = domain.split(".")[0].replace(/^./, (c) => c.toUpperCase());

  return {
    domain,
    displayName,
    policyGrade: decisionAudit.policyGrade,
    observedGrade: observed.observedGrade,
    effectiveGrade,
    pillars: decisionAudit.pillars,
    decisionChecks: decisionAudit.decisionChecks,
    quotes: citations.quotes,
    ...(citations.visualFindings.length > 0 ? { visualFindings: citations.visualFindings } : {}),
    ...(citations.darkPatterns.length > 0 ? { darkPatterns: citations.darkPatterns } : {}),
    ...(citations.scamIntel ? { scamIntel: citations.scamIntel } : {}),
    ...(citations.exitFriction ? { exitFriction: citations.exitFriction } : {}),
    ...(citations.recommendedDefense ? { recommendedDefense: citations.recommendedDefense } : {}),
    tavilyStats: evidence.stats,
    observedBreakdown:
      observed.totalEvents > 0
        ? {
            totalEvents: observed.totalEvents,
            gradeDistribution: observed.gradeDistribution,
            topFlags: observed.topFlags,
          }
        : undefined,
    scannedAt: new Date().toISOString(),
    source: "live",
  };
}
