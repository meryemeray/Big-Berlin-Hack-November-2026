import { renderPostCard } from '../components/post-card.ts';
import { DEMO_POSTS } from '../data/content.ts';
import { h, icon, type IconName } from '../lib/dom.ts';
import type { DetectedPlatform, PlatformOs } from '../lib/platform.ts';
import { GITHUB_REPO_URL, type ReleaseCatalog } from '../lib/releases.ts';

const HERO_PRESETS = [
  { label: 'Crypto scam', postId: 'hero-scam' },
  { label: 'Body image', postId: 'demo-ed' },
  { label: 'Outrage bait', postId: 'demo-politics' },
  { label: 'Safe post', postId: 'demo-benign-recovery' },
] as const;

const OS_ICON: Record<PlatformOs, IconName> = {
  macos: 'apple',
  windows: 'windows',
  linux: 'linux',
};

export interface TopbarController {
  el: HTMLElement;
  setThemeIcon: (theme: 'light' | 'dark') => void;
}

export function createTopbar(onToggleTheme: () => void): TopbarController {
  const themeBtn = h(
    'button',
    {
      type: 'button',
      class: 'icon-btn',
      'aria-label': 'Toggle light or dark theme',
      title: 'Switch theme',
    },
    icon('moon'),
  );
  themeBtn.addEventListener('click', onToggleTheme);

  const el = h(
    'header',
    { class: 'topbar' },
    h(
      'div',
      { class: 'container topbar-inner' },
      h(
        'a',
        { class: 'brand-link', href: '#' },
        h('span', { class: 'logo-tile', 'aria-hidden': 'true' }, icon('sift')),
        h('span', {}, 'Sift'),
        h('span', { class: 'brand-tag' }, 'On-Device'),
      ),
      h(
        'nav',
        { class: 'nav-links', 'aria-label': 'Primary' },
        h('a', { class: 'nav-link', href: '#how-it-works' }, 'How it works'),
        h('a', { class: 'nav-link', href: '#playground' }, 'Live demo'),
        h('a', { class: 'nav-link', href: '#benchmarks' }, 'Benchmarks'),
        h('a', { class: 'nav-link', href: '#macro-index' }, 'Platform Index'),
        h('a', { class: 'nav-link', href: '#download' }, 'Download'),
      ),
      h(
        'div',
        { class: 'nav-actions' },
        themeBtn,
        h(
          'a',
          {
            class: 'icon-btn nav-github',
            href: GITHUB_REPO_URL,
            target: '_blank',
            rel: 'noopener noreferrer',
            'aria-label': 'Open source on GitHub',
            title: 'GitHub Repository',
          },
          icon('github'),
        ),
        h(
          'a',
          { class: 'btn btn-primary btn-sm', href: '#download' },
          icon('download'),
          'Download',
        ),
      ),
    ),
  );

  return {
    el,
    setThemeIcon: (theme) => {
      themeBtn.replaceChildren(icon(theme === 'dark' ? 'sun' : 'moon'));
      themeBtn.setAttribute(
        'aria-label',
        theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme',
      );
    },
  };
}

export interface HeroController {
  el: HTMLElement;
  updateCatalog: (catalog: ReleaseCatalog) => void;
}

export function createHero(
  platform: DetectedPlatform,
  catalog: ReleaseCatalog,
  onSelectDownloadOs: (os: PlatformOs) => void,
): HeroController {
  let selectedPostId: string = HERO_PRESETS[0].postId;
  const revealedSet = new Set<string>();

  const primaryCtaLabel = h('span', {});
  const primaryCta = h(
    'a',
    { class: 'btn btn-primary btn-lg', href: '#download' },
    icon(OS_ICON[platform.os]),
    primaryCtaLabel,
  );
  const metaVersion = h('span', { class: 'tabular' }, '');

  function applyCatalog(next: ReleaseCatalog): void {
    const primaryArtifact = next.desktop[platform.os][0];
    // Always route the hero CTA to the step-by-step #download hub (pre-selecting the visitor's OS)
    // so first-time users see the installer, browser extension zip, and 2-line local bridge guide together.
    primaryCta.setAttribute('href', '#download');
    primaryCta.removeAttribute('target');
    primaryCta.removeAttribute('rel');
    if (primaryArtifact?.live) {
      primaryCtaLabel.textContent = `Get Sift for ${platform.label} (${primaryArtifact.format})`;
      metaVersion.textContent = `${next.appVersion} · ${primaryArtifact.sizeLabel} installer + ${next.modelVersion} (${next.modelSizeLabel}) · macOS · Windows · Linux`;
    } else {
      primaryCtaLabel.textContent = `Get Sift for ${platform.label}`;
      metaVersion.textContent = `${next.appVersion} · Chrome/Firefox .zip + ${next.modelVersion} (${next.modelSizeLabel}) · macOS · Windows · Linux`;
    }
  }

  primaryCta.addEventListener('click', () => {
    onSelectDownloadOs(platform.os);
  });

  applyCatalog(catalog);

  // Interactive hero preview frame
  const postSlot = h('div', {});
  const urlBar = h('span', { class: 'browser-url' }, icon('lock'), 'instagram.com/feed');
  const sampleSwitcher = h('div', { class: 'segmented', role: 'tablist', 'aria-label': 'Sample post' });

  const switcherButtons = HERO_PRESETS.map((preset) => {
    const btn = h(
      'button',
      {
        type: 'button',
        role: 'tab',
        'aria-selected': String(preset.postId === selectedPostId),
      },
      preset.label,
    );
    btn.addEventListener('click', () => {
      selectedPostId = preset.postId;
      renderStage();
    });
    return { preset, btn };
  });
  sampleSwitcher.append(...switcherButtons.map((item) => item.btn));

  function renderStage(): void {
    const post = DEMO_POSTS.find((p) => p.id === selectedPostId) ?? DEMO_POSTS[0];
    urlBar.replaceChildren(
      icon('lock'),
      post.platform === 'Instagram' ? 'instagram.com/feed' : 'linkedin.com/feed',
    );
    for (const item of switcherButtons) {
      item.btn.setAttribute('aria-selected', String(item.preset.postId === selectedPostId));
    }
    const action = post.flag === 'benign' ? 'allow' : 'blur';
    postSlot.replaceChildren(
      renderPostCard({
        post,
        action,
        revealed: revealedSet.has(post.id),
        onToggleReveal: () => {
          if (revealedSet.has(post.id)) revealedSet.delete(post.id);
          else revealedSet.add(post.id);
          renderStage();
        },
      }),
    );
  }

  renderStage();

  const el = h(
    'section',
    { class: 'hero' },
    h(
      'div',
      { class: 'container hero-grid' },
      h(
        'div',
        { class: 'hero-copy' },
        h(
          'div',
          { class: 'eyebrow' },
          h('span', { class: 'eyebrow-dot', 'aria-hidden': 'true' }),
          '100% On-Device · 219 MB Distil Labs SLM · 0 Bytes to Cloud',
        ),
        h(
          'h1',
          { class: 'hero-title' },
          'Nutrition labels ',
          h('span', { class: 'hero-title-muted' }, 'for your social feed.'),
        ),
        h(
          'p',
          { class: 'hero-lead' },
          'Sift scores every Instagram and LinkedIn post from A to E directly on your machine—softly blurring crypto scams, rage bait, and body-image triggers behind frosted glass before they hit you. Works even with Wi-Fi switched off.',
        ),
        h(
          'div',
          { class: 'hero-cta-row' },
          primaryCta,
          h('a', { class: 'btn btn-lg', href: '#playground' }, icon('sparkles'), 'Try live demo'),
        ),
        h(
          'div',
          { class: 'hero-meta' },
          metaVersion,
          h('a', { href: '#download' }, 'All platforms & browser extension →'),
        ),
        h(
          'div',
          { class: 'hero-trust-strip' },
          h('span', { class: 'micro-pill' }, h('strong', {}, '95.1%'), ' Macro-F1 (v7)'),
          h('span', { class: 'micro-pill' }, h('strong', {}, '100%'), ' Safety Recall'),
          h('span', { class: 'micro-pill' }, h('strong', {}, '2FA'), ' Privacy Lock'),
          h('span', { class: 'micro-pill' }, h('strong', {}, '0'), ' Cloud Bytes'),
        ),
      ),
      h(
        'div',
        { class: 'hero-stage' },
        h(
          'div',
          { class: 'browser-frame' },
          h(
            'div',
            { class: 'browser-chrome' },
            h(
              'div',
              { class: 'traffic-lights', 'aria-hidden': 'true' },
              h('span', { class: 'traffic-light' }),
              h('span', { class: 'traffic-light' }),
              h('span', { class: 'traffic-light' }),
            ),
            urlBar,
            h(
              'span',
              { class: 'browser-status' },
              h('span', { class: 'eyebrow-dot', 'aria-hidden': 'true' }),
              'Local 127.0.0.1',
            ),
          ),
          postSlot,
        ),
        h(
          'div',
          { class: 'hero-stage-footer' },
          h('span', {}, 'Move pointer over the glass or switch posts:'),
          sampleSwitcher,
        ),
      ),
    ),
  );

  return { el, updateCatalog: applyCatalog };
}
