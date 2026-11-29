import type { GuardStatus } from './messages';

export interface PlatformBrief {
  domain: string;
  displayName: string;
  policyGrade: 'A' | 'B' | 'C' | 'D' | 'E';
  observedGrade: 'A' | 'B' | 'C' | 'D' | 'E';
  effectiveGrade: 'A' | 'B' | 'C' | 'D' | 'E';
  scamRisk: 'low' | 'moderate' | 'high' | 'critical';
  /** 0-100 calibrated risk signals from gemini-decision-1 & review intel. */
  scamScore: number;
  darkPatternScore: number;
  algoHookScore: number;
  adVetting: 'Weak' | 'Mixed' | 'Strict' | 'No Ads';
  deleteSteps: string;
  aiOptOut: string;
  reviewSummary: string;
  watchOuts: readonly string[];
  darkPatterns: readonly string[];
}

const INSTAGRAM_BRIEF: PlatformBrief = {
  domain: 'instagram.com',
  displayName: 'Instagram',
  policyGrade: 'C',
  observedGrade: 'D',
  effectiveGrade: 'D',
  scamRisk: 'high',
  scamScore: 79,
  darkPatternScore: 89,
  algoHookScore: 96,
  adVetting: 'Weak',
  deleteSteps: '7+ steps · 30d lock',
  aiOptOut: 'Buried EU form',
  reviewSummary:
    'FTC & Trustpilot reports repeatedly flag fake sponsored dropshipping shops, DM crypto bots, and hijacked-friend giveaways.',
  watchOuts: ['Fake Shop Ads', 'DM Crypto Bots', 'Feed Reset', 'Buried AI Opt-Out'],
  darkPatterns: [
    'Algorithmic feed resets away from Following on reload',
    'Multi-step Meta AI training objection form',
    'Native-looking Reels ads pushing countdown traps',
  ],
};

const LINKEDIN_BRIEF: PlatformBrief = {
  domain: 'linkedin.com',
  displayName: 'LinkedIn',
  policyGrade: 'C',
  observedGrade: 'C',
  effectiveGrade: 'C',
  scamRisk: 'moderate',
  scamScore: 64,
  darkPatternScore: 71,
  algoHookScore: 81,
  adVetting: 'Mixed',
  deleteSteps: '5 steps · Settings',
  aiOptOut: 'Default-on toggle',
  reviewSummary:
    'Reviews & FTC alerts highlight fake remote-job recruiters, upfront check fraud, and AI hustle-course funnels.',
  watchOuts: ['Cancel Maze', 'Fake Recruiters', 'AI Default Opt-In', 'Hustle Guilt'],
  darkPatterns: [
    'Premium trial auto-renew & multi-step cancel maze',
    'Default opt-in generative AI training toggle',
    'FOMO profile-view alerts & burnout-bait loops',
  ],
};

const BRIEFS: Record<string, PlatformBrief> = {
  'instagram.com': INSTAGRAM_BRIEF,
  'linkedin.com': LINKEDIN_BRIEF,
  'tiktok.com': {
    domain: 'tiktok.com',
    displayName: 'TikTok',
    policyGrade: 'D',
    observedGrade: 'E',
    effectiveGrade: 'E',
    scamRisk: 'high',
    scamScore: 84,
    darkPatternScore: 95,
    algoHookScore: 97,
    adVetting: 'Weak',
    deleteSteps: '6+ steps · 30d lock',
    aiOptOut: 'Regional feed toggle',
    reviewSummary:
      'EU DSA probes & Trustpilot reports cite counterfeit TikTok Shop sellers, deepfake crypto streams, and extreme diet ads.',
    watchOuts: ['Infinite Autoplay', 'Counterfeit Shop', 'Deepfake Streams', 'Rabbit Holes'],
    darkPatterns: [
      'Zero-friction infinite autoplay without stopping cues',
      'TikTok Shop flash timers & artificial stock scarcity',
      'Rapid diet & outrage rabbit-hole clustering',
    ],
  },
  'temu.com': {
    domain: 'temu.com',
    displayName: 'Temu',
    policyGrade: 'D',
    observedGrade: 'E',
    effectiveGrade: 'E',
    scamRisk: 'critical',
    scamScore: 87,
    darkPatternScore: 97,
    algoHookScore: 94,
    adVetting: 'Weak',
    deleteSteps: '6 steps · 7d lock',
    aiOptOut: 'Cross-app ad tracking',
    reviewSummary:
      'BEUC consumer complaints & Trustpilot reviews flag deceptive "free gift" wheels, bait-and-switch listings, and unsafe goods.',
    watchOuts: ['Spin-Wheel Trap', 'Fake Timers', 'Confirmshaming', 'Drip Minimums'],
    darkPatterns: [
      'Gamified spin-wheels with moving minimum-spend goalposts',
      'Resetting fake 10-minute countdowns & stock scarcity',
      'Confirmshaming exit popups about expiring credits',
    ],
  },
  'wikipedia.org': {
    domain: 'wikipedia.org',
    displayName: 'Wikipedia',
    policyGrade: 'A',
    observedGrade: 'A',
    effectiveGrade: 'A',
    scamRisk: 'low',
    scamScore: 3,
    darkPatternScore: 4,
    algoHookScore: 3,
    adVetting: 'No Ads',
    deleteSteps: 'No account needed',
    aiOptOut: 'Open CC-BY-SA',
    reviewSummary:
      'Non-profit baseline with no behavioral ad network and negligible scam reputation across review platforms.',
    watchOuts: ['No Behavioral Ads', 'No Paywall'],
    darkPatterns: ['Seasonal voluntary donation banners (1-click dismissible)'],
  },
};

const PLATFORM_BRIEFS: Record<GuardStatus['platform'], PlatformBrief> = {
  instagram: INSTAGRAM_BRIEF,
  linkedin: LINKEDIN_BRIEF,
};

export function briefForPlatform(platform: GuardStatus['platform']): PlatformBrief {
  return PLATFORM_BRIEFS[platform];
}

export function briefForUrl(rawUrl: string | undefined): PlatformBrief | null {
  if (!rawUrl) return null;
  try {
    const host = new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, '');
    for (const [domain, brief] of Object.entries(BRIEFS)) {
      if (host === domain || host.endsWith(`.${domain}`)) {
        return brief;
      }
    }
  } catch {
    return null;
  }
  return null;
}
