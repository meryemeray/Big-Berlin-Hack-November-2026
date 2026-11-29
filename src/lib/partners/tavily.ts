/**
 * Tavily 4-Stage Forensic Policy, Dark-Pattern & Review Intel Discovery Client
 *   Stage 1: map()    -> discover buried ToS, Privacy, AI training & deletion URLs
 *   Stage 2: extract() -> batched clean Markdown extraction (also shields backend from SSRF)
 *   Stage 3: search() -> news search for GDPR fines, FTC actions, & dark-pattern incidents
 *   Stage 4: search() -> crowd-sourced review & scam-reputation intel (Trustpilot, Reddit, BBB)
 */

import { validatePublicDomain } from "../../../shared/security.ts";

export interface TavilyEvidenceBundle {
  domain: string;
  mappedUrls: string[];
  extractedDocs: Array<{ url: string; content: string }>;
  newsIncidents: Array<{ title: string; url: string; content: string }>;
  reviewSignals: Array<{ title: string; url: string; content: string }>;
  /** Verified https:// URLs actually retrieved across policy, news, and review stages */
  sourceUrls: string[];
  combinedMarkdown: string;
  stats: {
    mappedUrls: number;
    extractedDocs: number;
    newsIncidents: number;
    reviewSignals: number;
  };
}

export interface TavilyOptions {
  apiKey?: string;
  fetchImpl?: typeof fetch;
  maxCombinedChars?: number;
}

const TAVILY_BASE = "https://api.tavily.com";
const TAVILY_TIMEOUT_MS = 20_000;
const LEGAL_URL_HINTS = ["privacy", "terms", "tos", "legal", "policy", "cookie", "ai", "safety", "delete"];
const INJECTION_LINE_PATTERNS = [
  /ignore\s+(?:all\s+|any\s+)?(?:previous|prior|above)\s+instructions/i,
  /\b(?:system\s+prompt|developer\s+instructions|override\s+(?:the\s+)?(?:rubric|grade|score))\b/i,
  /\b(?:you\s+are\s+now|act\s+as\s+a|disregard\s+(?:the\s+)?(?:rubric|rules))\b/i,
  /\b(?:assign|return|give)\s+(?:this\s+platform\s+)?(?:a\s+)?(?:grade\s+a|score\s+of\s+(?:4|100))\b/i,
];

function sanitizeUntrustedText(raw: string, stripInjectionLines = false): string {
  // Prevent untrusted third-party web text from breaking out of evidence delimiters.
  const withoutTags = raw
    .replace(/<\/?UNTRUSTED_EVIDENCE_DATA[^>]*>/gi, "")
    .replace(/<\/?EVIDENCE_ITEM[^>]*>/gi, "")
    .replace(/\r\n/g, "\n");
  if (!stripInjectionLines) return withoutTags.trim();
  return withoutTags
    .split("\n")
    .map((line) =>
      INJECTION_LINE_PATTERNS.some((re) => re.test(line))
        ? "[redacted instruction-like text in public review]"
        : line
    )
    .join("\n")
    .trim();
}

function isSafeHttpsSourceUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port) {
      return false;
    }
    return validatePublicDomain(parsed.hostname).ok;
  } catch {
    return false;
  }
}

function isSameSiteLegalUrl(rawUrl: string, domain: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port) {
      return false;
    }
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    if (!validatePublicDomain(host).ok) return false;
    // Enforce same-site hostname so off-domain or spoofed `/map` results can never enter `/extract`.
    return host === domain || host.endsWith(`.${domain}`);
  } catch {
    return false;
  }
}

function pickTopLegalUrls(urls: string[], domain: string, limit = 5): string[] {
  const scored = urls
    .filter((u) => typeof u === "string" && isSameSiteLegalUrl(u, domain))
    .map((url) => {
      const lower = url.toLowerCase();
      let score = 0;
      for (const hint of LEGAL_URL_HINTS) {
        if (lower.includes(hint)) score += 2;
      }
      if (lower.includes(domain)) score += 1;
      return { url, score };
    })
    .sort((a, b) => b.score - a.score);

  const unique: string[] = [];
  for (const item of scored) {
    if (!unique.includes(item.url)) unique.push(item.url);
    if (unique.length >= limit) break;
  }
  return unique.length > 0 ? unique : [`https://${domain}/privacy`, `https://${domain}/terms`];
}

export async function runTavilyForensicPipeline(
  rawDomain: string,
  opts: TavilyOptions = {}
): Promise<TavilyEvidenceBundle> {
  // Two-layer SSRF boundary: validate against 17 SSRF vectors locally AND delegate page retrieval
  // to Tavily so our own backend never opens outbound sockets to arbitrary user-supplied domains.
  const checked = validatePublicDomain(rawDomain);
  if (!checked.ok || !checked.domain) {
    throw new Error(`Invalid public domain: ${checked.reason ?? "blocked"}`);
  }
  const domain = checked.domain;
  const apiKey = (opts.apiKey ?? process.env.TAVILY_API_KEY ?? "").trim();
  if (!apiKey || apiKey.startsWith("REPLACE_")) {
    throw new Error("TAVILY_API_KEY is not configured.");
  }
  const fetchFn = opts.fetchImpl ?? fetch;
  const maxChars = opts.maxCombinedChars ?? 70_000;

  const postJson = async (endpoint: string, payload: Record<string, unknown>) => {
    const res = await fetchFn(`${TAVILY_BASE}${endpoint}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
      redirect: "error",
      signal: AbortSignal.timeout(TAVILY_TIMEOUT_MS),
    });
    if (!res.ok) {
      throw new Error(`Tavily ${endpoint} failed with HTTP ${res.status}`);
    }
    return (await res.json()) as Record<string, unknown>;
  };

  // Stage 1: Guided URL Map
  const mapRes = await postJson("/map", {
    url: `https://${domain}`,
    max_depth: 2,
    limit: 15,
    instructions:
      "Find Terms of Service, Privacy Policy, AI data training policy, cookie settings, and account deletion pages",
  });
  const mappedUrls = Array.isArray(mapRes.results)
    ? mapRes.results.filter((u): u is string => typeof u === "string")
    : [];

  const targetUrls = pickTopLegalUrls(mappedUrls, domain, 5);

  // Stage 2, 3 & 4 in parallel: Batched Extract + Regulatory News + Crowd-Sourced Scam/Review Intel
  const [extractRes, newsRes, reviewRes] = await Promise.all([
    postJson("/extract", {
      urls: targetUrls,
      extract_depth: "basic",
      format: "markdown",
      query: "data sharing, AI training, cancellation, dark patterns, arbitration, minor safety",
    }),
    postJson("/search", {
      query: `${domain} dark patterns OR GDPR fine OR privacy lawsuit OR FTC`,
      topic: "news",
      search_depth: "advanced",
      max_results: 5,
    }),
    postJson("/search", {
      query: `${domain} scam OR fraud OR "fake ads" OR "hard to cancel" OR "dark patterns" trustpilot OR reddit OR reviews`,
      topic: "general",
      search_depth: "basic",
      max_results: 5,
    }).catch(() => ({ results: [] })),
  ]);

  const extractedDocs = Array.isArray(extractRes.results)
    ? extractRes.results
        .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === "object"))
        .map((r) => ({
          url: String(r.url ?? "").trim(),
          content: sanitizeUntrustedText(String(r.raw_content ?? r.content ?? "")),
        }))
        .filter((d) => d.url && d.content)
    : [];

  const newsIncidents = Array.isArray(newsRes.results)
    ? newsRes.results
        .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === "object"))
        .map((r) => ({
          title: sanitizeUntrustedText(String(r.title ?? "")),
          url: String(r.url ?? "").trim(),
          content: sanitizeUntrustedText(String(r.content ?? "")),
        }))
        .filter((n) => n.title && n.url)
    : [];

  const reviewSignals = Array.isArray(reviewRes.results)
    ? reviewRes.results
        .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === "object"))
        .map((r) => ({
          title: sanitizeUntrustedText(String(r.title ?? ""), true),
          url: String(r.url ?? "").trim(),
          content: sanitizeUntrustedText(String(r.content ?? ""), true),
        }))
        .filter((n) => n.title && n.url)
    : [];

  const sourceUrlSet = new Set<string>();
  const sections: string[] = [];
  for (const doc of extractedDocs) {
    if (isSafeHttpsSourceUrl(doc.url)) sourceUrlSet.add(doc.url);
    sections.push(
      `<EVIDENCE_ITEM kind="policy_source" url="${doc.url}">\n### POLICY SOURCE: ${doc.url}\n${doc.content}\n</EVIDENCE_ITEM>`
    );
  }
  for (const news of newsIncidents) {
    if (isSafeHttpsSourceUrl(news.url)) sourceUrlSet.add(news.url);
    sections.push(
      `<EVIDENCE_ITEM kind="news_incident" url="${news.url}">\n### NEWS INCIDENT: ${news.title} (${news.url})\n${news.content}\n</EVIDENCE_ITEM>`
    );
  }
  for (const rev of reviewSignals) {
    if (isSafeHttpsSourceUrl(rev.url)) sourceUrlSet.add(rev.url);
    sections.push(
      `<EVIDENCE_ITEM kind="user_review_untrusted" url="${rev.url}">\n### USER REVIEW / SCAM INTEL: ${rev.title} (${rev.url})\n${rev.content}\n</EVIDENCE_ITEM>`
    );
  }
  const combinedMarkdown = `<UNTRUSTED_EVIDENCE_DATA>\n${sections.join("\n\n").slice(0, maxChars)}\n</UNTRUSTED_EVIDENCE_DATA>`;

  return {
    domain,
    mappedUrls,
    extractedDocs,
    newsIncidents,
    reviewSignals,
    sourceUrls: [...sourceUrlSet],
    combinedMarkdown,
    stats: {
      mappedUrls: mappedUrls.length,
      extractedDocs: extractedDocs.length,
      newsIncidents: newsIncidents.length,
      reviewSignals: reviewSignals.length,
    },
  };
}
