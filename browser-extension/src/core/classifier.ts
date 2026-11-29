import { browser } from 'wxt/browser';
import type {
  FramePayload,
  SlmClassifyResponse,
  SlmFrameResponse,
  SlmHealthResponse,
} from './messages';
import { clampScore } from './rules';
import type { GuardAction, NutriGrade, PostSignal, RuleFlag, Verdict } from './types';

export interface Classifier {
  classify(signal: PostSignal): Promise<Verdict>;
  /** Optional health probe for live local SLM bridges. */
  checkHealth?(): Promise<SlmHealthResponse>;
  /**
   * Classifies the post again with what one frame of its video shows. Null when the frame had
   * nothing to read or the bridge couldn't answer: the post keeps its own verdict.
   */
  classifyFrame?(signal: PostSignal, frame: FramePayload): Promise<Verdict | null>;
}

const VALID_ACTIONS: ReadonlySet<string> = new Set<GuardAction>(['allow', 'warn', 'blur', 'skip']);
const VALID_GRADES: ReadonlySet<string> = new Set<NutriGrade>(['A', 'B', 'C', 'D', 'E']);
const VALID_FLAGS: ReadonlySet<string> = new Set<RuleFlag>([
  'scam_fomo',
  'dangerous_harm',
  'outrage_bait',
  'body_image_pressure',
  'dark_pattern_urgency',
]);

/** Maps nutriscore-v2 7-class flags onto the extension's 5 canonical RuleFlag badges. */
const FLAG_ALIASES: Record<string, RuleFlag> = {
  ed_body_trigger: 'body_image_pressure',
  political_outrage_bait: 'outrage_bait',
  emotional_doom_manip: 'outrage_bait',
};

/**
 * Made-up verdict used for every blocked post and reel when the local SLM bridge
 * (127.0.0.1:8787/classify) is not running.
 */
export const MOCK_VERDICT: Readonly<Verdict> = Object.freeze({
  action: 'blur',
  flags: Object.freeze(['dark_pattern_urgency']) as Verdict['flags'],
  reason: 'Fake countdown and "only 3 left" scarcity designed to trigger an impulse buy.',
  healthScore: 44,
  grade: 'C',
});

/** Returns the same verdict for every post so the demo looks identical everywhere. */
export const mockClassifier: Classifier = {
  async classify(_signal) {
    return { ...MOCK_VERDICT, flags: [...MOCK_VERDICT.flags] };
  },
};

/** Validates and normalizes a raw JSON payload returned by the local Distil Labs SLM bridge. */
export function parseSlmVerdict(raw: unknown): Verdict | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const data = raw as Record<string, unknown>;
  if (typeof data.action !== 'string' || !VALID_ACTIONS.has(data.action)) return null;

  const rawFlags = Array.isArray(data.flags)
    ? data.flags
    : typeof data.flag === 'string' && data.flag !== 'benign'
      ? [data.flag]
      : [];
  const flags = [
    ...new Set(
      rawFlags
        .map((f) =>
          typeof f === 'string'
            ? Object.hasOwn(FLAG_ALIASES, f)
              ? (FLAG_ALIASES[f] ?? f)
              : f
            : '',
        )
        .filter((f): f is RuleFlag => VALID_FLAGS.has(f)),
    ),
  ];

  let healthScore: number;
  if (typeof data.healthScore === 'number' && Number.isFinite(data.healthScore)) {
    healthScore = clampScore(data.healthScore);
  } else if (typeof data.severity === 'number' && Number.isFinite(data.severity)) {
    // Support both legacy 0-100 severity (distil-content-guard) and 0-3 severity (nutriscore-v2).
    const normalized =
      data.severity >= 0 && data.severity <= 3
        ? ([92, 65, 35, 10][Math.round(data.severity)] ?? clampScore(100 - data.severity * 30))
        : 100 - data.severity;
    healthScore = clampScore(normalized);
  } else {
    healthScore = data.action === 'allow' ? 92 : 35;
  }

  const reason =
    typeof data.reason === 'string' && data.reason.trim().length > 0
      ? data.reason.trim()
      : 'Flagged by local Sift model.';

  const nestedVerdict =
    typeof data.verdict === 'object' && data.verdict !== null
      ? (data.verdict as Record<string, unknown>)
      : undefined;
  const rawGrade = typeof data.grade === 'string' ? data.grade : nestedVerdict?.grade;
  const grade =
    typeof rawGrade === 'string' && VALID_GRADES.has(rawGrade)
      ? (rawGrade as NutriGrade)
      : undefined;

  return {
    action: data.action as GuardAction,
    flags,
    reason,
    healthScore,
    ...(grade ? { grade } : {}),
  };
}

export interface BridgeTransport {
  health(): Promise<SlmHealthResponse>;
  classify(signal: PostSignal): Promise<SlmClassifyResponse>;
  classifyFrame?(signal: PostSignal, frame: FramePayload): Promise<SlmFrameResponse>;
}

/**
 * Classifier backed by the background service worker -> local Distil Labs SLM bridge.
 * Falls back to `mockClassifier` if the local bridge is unreachable.
 */
export function createBridgeClassifier(transport: BridgeTransport): Classifier {
  return {
    async checkHealth() {
      try {
        return await transport.health();
      } catch {
        return { online: false };
      }
    },

    async classify(signal) {
      try {
        const response = await transport.classify(signal);
        if (response.ok) return response.verdict;
      } catch {
        // Bridge unreachable: fall back to deterministic mock verdict.
      }
      // Marked, so live mode doesn't blur a real post with the made-up demo reason.
      return { ...(await mockClassifier.classify(signal)), unavailable: true };
    },

    async classifyFrame(signal, frame) {
      if (!transport.classifyFrame) return null;
      try {
        const response = await transport.classifyFrame(signal, frame);
        return response.ok ? response.verdict : null;
      } catch {
        return null;
      }
    },
  };
}

export const bridgeClassifier: Classifier = createBridgeClassifier({
  health: () => browser.runtime.sendMessage({ type: 'slm:health' }) as Promise<SlmHealthResponse>,
  classify: (signal) =>
    browser.runtime.sendMessage({ type: 'slm:classify', signal }) as Promise<SlmClassifyResponse>,
  classifyFrame: (signal, frame) =>
    browser.runtime.sendMessage({ type: 'slm:frame', signal, frame }) as Promise<SlmFrameResponse>,
});
