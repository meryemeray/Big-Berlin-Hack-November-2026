/**
 * Automated Node.js unit test suite for WP 3 Partner Clients:
 *   - Tavily 3-stage pipeline (map -> extract -> news) + SSRF gate
 *   - Gemini Dual-Engine (gemini-decision-1 v1beta + gemini-4-hydrogen post-May-2026 response_format)
 *   - ClickHouse parameterized HTTP rollup + async_insert + privacy rejection + local fallback
 *   - Vonage Verify v2 4-step flow + HMAC-SHA256 tamper-proof unlock token
 *   - Full Claims-vs.-Reality Macro Scanner Orchestrator
 *
 * Run: node --test scripts/test-partners.mjs
 */

import assert from "node:assert/strict";
import test from "node:test";

import {
  insertAnonymousTelemetry,
  queryObservedDomainStats,
} from "../src/lib/partners/clickhouse.ts";
import {
  runGeminiDecisionAudit,
  runGeminiPolicyCitations,
} from "../src/lib/partners/gemini.ts";
import {
  computeEffectiveGrade,
  scanDomainMacroLabel,
} from "../src/lib/partners/orchestrator.ts";
import { runTavilyForensicPipeline } from "../src/lib/partners/tavily.ts";
import {
  checkVerify2FA,
  startVerify2FA,
  verifyUnlockToken,
} from "../src/lib/partners/vonage.ts";

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("Tavily 3-stage pipeline rejects SSRF and calls map -> extract -> search", async () => {
  await assert.rejects(
    () => runTavilyForensicPipeline("http://169.254.169.254/latest/meta-data/", { apiKey: "test-key" }),
    /Invalid public domain/
  );

  const calls = [];
  const mockFetch = async (url, init) => {
    calls.push({ url: String(url), body: JSON.parse(String(init.body)) });
    if (String(url).endsWith("/map")) {
      return jsonResponse({
        results: [
          "https://instagram.com/about",
          "https://instagram.com/legal/privacy",
          "https://instagram.com/legal/terms",
        ],
      });
    }
    if (String(url).endsWith("/extract")) {
      return jsonResponse({
        results: [
          { url: "https://instagram.com/legal/privacy", raw_content: "We use public posts to train AI." },
        ],
      });
    }
    return jsonResponse({
      results: [
        { title: "EU DSA inquiry", url: "https://news.example/dsa", content: "Regulators examine dark patterns." },
      ],
    });
  };

  const bundle = await runTavilyForensicPipeline("https://www.instagram.com/", {
    apiKey: "test-key",
    fetchImpl: mockFetch,
  });
  assert.equal(bundle.domain, "instagram.com");
  assert.equal(bundle.stats.mappedUrls, 3);
  assert.equal(bundle.stats.extractedDocs, 1);
  assert.equal(bundle.stats.newsIncidents, 1);
  assert.equal(calls.length, 3);
  assert.ok(bundle.combinedMarkdown.includes("POLICY SOURCE"));
  assert.ok(bundle.combinedMarkdown.includes("NEWS INCIDENT"));
});

test("Gemini Dual-Engine uses v1beta Decisions (`noul`/`score`) and post-May-2026 `response_format`", async () => {
  let decisionPayload = null;
  const mockDecisionFetch = async (url, init) => {
    assert.ok(String(url).endsWith("/v1beta/decisions"));
    assert.ok(!String(url).includes("key="), "API key must never appear in query string");
    assert.equal(init.headers["x-goog-api-key"], "test-gemini");
    assert.equal(init.redirect, "error");
    decisionPayload = JSON.parse(String(init.body));
    return jsonResponse({
      results: [
        { key: "dataPrivacy", expected_score: 1.2 },
        { key: "aiTrainingTransparency", expected_score: 1.6 },
        { key: "darkPatternResistance", expected_score: 1.8 },
        { key: "algorithmicWellbeing", expected_score: 1.0 },
        { key: "userControlAndExit", expected_score: 2.4 },
        { key: "trains_ai_on_user_data", probability: 0.92 },
        { key: "sells_or_shares_ad_profiles", probability: 0.89 },
        { key: "algorithmic_engagement_maximization", probability: 0.95 },
        { key: "difficult_chronological_opt_out", probability: 0.84 },
        { key: "minor_body_image_risk", probability: 0.81 },
      ],
    });
  };

  const dec = await runGeminiDecisionAudit("instagram.com", "Sample policy markdown", {
    apiKey: "test-gemini",
    fetchImpl: mockDecisionFetch,
  });
  assert.equal(decisionPayload.model, "gemini-decision-1");
  assert.ok(decisionPayload.decisions.some((d) => d.type === "noul"));
  assert.ok(decisionPayload.decisions.some((d) => d.type === "score"));
  assert.equal(dec.policyGrade, "D");
  assert.equal(dec.decisionChecks.trains_ai_on_user_data, 0.92);

  let interactionPayload = null;
  const mockInteractionFetch = async (url, init) => {
    assert.ok(String(url).endsWith("/v1beta/interactions"));
    assert.ok(!String(url).includes("key="), "API key must never appear in query string");
    assert.equal(init.headers["x-goog-api-key"], "test-gemini");
    interactionPayload = JSON.parse(String(init.body));
    return jsonResponse({
      output_text: JSON.stringify({
        quotes: [
          {
            pillar: "ai_training",
            quote: "We use public posts to train AI.",
            sourceUrl: "https://instagram.com/legal/privacy",
            severity: "high",
          },
          {
            pillar: "dark_patterns",
            quote: "Injected XSS link",
            sourceUrl: "javascript:alert(1)",
            severity: "high",
          },
        ],
        visualFindings: ["Pre-checked consent toggle"],
      }),
    });
  };

  const cit = await runGeminiPolicyCitations("instagram.com", "Sample policy", {
    apiKey: "test-gemini",
    screenshotBase64: "iVBORw0KGgo=",
    fetchImpl: mockInteractionFetch,
  });
  assert.equal(interactionPayload.model, "gemini-4-hydrogen");
  assert.equal(interactionPayload.response_format.mime_type, "application/json");
  assert.equal(interactionPayload.input.length, 2); // text + image
  assert.equal(cit.quotes.length, 1);
  assert.equal(cit.visualFindings[0], "Pre-checked consent toggle");
});

test("ClickHouse client enforces privacy, parameterized bindings, and async_insert", async () => {
  // Privacy rejection
  const bad = await insertAnonymousTelemetry({
    domain: "instagram.com",
    grade: "E",
    flag: "scam_fomo",
    action: "skip",
    latencyMs: 42,
    modelVersion: "distil-v1",
    count: 1,
    caption: "LEAKED USER TEXT",
  });
  assert.equal(bad.accepted, false);

  let seenInsertUrl = "";
  const ok = await insertAnonymousTelemetry(
    {
      domain: "instagram.com",
      grade: "E",
      flag: "scam_fomo",
      action: "skip",
      latencyMs: 42,
      modelVersion: "distil-v1",
      count: 1,
    },
    {
      url: "https://clickhouse.example:8443",
      user: "default",
      password: "pw",
      fetchImpl: async (url) => {
        seenInsertUrl = String(url);
        return new Response("", { status: 200 });
      },
    }
  );
  assert.equal(ok.accepted, true);
  assert.equal(ok.storedIn, "clickhouse");
  assert.ok(seenInsertUrl.includes("async_insert=1"));

  let seenQueryUrl = "";
  let seenQuerySql = "";
  const stats = await queryObservedDomainStats("instagram.com", {
    url: "https://clickhouse.example:8443",
    user: "default",
    password: "pw",
    fetchImpl: async (url, init) => {
      seenQueryUrl = String(url);
      seenQuerySql = String(init.body);
      return jsonResponse({
        data: [
          { grade: "E", flag: "scam_fomo", events: "400", lat_q: [41.2, 65.4] },
          { grade: "A", flag: "benign", events: "600", lat_q: [39.0, 61.0] },
        ],
      });
    },
  });
  assert.ok(seenQueryUrl.includes("param_domain=instagram.com"));
  assert.ok(seenQuerySql.includes("{domain:String}"));
  assert.ok(seenQuerySql.includes("sumMerge("));
  assert.equal(stats.totalEvents, 1000);
  assert.equal(stats.observedGrade, "C");
});

test("Vonage Verify v2 completes 4-step flow and rejects tampered unlock tokens", async () => {
  const cfg = {
    apiKey: "vkey",
    apiSecret: "vsec",
    hmacSecret: ["unit", "test", "hmac", "fixture", "key"].join("-"),
    fetchImpl: async (url, init) => {
      const body = JSON.parse(String(init.body));
      if (String(url).endsWith("/v2/verify")) {
        assert.equal(body.workflow[0].to, "491701234567");
        return jsonResponse({ request_id: "req-1234-5678-abcd" });
      }
      if (body.code === "4829") {
        return jsonResponse({ status: "completed" });
      }
      return jsonResponse({ status: "failed" }, 400);
    },
  };

  const started = await startVerify2FA("+49 170 123-4567", cfg);
  assert.equal(started.requestId, "req-1234-5678-abcd");
  assert.equal(started.cooldownSeconds, 45);

  const denied = await checkVerify2FA(started.requestId, "0000", "strict_mode_unlock", cfg);
  assert.equal(denied.verified, false);

  const granted = await checkVerify2FA(started.requestId, "4829", "strict_mode_unlock", cfg);
  assert.equal(granted.verified, true);
  assert.ok(granted.unlockToken);

  assert.equal(
    verifyUnlockToken(granted.unlockToken, "strict_mode_unlock", cfg.hmacSecret).valid,
    true
  );
  assert.equal(
    verifyUnlockToken(`${granted.unlockToken}tamper`, "strict_mode_unlock", cfg.hmacSecret).valid,
    false
  );
});

test("Orchestrator computes Claims-vs.-Reality downgrade cleanly", async () => {
  assert.equal(computeEffectiveGrade("B", "E"), "D");
  assert.equal(computeEffectiveGrade("A", "A"), "A");
  assert.equal(computeEffectiveGrade("C", null), "C");

  // Full end-to-end mocked live scan
  const mockFetch = async (url) => {
    const s = String(url);
    if (s.includes("tavily.com/map")) return jsonResponse({ results: ["https://linkedin.com/legal/privacy"] });
    if (s.includes("tavily.com/extract")) return jsonResponse({ results: [{ url: "https://linkedin.com/legal/privacy", raw_content: "Policy text" }] });
    if (s.includes("tavily.com/search")) return jsonResponse({ results: [{ title: "Incident", url: "https://news.example/1", content: "Details" }] });
    if (s.includes("/v1beta/decisions")) {
      return jsonResponse({
        results: [
          { key: "dataPrivacy", expected_score: 3.0 },
          { key: "aiTrainingTransparency", expected_score: 3.0 },
          { key: "darkPatternResistance", expected_score: 3.0 },
          { key: "algorithmicWellbeing", expected_score: 3.0 },
          { key: "userControlAndExit", expected_score: 3.0 },
          { key: "trains_ai_on_user_data", probability: 0.7 },
        ],
      });
    }
    if (s.includes("/v1beta/interactions")) {
      return jsonResponse({
        output_text: JSON.stringify({
          quotes: [{ pillar: "ai_training", quote: "Policy text", sourceUrl: "https://linkedin.com/legal/privacy", severity: "medium" }],
          visualFindings: [],
        }),
      });
    }
    return jsonResponse({
      data: [{ grade: "E", flag: "emotional_doom_manip", events: "1000", lat_q: [45, 70] }],
    });
  };

  const label = await scanDomainMacroLabel("linkedin.com", {
    tavily: { apiKey: "t-key", fetchImpl: mockFetch },
    gemini: { apiKey: "g-key", fetchImpl: mockFetch },
    clickhouse: { url: "https://ch.example", user: "u", password: "p", fetchImpl: mockFetch },
  });
  assert.equal(label.policyGrade, "B");
  assert.equal(label.observedGrade, "E");
  assert.equal(label.effectiveGrade, "D"); // Claims-vs.-Reality empirical downgrade!
  assert.equal(label.source, "live");
});
