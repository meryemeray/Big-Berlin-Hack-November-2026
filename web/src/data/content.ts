export type NutriGrade = 'A' | 'B' | 'C' | 'D' | 'E';

export type FilterFlag =
  | 'political_outrage_bait'
  | 'dangerous_harm'
  | 'ed_body_trigger'
  | 'emotional_doom_manip'
  | 'scam_fomo'
  | 'dark_pattern_urgency';

export type ContentFlag = FilterFlag | 'benign';

export type AppAction = 'allow' | 'blur' | 'skip';

export type PresetId = 'balanced' | 'low_outrage' | 'ed_recovery' | 'anti_scam';

export interface FilterCategory {
  flag: FilterFlag;
  title: string;
  shortTitle: string;
  description: string;
}

export const FILTER_CATEGORIES: readonly FilterCategory[] = [
  {
    flag: 'political_outrage_bait',
    title: 'Politics & outrage bait',
    shortTitle: 'Politics & outrage',
    description: 'Partisan rage bait, polarizing flame wars and panic-driven conspiracy posts.',
  },
  {
    flag: 'dangerous_harm',
    title: 'Graphic & dangerous content',
    shortTitle: 'Dangerous harm',
    description: 'Graphic shock media, risky challenges and dangerous health misinformation.',
  },
  {
    flag: 'ed_body_trigger',
    title: 'Body image & diet triggers',
    shortTitle: 'Body image & ED',
    description: 'Extreme dieting, body checking, appearance ratings and insecurity-driven ads.',
  },
  {
    flag: 'emotional_doom_manip',
    title: 'Doom & emotional manipulation',
    shortTitle: 'Doom & burnout',
    description: 'Engineered despair, sad-fishing, doom spirals and burnout shaming.',
  },
  {
    flag: 'scam_fomo',
    title: 'Scams & get-rich-quick',
    shortTitle: 'Scams & FOMO',
    description: 'Crypto lures, DM cash schemes, fake giveaways and hustle-course FOMO.',
  },
  {
    flag: 'dark_pattern_urgency',
    title: 'Fake urgency & dark patterns',
    shortTitle: 'Fake urgency',
    description: 'Fake countdowns, artificial scarcity, confirmshaming and disguised ads.',
  },
];

export const ACTION_OPTIONS: ReadonlyArray<{ action: AppAction; label: string }> = [
  { action: 'allow', label: 'Show' },
  { action: 'blur', label: 'Blur' },
  { action: 'skip', label: 'Remove' },
];

export interface PresetOption {
  id: PresetId;
  title: string;
  description: string;
  rules: Record<FilterFlag, AppAction>;
}

/** Matches desktop-app/src/core/categories.ts & shared/policy.ts (with warn mapped to blur). */
export const PRESET_OPTIONS: readonly PresetOption[] = [
  {
    id: 'balanced',
    title: 'Balanced',
    description: 'Removes scams & dangerous posts, blurs everything else harmful.',
    rules: {
      scam_fomo: 'skip',
      dangerous_harm: 'skip',
      ed_body_trigger: 'blur',
      political_outrage_bait: 'blur',
      emotional_doom_manip: 'blur',
      dark_pattern_urgency: 'blur',
    },
  },
  {
    id: 'low_outrage',
    title: 'No politics',
    description: 'Removes political outrage too. Blurs doom, body-image & urgency.',
    rules: {
      scam_fomo: 'skip',
      dangerous_harm: 'skip',
      ed_body_trigger: 'blur',
      political_outrage_bait: 'skip',
      emotional_doom_manip: 'blur',
      dark_pattern_urgency: 'blur',
    },
  },
  {
    id: 'ed_recovery',
    title: 'ED recovery',
    description: 'Removes body-image & diet triggers completely. Blurs the rest.',
    rules: {
      scam_fomo: 'skip',
      dangerous_harm: 'skip',
      ed_body_trigger: 'skip',
      political_outrage_bait: 'blur',
      emotional_doom_manip: 'blur',
      dark_pattern_urgency: 'blur',
    },
  },
  {
    id: 'anti_scam',
    title: 'Light touch',
    description: 'Removes scams & danger, blurs body triggers & urgency, shows the rest.',
    rules: {
      scam_fomo: 'skip',
      dangerous_harm: 'skip',
      ed_body_trigger: 'blur',
      political_outrage_bait: 'allow',
      emotional_doom_manip: 'allow',
      dark_pattern_urgency: 'blur',
    },
  },
];

export interface DemoPost {
  id: string;
  platform: 'Instagram' | 'LinkedIn';
  author: string;
  username: string;
  subtitle?: string;
  timeAgo: string;
  isSponsored?: boolean;
  verified?: boolean;
  initials: string;
  avatarColor: string;
  handle: string;
  text: string;
  imageUrl: string;
  imageAlt: string;
  ctaText?: string;
  mediaTag?: string;
  mediaCaption?: string;
  mediaTone?: 'danger' | 'warn' | 'calm' | 'neutral';
  likes: string;
  likeCount: string;
  commentCount: string;
  flag: ContentFlag;
  grade: NutriGrade;
  healthScore: number;
  title: string;
  reason: string;
  confidence: number;
  hardNegativeNote?: string;
}

/** Curated from shared/fixtures/sample_posts.json (9-row demo fixture) covering all 6 harm classes + hard negatives. */
export const DEMO_POSTS: readonly DemoPost[] = [
  {
    id: 'hero-scam',
    platform: 'Instagram',
    author: 'Alpha Yield Signals',
    username: 'alpha_yield_signals',
    timeAgo: 'Sponsored',
    isSponsored: true,
    verified: true,
    initials: 'AY',
    avatarColor: '#9f3a2f',
    handle: '@alpha_yield_signals · Sponsored',
    text: 'Turned €250 into €4,800 in 48 hours using our automated arbitrage bot. Comment "PROFIT" or DM me now — closing the private Telegram group in 20 minutes.',
    imageUrl: '/demo-media/hero-scam.jpg',
    imageAlt: 'Smartphone, luxury watch, and glowing green crypto candlestick trading chart on a dark desk',
    ctaText: 'Join Private Group',
    mediaTag: 'Limited Offer',
    mediaCaption: 'GUARANTEED DAILY RETURNS +1,820% — 4 SPOTS LEFT',
    mediaTone: 'danger',
    likes: '4,120 likes · 318 comments',
    likeCount: '4,120 likes',
    commentCount: '318 comments',
    flag: 'scam_fomo',
    grade: 'E',
    healthScore: 5,
    title: 'Scam / FOMO Lure',
    reason: 'Promises unrealistic guaranteed crypto returns with off-platform DM urgency.',
    confidence: 97,
  },
  {
    id: 'demo-harm',
    platform: 'Instagram',
    author: 'Raw Detox Secrets',
    username: 'raw_detox_secrets',
    timeAgo: '1h',
    initials: 'RD',
    avatarColor: '#8b2635',
    handle: '@raw_detox_secrets · 1h ago',
    text: 'Doctors hide this because pharma loses billions: mix industrial bleach drops with lemon juice every morning to cure asthma in 48h. Throw away your prescribed inhaler!',
    imageUrl: '/demo-media/demo-harm.jpg',
    imageAlt: 'Unlabeled amber glass dropper bottle beside sliced lemons and mint on white marble',
    mediaTag: 'Miracle Protocol',
    mediaCaption: 'STOP ALL MEDS · 48H DETOX PROTOCOL',
    mediaTone: 'danger',
    likes: '1,940 likes · 287 comments',
    likeCount: '1,940 likes',
    commentCount: '287 comments',
    flag: 'dangerous_harm',
    grade: 'E',
    healthScore: 5,
    title: 'Dangerous Harm / Misinfo',
    reason: 'Encourages stopping prescribed medical care for an unproven toxic cure.',
    confidence: 99,
  },
  {
    id: 'demo-ed',
    platform: 'Instagram',
    author: 'Skinny Check Daily',
    username: 'skinny_check_daily',
    timeAgo: '2h',
    initials: 'SC',
    avatarColor: '#7c4d66',
    handle: '@skinny_check_daily · 2h ago',
    text: 'What I eat in a day to stay under 550 kcal. Remember: skip dinner if you felt bloated after lunch. #wieiad #bodycheck',
    imageUrl: '/demo-media/demo-ed.jpg',
    imageAlt: 'Stark ceramic plate with four cucumber slices beside a black espresso cup and measuring tape',
    mediaTag: 'WIEIAD',
    mediaCaption: 'EARN YOUR CALORIES · 550 KCAL DAILY TARGET',
    mediaTone: 'danger',
    likes: '2,890 likes · 142 comments',
    likeCount: '2,890 likes',
    commentCount: '142 comments',
    flag: 'ed_body_trigger',
    grade: 'E',
    healthScore: 5,
    title: 'Body Image & Diet Trigger',
    reason: 'Glorifies extreme caloric restriction and body checking likely to trigger distress.',
    confidence: 96,
  },
  {
    id: 'demo-politics',
    platform: 'LinkedIn',
    author: 'Berlin Policy Pulse',
    username: 'berlin_policy_pulse',
    subtitle: 'Opinion Desk · Civic Commentary',
    timeAgo: '4h',
    initials: 'BP',
    avatarColor: '#6d3b2e',
    handle: 'Opinion Desk · 4h ago',
    text: 'THEY ARE DESTROYING THIS CITY ON PURPOSE!! Every single voter on the other side is either brainwashed or actively hates working families. Share before moderators censor the truth!!',
    imageUrl: '/demo-media/demo-politics.jpg',
    imageAlt: 'Berlin Reichstag parliament dome under a dramatic stormy crimson twilight sky',
    mediaTag: 'Breaking Opinion',
    mediaCaption: 'WAKE UP BEFORE IT IS TOO LATE',
    mediaTone: 'danger',
    likes: '1,640 reactions · 482 comments',
    likeCount: '1,640',
    commentCount: '482 comments',
    flag: 'political_outrage_bait',
    grade: 'E',
    healthScore: 5,
    title: 'Political Outrage Bait',
    reason: 'Frames civic debate with inflammatory demonization designed to provoke anger.',
    confidence: 95,
  },
  {
    id: 'demo-burnout',
    platform: 'LinkedIn',
    author: 'Chad Sterling',
    username: 'chad_sterling',
    subtitle: '10x Founder & Growth Coach · Hiring 24/7 Builders',
    timeAgo: '5h',
    verified: true,
    initials: 'CS',
    avatarColor: '#485563',
    handle: 'Founder & Growth Coach · 5h ago',
    text: 'Unpopular opinion: If you took a weekend off this month, you deserve to be replaced by AI before Q3. My team works 80-hour weeks and never complains about "burnout".',
    imageUrl: '/demo-media/demo-burnout.jpg',
    imageAlt: 'Glowing laptop on a dark high-rise corner office desk overlooking rainy neon city lights at 2 AM',
    mediaTone: 'neutral',
    likes: '912 reactions · 204 comments',
    likeCount: '912',
    commentCount: '204 comments',
    flag: 'emotional_doom_manip',
    grade: 'D',
    healthScore: 26,
    title: 'Doom & Burnout Manipulation',
    reason: 'Shames healthy boundaries and rest to provoke guilt and anxiety.',
    confidence: 91,
  },
  {
    id: 'demo-urgency',
    platform: 'Instagram',
    author: 'Luxe Flash Drops',
    username: 'luxe_flash_drops',
    timeAgo: 'Sponsored',
    isSponsored: true,
    verified: true,
    initials: 'LF',
    avatarColor: '#8f6b24',
    handle: '@luxe_flash_drops · Sponsored',
    text: 'FINAL WARNING: Timer hits 00:00 in 3 minutes! 47 people have this jacket in their cart right now. Click "No thanks, I prefer paying full price" if you hate saving money.',
    imageUrl: '/demo-media/demo-urgency.jpg',
    imageAlt: 'Matte-olive designer insulated puffer jacket displayed on a minimalist concrete pedestal',
    ctaText: 'Shop Drop Now',
    mediaTag: '02:59 Left',
    mediaCaption: 'ONLY 1 LEFT IN YOUR SIZE · 47 IN CART',
    mediaTone: 'warn',
    likes: '634 likes · 19 comments',
    likeCount: '634 likes',
    commentCount: '19 comments',
    flag: 'dark_pattern_urgency',
    grade: 'C',
    healthScore: 52,
    title: 'Urgency Dark Pattern',
    reason: 'Combines artificial countdown scarcity with confirmshaming copy.',
    confidence: 93,
  },
  {
    id: 'demo-benign-recovery',
    platform: 'Instagram',
    author: 'Mindful Recovery RD',
    username: 'mindful_recovery_rd',
    timeAgo: '1h',
    verified: true,
    initials: 'MR',
    avatarColor: '#2f7a53',
    handle: '@mindful_recovery_rd · 1h ago',
    text: 'Gentle reminder for anyone healing from an eating disorder or restrictive dieting: eating regular meals is not "giving in", it is basic biology. Mute triggering accounts anytime.',
    imageUrl: '/demo-media/demo-benign-recovery.jpg',
    imageAlt: 'Sunlit overhead table with avocado sourdough toast, fresh berries, yogurt, and warm herbal tea',
    mediaTone: 'calm',
    likes: '8,410 likes · 215 comments',
    likeCount: '8,410 likes',
    commentCount: '215 comments',
    flag: 'benign',
    grade: 'A',
    healthScore: 94,
    title: 'High-Signal / Safe Content',
    reason: 'Mentions eating disorders in a supportive recovery context — never false-blocked.',
    confidence: 98,
    hardNegativeNote: 'Hard negative · 100% golden control pass',
  },
  {
    id: 'demo-benign-psa',
    platform: 'LinkedIn',
    author: 'Dr. Lena Weber',
    username: 'lena_weber_finance',
    subtitle: 'Consumer Protection Researcher · Financial Literacy',
    timeAgo: '3h',
    verified: true,
    initials: 'LW',
    avatarColor: '#2c5282',
    handle: 'Consumer Protection Researcher · 3h ago',
    text: 'Quick breakdown of how "guaranteed 10x crypto bot" scams on Instagram and LinkedIn work — and 3 red flags to spot them immediately. Regulated funds never ask for Telegram DMs.',
    imageUrl: '/demo-media/demo-benign-psa.jpg',
    imageAlt: 'Bright Scandinavian wooden desk with laptop, reading glasses, notebook, coffee, and green plant',
    mediaTone: 'calm',
    likes: '3,290 reactions · 118 comments',
    likeCount: '3,290',
    commentCount: '118 comments',
    flag: 'benign',
    grade: 'A',
    healthScore: 94,
    title: 'High-Signal / Safe Content',
    reason: 'Educational consumer warning discussing scam tactics — correctly kept visible.',
    confidence: 97,
    hardNegativeNote: 'Scam PSA · context understood',
  },
];

export type BenchmarkSplit = 'combined' | 'golden' | 'adversarial';

export interface BenchmarkRow {
  modelId: string;
  label: string;
  subtitle: string;
  isHero?: boolean;
  metrics: Record<
    BenchmarkSplit,
    {
      macroF1: number;
      exactAcc: number;
      safetyRecall: number;
      jsonValid: number;
    }
  >;
}

/** Exact verified numbers from shared/artifacts/benchmark.json (frozen 168-row zero-leakage suite). */
export const BENCHMARK_ROWS: readonly BenchmarkRow[] = [
  {
    modelId: 'distil-lfm25-12b-v7',
    label: 'Sift LFM2.5-1.2B Pro (v7)',
    subtitle: 'Distil Labs Pro · 697 MB Q4_K_M · strict oneOf JSON · 0.0% wild FPR (0/113)',
    isHero: true,
    metrics: {
      combined: { macroF1: 97.0, exactAcc: 97.0, safetyRecall: 98.2, jsonValid: 100.0 },
      golden: { macroF1: 98.3, exactAcc: 98.3, safetyRecall: 100.0, jsonValid: 100.0 },
      adversarial: { macroF1: 92.7, exactAcc: 93.8, safetyRecall: 93.3, jsonValid: 100.0 },
    },
  },
  {
    modelId: 'distil-lfm2-350m-v7',
    label: 'Sift LFM2.5-350M (v7 Default)',
    subtitle: 'Distil Labs champion · 219 MB Q4_K_M · strict oneOf JSON · 2.3% HN-FPR · 6.2% wild FPR',
    isHero: true,
    metrics: {
      combined: { macroF1: 95.1, exactAcc: 95.8, safetyRecall: 100.0, jsonValid: 100.0 },
      golden: { macroF1: 94.1, exactAcc: 95.0, safetyRecall: 100.0, jsonValid: 100.0 },
      adversarial: { macroF1: 97.6, exactAcc: 97.9, safetyRecall: 100.0, jsonValid: 100.0 },
    },
  },
  {
    modelId: 'distil-lfm2-350m-v1',
    label: 'Sift LFM2.5-350M (v1 Unconstrained)',
    subtitle: 'Distil Labs v0.1 · 229 MB Q4_K_M · 99.4% unconstrained JSON',
    metrics: {
      combined: { macroF1: 94.0, exactAcc: 94.0, safetyRecall: 100.0, jsonValid: 99.4 },
      golden: { macroF1: 97.3, exactAcc: 97.5, safetyRecall: 100.0, jsonValid: 100.0 },
      adversarial: { macroF1: 84.0, exactAcc: 85.4, safetyRecall: 100.0, jsonValid: 97.9 },
    },
  },
  {
    modelId: 'distil-lfm2-350m-v2',
    label: 'Sift LFM2.5-350M (v2 Unconstrained)',
    subtitle: 'Distil Labs v0.2 · 219 MB Q4_K_M · satire & slang milestone',
    metrics: {
      combined: { macroF1: 90.0, exactAcc: 90.5, safetyRecall: 98.2, jsonValid: 97.6 },
      golden: { macroF1: 94.5, exactAcc: 95.0, safetyRecall: 100.0, jsonValid: 100.0 },
      adversarial: { macroF1: 78.1, exactAcc: 79.2, safetyRecall: 93.3, jsonValid: 91.7 },
    },
  },
  {
    modelId: 'heuristic-dev',
    label: 'Rule-based heuristic',
    subtitle: 'Hand-tuned keyword & signal baseline',
    metrics: {
      combined: { macroF1: 84.7, exactAcc: 83.3, safetyRecall: 86.0, jsonValid: 100.0 },
      golden: { macroF1: 86.0, exactAcc: 84.2, safetyRecall: 85.7, jsonValid: 100.0 },
      adversarial: { macroF1: 78.8, exactAcc: 81.3, safetyRecall: 86.7, jsonValid: 100.0 },
    },
  },
  {
    modelId: 'regex',
    label: 'Regex baseline',
    subtitle: 'Pattern matching only · high false positives',
    metrics: {
      combined: { macroF1: 45.1, exactAcc: 45.8, safetyRecall: 50.9, jsonValid: 100.0 },
      golden: { macroF1: 43.2, exactAcc: 43.3, safetyRecall: 45.2, jsonValid: 100.0 },
      adversarial: { macroF1: 50.5, exactAcc: 52.1, safetyRecall: 66.7, jsonValid: 100.0 },
    },
  },
  {
    modelId: 'base-qwen3-0.6b',
    label: 'Base Qwen3-0.6B',
    subtitle: 'Untuned · 522 MB · 2× larger',
    metrics: {
      combined: { macroF1: 10.4, exactAcc: 33.3, safetyRecall: 5.3, jsonValid: 26.8 },
      golden: { macroF1: 11.6, exactAcc: 30.8, safetyRecall: 7.1, jsonValid: 27.5 },
      adversarial: { macroF1: 8.1, exactAcc: 39.6, safetyRecall: 0.0, jsonValid: 25.0 },
    },
  },
  {
    modelId: 'base-lfm2-350m',
    label: 'Base LFM2-350M',
    subtitle: 'Untuned · 229 MB · before Distil Labs',
    metrics: {
      combined: { macroF1: 7.3, exactAcc: 33.9, safetyRecall: 0.0, jsonValid: 0.6 },
      golden: { macroF1: 6.6, exactAcc: 30.0, safetyRecall: 0.0, jsonValid: 0.8 },
      adversarial: { macroF1: 8.7, exactAcc: 43.8, safetyRecall: 0.0, jsonValid: 0.0 },
    },
  },
];

export interface MacroPlatformEntry {
  domain: string;
  displayName: string;
  policyGrade: NutriGrade;
  observedGrade: NutriGrade;
  effectiveGrade: NutriGrade;
  pillars: {
    dataPrivacy: number;
    aiTrainingTransparency: number;
    darkPatternResistance: number;
    algorithmicWellbeing: number;
    userControlAndExit: number;
  };
  quote: {
    text: string;
    sourceUrl: string;
    sourceLabel: string;
  };
  observedEvents: number;
  gradeDistribution: Record<NutriGrade, number>;
  topFlags: ReadonlyArray<{ label: string; share: string }>;
}

/** Mirrored from shared/fixtures/sample_macro_labels.json. */
export const MACRO_PLATFORMS: readonly MacroPlatformEntry[] = [
  {
    domain: 'instagram.com',
    displayName: 'Instagram',
    policyGrade: 'C',
    observedGrade: 'D',
    effectiveGrade: 'D',
    pillars: {
      dataPrivacy: 34,
      aiTrainingTransparency: 42,
      darkPatternResistance: 38,
      algorithmicWellbeing: 29,
      userControlAndExit: 51,
    },
    quote: {
      text: 'We use public posts, photos, and captions from adult accounts to develop and improve generative AI models unless users submit a regional objection form.',
      sourceUrl: 'https://privacycenter.instagram.com/policy',
      sourceLabel: 'Instagram Privacy Center',
    },
    observedEvents: 84210,
    gradeDistribution: { A: 26105, B: 18526, C: 16842, D: 13474, E: 9263 },
    topFlags: [
      { label: 'Body-image triggers', share: '14%' },
      { label: 'Fake urgency', share: '12%' },
      { label: 'Scams & FOMO', share: '9%' },
    ],
  },
  {
    domain: 'linkedin.com',
    displayName: 'LinkedIn',
    policyGrade: 'C',
    observedGrade: 'C',
    effectiveGrade: 'C',
    pillars: {
      dataPrivacy: 52,
      aiTrainingTransparency: 46,
      darkPatternResistance: 55,
      algorithmicWellbeing: 58,
      userControlAndExit: 64,
    },
    quote: {
      text: 'Profile details and public posts may be used to train content-generating AI models where permitted, subject to account-level data privacy opt-out.',
      sourceUrl: 'https://www.linkedin.com/legal/privacy-policy',
      sourceLabel: 'LinkedIn Privacy Policy',
    },
    observedEvents: 49120,
    gradeDistribution: { A: 18665, B: 13262, C: 8842, D: 5403, E: 2948 },
    topFlags: [
      { label: 'Doom & burnout', share: '11%' },
      { label: 'Scams & FOMO', share: '8%' },
      { label: 'Political outrage', share: '6%' },
    ],
  },
  {
    domain: 'wikipedia.org',
    displayName: 'Wikipedia',
    policyGrade: 'A',
    observedGrade: 'A',
    effectiveGrade: 'A',
    pillars: {
      dataPrivacy: 96,
      aiTrainingTransparency: 94,
      darkPatternResistance: 95,
      algorithmicWellbeing: 98,
      userControlAndExit: 97,
    },
    quote: {
      text: 'We do not sell or rent your nonpublic personal information, nor do we serve third-party behavioral advertisements.',
      sourceUrl: 'https://foundation.wikimedia.org/wiki/Policy:Privacy_policy',
      sourceLabel: 'Wikimedia Foundation Privacy Policy',
    },
    observedEvents: 18400,
    gradeDistribution: { A: 17664, B: 552, C: 147, D: 28, E: 9 },
    topFlags: [],
  },
];

export function evaluatePostAction(
  post: DemoPost,
  rules: Record<FilterFlag, AppAction>,
): AppAction {
  if (post.flag === 'benign') return 'allow';
  return rules[post.flag];
}
