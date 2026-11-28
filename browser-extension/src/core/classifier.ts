import type { PostSignal, Verdict } from './types';

export interface Classifier {
  classify(signal: PostSignal): Promise<Verdict>;
}

/**
 * Made-up verdict used for every blocked post and reel until the local SLM bridge
 * (127.0.0.1:8787/classify) is wired in.
 */
export const MOCK_VERDICT: Readonly<Verdict> = Object.freeze({
  action: 'blur',
  flags: Object.freeze(['dark_pattern_urgency']) as Verdict['flags'],
  reason: 'Fake countdown and "only 3 left" scarcity designed to trigger an impulse buy.',
  healthScore: 44,
});

/** Returns the same verdict for every post so the demo looks identical everywhere. */
export const mockClassifier: Classifier = {
  async classify(_signal) {
    return { ...MOCK_VERDICT, flags: [...MOCK_VERDICT.flags] };
  },
};
