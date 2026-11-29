import { BRIDGE_START_COMMAND } from '../../core/bridge-url.ts';
import { ACTION_OPTIONS, type AppAction, PRESET_OPTIONS } from '../../core/categories.ts';
import { sectionHead } from '../components.ts';
import { h } from '../dom.ts';
import { icon } from '../icons.ts';
import { TRY_SECTION_ID } from './model.ts';
import type { Navigate, View } from './view.ts';

/** Anchors other pages link to, e.g. "What do these mean?" next to the categories. */
export const HELP_ANCHORS = {
  actions: 'help-actions',
  glossary: 'help-glossary',
  lock: 'help-lock',
} as const;

const LOCK_HELP: [term: string, meaning: string][] = [
  [
    'App lock',
    'NutriGuard asks for your password and then a code texted to your phone each time it opens, after 15 minutes without use, when the computer sleeps and when you close the window. Your filters and the model stay hidden until then.',
  ],
  [
    'Locked (logged out)',
    'Lock NutriGuard at the bottom of the sidebar logs you out; quitting, sleep and 15 minutes without use do too. Your filters keep working in the browser while it’s locked. Nobody can see or loosen them without your password and a code: the local model hides them, and the extension’s looser switches lock until you unlock.',
  ],
  [
    'Texted code',
    'A one-time code sent with Vonage Verify. It’s the second step: knowing your password isn’t enough on its own.',
  ],
  [
    'Backup codes',
    'Eight one-time codes you get when you set up the lock. Each unlocks NutriGuard once, also without internet. You can make new ones on the App lock page.',
  ],
  [
    'Strict mode',
    'For when you want to stick to your filters. Making a filter looser, turning strict mode off or removing the lock needs a fresh code, even while NutriGuard is open. The browser extension’s switches lock too, and the local model only takes filter changes from this app.',
  ],
  [
    'Where it’s kept',
    'Only on this computer: a scrypt hash of the password (never the password), your phone number and hashed backup codes, in lock.json in NutriGuard’s app data folder. There’s no account.',
  ],
];

const ACTION_HELP: Record<AppAction, string> = {
  allow: 'The post appears as usual.',
  blur: 'The post is covered by frosted glass with the reason and Nutri-Score A–E grade. You can still reveal it.',
  skip: 'The post is taken out of your feed completely. You won’t see it at all.',
};

const GLOSSARY: [term: string, meaning: string][] = [
  [
    'Preset',
    'A ready-made set of filters. If your categories stop matching a preset, it shows Custom.',
  ],
  [
    'Category',
    'A kind of post the model recognizes, like political outrage or scams. You decide what happens to each one.',
  ],
  [
    'Sensitivity',
    'The model rates every match as mild, moderate or severe. High acts on mild cases too, Low only on severe ones.',
  ],
  [
    'Show posts graded',
    'Your Nutri-Score limit. With A–C, posts graded D or E are blurred; with A–E everything is shown and only the categories apply. Posts from people you follow are always shown.',
  ],
  [
    'People you follow',
    'When on, posts from accounts you follow on Instagram and your 1st-degree connections on LinkedIn skip the categories. Ads and suggested posts are always checked.',
  ],
  [
    'Your topics',
    'Words you don’t want to see, like “cat”. They’re found in captions, hashtags (#catsofinstagram), Instagram’s image descriptions and what’s said in Reels, and apply to everyone, people you follow included. Posts with none of these words, like a cat video with only music, aren’t caught yet.',
  ],
  [
    'Nutri-Score (A–E)',
    'A five-letter content grade like on European food labels: A is healthy, E is harmful.',
  ],
  ['Confidence', 'How sure the model is about its answer.'],
  [
    'Bridge',
    'A small server on this computer (127.0.0.1) that runs the model. The app and the browser extension ask it about posts.',
  ],
  [
    'Fast rules',
    'Built-in keyword rules. They need no model, so they always work, but they miss anything subtle.',
  ],
  [
    'Fine-tuned model',
    'LFM2.5-350M v2 (219 MB Q4_K_M), post-trained with Distil Labs to classify harmful posts 100% locally on this computer — paired with local RapidOCR and optional offline speech-to-text.',
  ],
  [
    'Cache',
    'Posts the bridge has already checked are remembered, so seeing them again is instant. Clearing it makes the model look at everything fresh.',
  ],
];

const TROUBLESHOOTING: [question: string, answer: (string | HTMLElement)[]][] = [
  [
    'No text message arrives',
    [
      'Wait a minute, then choose Send a new code. Without internet, choose Use a backup code instead. After a few wrong tries you have to wait a little before the next one.',
    ],
  ],
  [
    '“Texting codes isn’t set up on this computer”',
    [
      'NutriGuard needs Vonage keys to text codes. Copy ',
      h('code', { class: 'code' }, '.env.example'),
      ' to ',
      h('code', { class: 'code' }, '.env.local'),
      ', fill in VONAGE_API_KEY and VONAGE_API_SECRET, and restart the app.',
    ],
  ],
  [
    'I forgot my password',
    [
      'The lock lives only on this computer, so there’s no account to recover. Quit NutriGuard and delete ',
      h('code', { class: 'code' }, 'lock.json'),
      ' from its app data folder to set up a new lock. Your filters stay; strict mode turns off.',
    ],
  ],
  [
    'Local model says “Not reachable”',
    [
      'The bridge isn’t running. From the project folder, run ',
      h('code', { class: 'code' }, BRIDGE_START_COMMAND),
      ', then click Check again.',
    ],
  ],
  [
    'Only Fast rules is listed',
    [
      'The bridge only lists models installed locally in Ollama. Click Download Fine-Tuned LFM2.5-350M v2 (219 MB) on the Local model page, or run ',
      h('code', { class: 'code' }, './scripts/pull-model.sh'),
      ' from the repo root (or ',
      h('code', { class: 'code' }, 'uv run ml/distil-content-guard/serve_local_mps.py'),
      ' for direct PyTorch/Metal LoRA inference).',
    ],
  ],
  [
    'A result says “model offline, used built-in rules”',
    [
      'The selected model isn’t installed in Ollama on this computer, so the bridge used fast rules instead. Install the model, or pick Fast rules on the Local model page.',
    ],
  ],
  [
    '“The model server sent an unexpected response”',
    [
      'Something other than the NutriGuard bridge is answering at that address. Check the address on the Local model page.',
    ],
  ],
];

export function createHelpView(navigate: Navigate): View {
  const steps: [title: string, text: string, target: string, label: string, anchor?: string][] = [
    [
      'Choose your filters',
      'Pick a preset, then change any category you want handled differently.',
      'filters',
      'Content filters',
    ],
    [
      'Connect the model',
      'Start the local bridge and check that Local model shows Connected.',
      'model',
      'Local model',
    ],
    [
      'Try it',
      'Paste a post into Try your filters to see what NutriGuard would do with it.',
      'model',
      'Try your filters',
      TRY_SECTION_ID,
    ],
  ];

  const el = h(
    'section',
    { class: 'page help', 'aria-labelledby': 'page-title' },
    h(
      'p',
      { class: 'page-intro' },
      'NutriGuard keeps your Instagram and LinkedIn feeds healthy. A small model on this computer reads each post, and your filters decide what happens to it. ',
      'Nothing you scroll past leaves this device.',
    ),

    h(
      'section',
      { class: 'section' },
      sectionHead('Getting started'),
      h(
        'ol',
        { class: 'group steps', 'data-glass': true },
        steps.map(([title, text, target, label, anchor], index) => {
          const open = h(
            'button',
            { class: 'button', type: 'button', 'aria-label': `Open ${label}` },
            label,
            icon('chevron'),
          );
          open.addEventListener('click', () => navigate(target, anchor));
          return h(
            'li',
            { class: 'row' },
            h('span', { class: 'step-number', 'aria-hidden': 'true' }, String(index + 1)),
            h(
              'div',
              { class: 'row-text' },
              h('div', { class: 'row-title' }, title),
              h('div', { class: 'row-desc' }, text),
            ),
            open,
          );
        }),
      ),
    ),

    h(
      'section',
      { class: 'section', id: HELP_ANCHORS.actions },
      sectionHead('What happens to a post', 'For every category you choose one of three actions.'),
      h(
        'div',
        { class: 'action-grid' },
        ACTION_OPTIONS.map(({ action, label }) =>
          h(
            'div',
            { class: 'action-card', 'data-glass': true, 'data-action': action },
            postPreview(action),
            h('div', { class: 'action-title' }, label),
            h('p', { class: 'action-text' }, ACTION_HELP[action]),
          ),
        ),
      ),
    ),

    h(
      'section',
      { class: 'section' },
      sectionHead('Presets'),
      h(
        'dl',
        { class: 'group terms', 'data-glass': true },
        PRESET_OPTIONS.map(({ title, description }) => term(title, description)),
        term('Custom', 'Your own mix, shown when your categories don’t match any preset.'),
      ),
    ),

    h(
      'section',
      { class: 'section', id: HELP_ANCHORS.glossary },
      sectionHead('What everything means'),
      h(
        'dl',
        { class: 'group terms', 'data-glass': true },
        GLOSSARY.map(([name, meaning]) => term(name, meaning)),
      ),
    ),

    h(
      'section',
      { class: 'section', id: HELP_ANCHORS.lock },
      sectionHead('App lock and strict mode'),
      h(
        'dl',
        { class: 'group terms', 'data-glass': true },
        LOCK_HELP.map(([name, meaning]) => term(name, meaning)),
      ),
    ),

    h(
      'section',
      { class: 'section' },
      sectionHead('Privacy'),
      h(
        'div',
        { class: 'group', 'data-glass': true },
        h(
          'p',
          { class: 'prose' },
          'Posts, filters and your topics stay on this computer. The model runs locally, and the app only talks to addresses on this device, except Vonage when it texts you a lock code (it gets your phone number, nothing else). Your settings are saved in a file in NutriGuard’s app data folder, and the local model keeps a copy so the browser extension can use them.',
        ),
      ),
    ),

    h(
      'section',
      { class: 'section' },
      sectionHead('Troubleshooting'),
      h(
        'div',
        { class: 'group faq', 'data-glass': true },
        TROUBLESHOOTING.map(([question, answer]) =>
          h(
            'details',
            {},
            h('summary', {}, icon('chevron', 'icon faq-chevron'), question),
            h('p', { class: 'prose' }, ...answer),
          ),
        ),
      ),
    ),
  );

  return { id: 'help', title: 'Help', icon: 'help', el };
}

function term(name: string, meaning: string): HTMLElement {
  return h('div', { class: 'row term' }, h('dt', {}, name), h('dd', {}, meaning));
}

/** A tiny feed post showing what each action looks like. Purely decorative. */
function postPreview(action: AppAction): HTMLElement {
  const post = h(
    'div',
    { class: 'mini-post' },
    h(
      'div',
      { class: 'mini-head' },
      h('span', { class: 'mini-avatar' }),
      h('span', { class: 'mini-line short' }),
    ),
    h('div', { class: 'mini-media' }),
    h('span', { class: 'mini-line' }),
  );
  const preview = h('div', { class: `preview preview-${action}`, 'aria-hidden': 'true' });
  if (action === 'skip') {
    preview.append(h('div', { class: 'mini-gone' }, 'Removed'));
    return preview;
  }
  preview.append(post);
  if (action === 'blur') {
    preview.append(
      h(
        'div',
        { class: 'mini-glass' },
        h('span', { class: 'mini-glass-title' }, 'Content blocked'),
        h('span', { class: 'mini-reveal' }, 'Show anyway'),
      ),
    );
  }
  return preview;
}
