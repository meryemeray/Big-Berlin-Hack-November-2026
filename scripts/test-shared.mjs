/**
 * Automated Node.js test suite for shared TS contracts, Local Policy Engine,
 * SSRF blocklist matrix, and Strict Telemetry Privacy Invariant.
 *
 * Run: node --test scripts/test-shared.mjs
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { applyLocalPolicy } from "../shared/policy.ts";
import { validateAnonymousTelemetry, validatePublicDomain } from "../shared/security.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

test("shared JSON fixtures match canonical verdict schema enums", () => {
  const schema = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, "shared", "schemas", "verdict.schema.json"), "utf8")
  );
  const posts = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, "shared", "fixtures", "sample_posts.json"), "utf8")
  );

  const grades = new Set(schema.properties.grade.enum);
  const flags = new Set(schema.properties.flag.enum);
  const sevs = new Set(schema.properties.sev.enum);
  const subs = new Set(schema.properties.sub.enum);

  assert.ok(posts.length >= 9);
  for (const p of posts) {
    assert.ok(grades.has(p.expected.grade), `Bad grade in ${p.postId}`);
    assert.ok(flags.has(p.expected.flag), `Bad flag in ${p.postId}`);
    assert.ok(sevs.has(p.expected.sev), `Bad sev in ${p.postId}`);
    assert.ok(subs.has(p.expected.sub), `Bad sub in ${p.postId}`);
  }
});

test("TypeScript Local Diet Policy Engine matches Python presets & allowlist", () => {
  const ed = { grade: "E", flag: "ed_body_trigger", sev: 3, sub: "restriction_glorification" };

  const balanced = applyLocalPolicy(ed, {
    author: "@bodycheck",
    confidence: 92,
    modelId: "distil-lfm2-350m-v1",
    inferenceMs: 42.1,
    cacheHit: false,
  });
  assert.equal(balanced.action, "blur");

  const edRecovery = applyLocalPolicy(ed, {
    author: "@bodycheck",
    confidence: 92,
    modelId: "distil-lfm2-350m-v1",
    inferenceMs: 0.4,
    cacheHit: true,
    diet: { preset: "ed_recovery" },
  });
  assert.equal(edRecovery.action, "skip");

  const allowlisted = applyLocalPolicy(ed, {
    author: "@SafeFriend",
    confidence: 92,
    modelId: "distil-lfm2-350m-v2",
    inferenceMs: 0.4,
    cacheHit: true,
    diet: { allowlistedAuthors: ["@safefriend"], maxGrade: "C" },
  });
  assert.equal(allowlisted.action, "allow");

  // Parity with policy_engine.py: followed accounts skip categories/maxGrade, custom topics override all
  const followed = applyLocalPolicy(ed, {
    author: "@friend",
    confidence: 92,
    modelId: "distil-lfm2-350m-v2",
    inferenceMs: 0.2,
    cacheHit: false,
    diet: { alwaysShowFollowing: true, maxGrade: "B" },
    post: { text: "hello", isFollowing: true },
  });
  assert.equal(followed.action, "allow");
  assert.equal(followed.followed, true);

  const topicHit = applyLocalPolicy(
    { grade: "A", flag: "benign", sev: 0, sub: "none" },
    {
      author: "@friend",
      confidence: 95,
      modelId: "distil-lfm2-350m-v7",
      inferenceMs: 0.2,
      cacheHit: false,
      diet: { customTopics: [{ term: "cat", action: "blur" }] },
      post: { text: "Sunday vibes #CatsOfInstagram", isFollowing: true },
    }
  );
  assert.equal(topicHit.action, "blur");
  assert.equal(topicHit.topic, "cat");

  // Strictest topic wins regardless of list order (skip > blur)
  const strictestTopic = applyLocalPolicy(
    { grade: "A", flag: "benign", sev: 0, sub: "none" },
    {
      author: "@stranger",
      confidence: 95,
      modelId: "distil-lfm2-350m-v7",
      inferenceMs: 0.2,
      cacheHit: false,
      diet: {
        customTopics: [
          { term: "crypto", action: "blur" },
          { term: "signals", action: "skip" },
        ],
      },
      post: { text: "Free crypto signals daily" },
    }
  );
  assert.equal(strictestTopic.action, "skip");
  assert.equal(strictestTopic.topic, "signals");

  const gradeLimited = applyLocalPolicy(
    { grade: "D", flag: "benign", sev: 0, sub: "none" },
    {
      author: "@stranger",
      confidence: 95,
      modelId: "distil-lfm2-350m-v2",
      inferenceMs: 0.2,
      cacheHit: false,
      diet: { maxGrade: "C" },
    }
  );
  assert.equal(gradeLimited.action, "blur");
});

test("SSRF blocklist rejects private, loopback, metadata, hex/decimal, and userinfo attacks", () => {
  const malicious = [
    "file:///etc/passwd",
    "javascript:alert(1)",
    "http://127.0.0.1",
    "https://127.0.0.1",
    "http://localhost:8787",
    "localhost",
    "https://[::1]/",
    "https://169.254.169.254/latest/meta-data/",
    "https://metadata.google.internal",
    "10.0.0.1",
    "172.16.0.1",
    "192.168.1.1",
    "https://2130706433",
    "https://0x7f000001",
    "https://instagram.com@127.0.0.1",
    "http://instagram.com",
    "internal.local",
    "10.0.0.1.nip.io",
    "https://127-0-0-1.sslip.io/",
    "app.localtest.me",
    "lvh.me",
    "169.254.169.254.evil.example",
  ];
  for (const input of malicious) {
    const res = validatePublicDomain(input);
    assert.equal(res.ok, false, `Expected SSRF guard to block: ${input}`);
  }

  for (const [raw, expected] of [
    ["instagram.com", "instagram.com"],
    ["https://www.linkedin.com/feed/", "linkedin.com"],
    ["WWW.WIKIPEDIA.ORG", "wikipedia.org"],
  ]) {
    const res = validatePublicDomain(raw);
    assert.equal(res.ok, true, `Expected public domain allowed: ${raw}`);
    assert.equal(res.domain, expected);
  }
});

test("Strict telemetry privacy gate rejects any raw text, author, or userId", () => {
  const valid = validateAnonymousTelemetry({
    domain: "instagram.com",
    grade: "E",
    flag: "scam_fomo",
    action: "skip",
    latencyMs: 47.5,
    modelVersion: "distil-lfm2-350m-v2:fallback",
    count: 1,
  });
  assert.equal(valid.ok, true);

  for (const forbiddenField of ["text", "caption", "altText", "author", "userId", "email"]) {
    const res = validateAnonymousTelemetry({
      domain: "instagram.com",
      grade: "E",
      flag: "scam_fomo",
      action: "skip",
      latencyMs: 47.5,
      modelVersion: "distil-lfm2-350m-v1",
      count: 1,
      [forbiddenField]: "private-data",
    });
    assert.equal(res.ok, false, `Expected privacy gate to reject '${forbiddenField}'`);
  }
});

test("A locked preset (ed_recovery) cannot be unlocked or weakened by a request", () => {
  const ed = { grade: "E", flag: "ed_body_trigger", sev: 1, sub: "restriction_glorification" };
  const base = { author: "@creator", confidence: 90, modelId: "m", inferenceMs: 1, cacheHit: false };
  const weakened = applyLocalPolicy(ed, {
    ...base,
    diet: {
      preset: "ed_recovery",
      strictModeLocked: false,
      rules: { ed_body_trigger: "allow", political_outrage_bait: "skip" },
      minSeverityToEnforce: 3,
      allowlistedAuthors: ["creator"],
    },
  });
  assert.equal(weakened.action, "skip", "locked rules, severity floor and allowlist must hold");

  const politics = { grade: "E", flag: "political_outrage_bait", sev: 3, sub: "partisan_ragebait" };
  const stricter = applyLocalPolicy(politics, {
    ...base,
    diet: { preset: "ed_recovery", rules: { political_outrage_bait: "skip" } },
  });
  assert.equal(stricter.action, "skip", "stricter overrides still apply to a locked preset");

  const balanced = applyLocalPolicy(ed, {
    ...base,
    diet: { preset: "balanced", rules: { ed_body_trigger: "allow" } },
  });
  assert.equal(balanced.action, "allow", "unlocked presets stay fully customizable");
});
