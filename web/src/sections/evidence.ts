import { BENCHMARK_ROWS, type BenchmarkSplit } from '../data/content.ts';
import { h, icon } from '../lib/dom.ts';
import { GITHUB_RELEASES_URL, GITHUB_REPO_URL } from '../lib/releases.ts';

export function createHowItWorksSection(): HTMLElement {
  const steps = [
    {
      num: '01',
      title: 'Reads feed semantics locally',
      desc: 'The Manifest V3 extension observes Instagram posts, Reels, and LinkedIn cards right in your browser—extracting captions, alt text, and OCR locally with zero scraping APIs or account tokens.',
      foot: 'Chrome · Brave · Arc · Edge · Firefox',
    },
    {
      num: '02',
      title: 'Scores offline with a 219 MB SLM',
      desc: 'A Distil Labs post-trained LFM2.5-350M v7 model runs strictly on 127.0.0.1 and outputs a compact 14-token Nutri-Score perception JSON. Turn Wi-Fi off completely—protection never pauses.',
      foot: '0 bytes sent to cloud · 100% strict JSON (v7) · 99.4% unconstrained (v1)',
    },
    {
      num: '03',
      title: 'Enforces your Digital Diet + 2FA Lock',
      desc: 'Your desktop presets, Nutri-Score A–E floor, People I Follow toggle, and Custom Topics re-apply in <0.1 ms—optionally protected by password + Vonage SMS 2FA and Logged-Out Privacy Mode so sensitive filters stay hidden.',
      foot: 'Zero innerHTML · 2FA privacy lock · SPA-safe',
    },
  ];

  return h(
    'section',
    { class: 'section section-divider', id: 'how-it-works' },
    h(
      'div',
      { class: 'container' },
      h(
        'div',
        { class: 'section-head' },
        h('span', { class: 'eyebrow' }, 'Privacy-First Architecture'),
        h('h2', { class: 'section-title' }, 'Private by physics, not by pinky promise.'),
        h(
          'p',
          { class: 'section-lead' },
          'Sending your private social feed and mental-health triggers to a cloud LLM defeats the point. Distilling the classifier down to 350M parameters lets the entire pipeline stay inside your own laptop.',
        ),
      ),
      h(
        'div',
        { class: 'steps-grid' },
        steps.map((step) =>
          h(
            'div',
            { class: 'card step-card', 'data-glass': true },
            h('span', { class: 'step-num mono' }, step.num),
            h('h3', { class: 'step-title' }, step.title),
            h('p', { class: 'step-desc' }, step.desc),
            h('div', { class: 'step-footnote mono' }, step.foot),
          ),
        ),
      ),
    ),
  );
}

export function createBenchmarksSection(): HTMLElement {
  let split: BenchmarkSplit = 'combined';

  const splitOptions: ReadonlyArray<{ id: BenchmarkSplit; label: string }> = [
    { id: 'combined', label: 'Combined (168)' },
    { id: 'golden', label: 'Golden (120)' },
    { id: 'adversarial', label: 'Adversarial (48)' },
  ];

  const rowsSlot = h('div', { class: 'bench-rows' });
  const splitGroup = h('div', { class: 'segmented', role: 'tablist', 'aria-label': 'Benchmark split' });

  const splitButtons = splitOptions.map((opt) => {
    const btn = h(
      'button',
      {
        type: 'button',
        role: 'tab',
        'aria-selected': String(opt.id === split),
      },
      opt.label,
    );
    btn.addEventListener('click', () => {
      split = opt.id;
      renderRows();
    });
    return { id: opt.id, btn };
  });
  splitGroup.append(...splitButtons.map((b) => b.btn));

  function renderRows(): void {
    for (const item of splitButtons) {
      item.btn.setAttribute('aria-selected', String(item.id === split));
    }

    rowsSlot.replaceChildren(
      ...BENCHMARK_ROWS.map((row) => {
        const m = row.metrics[split];
        const fill = h('div', { class: 'bench-fill' });
        fill.style.width = `${Math.max(2, m.macroF1)}%`;

        return h(
          'div',
          { class: `bench-row${row.isHero ? ' is-hero' : ''}` },
          h(
            'div',
            {},
            h(
              'div',
              { class: 'bench-model-name' },
              row.label,
              row.isHero ? h('span', { class: 'badge-soft badge-live' }, 'Distil Labs') : false,
            ),
            h('div', { class: 'bench-model-sub' }, row.subtitle),
          ),
          h(
            'div',
            { class: 'bench-bar-wrap' },
            h('div', { class: 'bench-track' }, fill),
            h('span', { class: 'bench-pct tabular' }, `${m.macroF1.toFixed(1)}%`),
          ),
          h(
            'div',
            { class: 'bench-metrics tabular' },
            h('span', {}, 'Recall ', h('strong', {}, `${m.safetyRecall.toFixed(0)}%`)),
            h('span', {}, 'JSON ', h('strong', {}, `${m.jsonValid.toFixed(1)}%`)),
          ),
        );
      }),
    );
  }

  renderRows();

  return h(
    'section',
    { class: 'section section-divider', id: 'benchmarks' },
    h(
      'div',
      { class: 'container' },
      h(
        'div',
        { class: 'section-head' },
        h('span', { class: 'eyebrow' }, 'Verified Offline Evaluation'),
        h('h2', { class: 'section-title' }, 'Small enough to ship. Sharp enough to trust.'),
        h(
          'p',
          { class: 'section-lead' },
          'Measured locally offline on an entry-level 2 GB laptop GPU across 168 zero-leakage golden & adversarial posts plus 186 real Chrome feed posts (v0.1/v0.2 unconstrained; v0.7 strict oneOf schema).',
        ),
      ),
      h(
        'div',
        { class: 'kpi-grid' },
        h(
          'div',
          { class: 'card kpi-card', 'data-glass': true },
          h('div', { class: 'kpi-value tabular' }, '95.1%'),
          h('div', { class: 'kpi-label' }, 'Macro-F1 Score (v7)'),
          h('div', { class: 'kpi-sub' }, '+87.8 pts over untuned Base LFM2-350M (1.2B Pro: 97.0%)'),
        ),
        h(
          'div',
          { class: 'card kpi-card', 'data-glass': true },
          h('div', { class: 'kpi-value tabular' }, '100%'),
          h('div', { class: 'kpi-label' }, 'Safety Recall (v7 350M)'),
          h('div', { class: 'kpi-sub' }, 'Zero missed severe harms · 2.3% HN-FPR (1.2B Pro: 0.0% wild FPR)'),
        ),
        h(
          'div',
          { class: 'card kpi-card', 'data-glass': true },
          h('div', { class: 'kpi-value tabular' }, '100%'),
          h('div', { class: 'kpi-label' }, 'Strict oneOf JSON (v7)'),
          h('div', { class: 'kpi-sub' }, '99.4% unconstrained JSON on v1 · 0% think leaks'),
        ),
        h(
          'div',
          { class: 'card kpi-card', 'data-glass': true },
          h('div', { class: 'kpi-value tabular' }, '219 MB'),
          h('div', { class: 'kpi-label' }, 'Active v7 Q4_K_M GGUF'),
          h('div', { class: 'kpi-sub' }, '6.2% wild FPR (0% Passes 5–7) · 38× faster media via 477 ms RapidOCR'),
        ),
      ),
      h(
        'div',
        { class: 'card bench-panel', 'data-glass': true },
        h(
          'div',
          { class: 'bench-toolbar' },
          h(
            'div',
            {},
            h('h3', { class: 'panel-title' }, 'Macro-F1 comparison by evaluation split'),
            h(
              'p',
              { class: 'panel-sub' },
              'Source: shared/artifacts/benchmark.json · 0 shared authors · 0 n-gram leakage.',
            ),
          ),
          splitGroup,
        ),
        rowsSlot,
        h(
          'div',
          { class: 'adversarial-strip' },
          h('span', { class: 'micro-pill' }, h('strong', {}, '100%'), ' Prompt-injection resistance'),
          h('span', { class: 'micro-pill' }, h('strong', {}, '100%'), ' German & Denglish posts'),
          h('span', { class: 'micro-pill' }, h('strong', {}, '100%'), ' Image-alt-only memes'),
          h('span', { class: 'micro-pill' }, h('strong', {}, '0%'), ' Portrait appearance bias'),
        ),
      ),
    ),
  );
}

export function createTrustAndFooter(): HTMLElement {
  const guarantees = [
    {
      iconName: 'lock' as const,
      title: '127.0.0.1 + 2FA Privacy Lock',
      desc: 'Feeds and filters stay on-device. Optional password + Vonage SMS 2FA locks the desktop app so sensitive triggers (e.g. ED recovery) stay hidden on shared machines.',
    },
    {
      iconName: 'shield' as const,
      title: 'Zero-XSS Shadow DOM',
      desc: 'Every overlay, desktop view, and web component is built with DOM nodes only—0 innerHTML, 0 eval.',
    },
    {
      iconName: 'chip' as const,
      title: 'Strict telemetry gate',
      desc: 'Opt-in macro counters reject any payload containing text, captions, authors, or user identifiers.',
    },
    {
      iconName: 'check' as const,
      title: 'Aikido Security clean',
      desc: 'Automated SAST, SCA, secret scanning, and 17-vector SSRF validation pass with 0 vulnerabilities.',
    },
  ];

  const partners = [
    'Distil Labs',
    'Google DeepMind Gemini',
    'Tavily',
    'ClickHouse',
    'Vonage Verify v2',
    'Aikido Security',
  ];

  return h(
    'div',
    {},
    h(
      'section',
      { class: 'section-tight section-divider', id: 'security' },
      h(
        'div',
        { class: 'container' },
        h(
          'div',
          { class: 'trust-grid' },
          guarantees.map((item) =>
            h(
              'div',
              { class: 'card trust-card', 'data-glass': true },
              icon(item.iconName),
              h('h3', { class: 'trust-title' }, item.title),
              h('p', { class: 'trust-desc' }, item.desc),
            ),
          ),
        ),
        h(
          'div',
          { class: 'card partners-bar' },
          h('span', { class: 'partners-label' }, 'Built with 6 hackathon partners'),
          h(
            'div',
            { class: 'partners-list' },
            partners.map((p) => h('span', { class: 'badge-soft' }, p)),
          ),
        ),
      ),
    ),
    h(
      'footer',
      { class: 'footer' },
      h(
        'div',
        { class: 'container footer-inner' },
        h(
          'div',
          { class: 'footer-brand' },
          h('span', { class: 'logo-tile', 'aria-hidden': 'true' }, icon('sift')),
          h(
            'div',
            {},
            h('strong', { class: 'footer-brand-title' }, 'Sift'),
            h('div', { class: 'footer-brand-sub' }, 'On-device feed filter · Big Berlin Hack · Nov 28–29, 2026'),
          ),
        ),
        h(
          'div',
          { class: 'footer-links' },
          h(
            'a',
            { href: GITHUB_REPO_URL, target: '_blank', rel: 'noopener noreferrer' },
            'GitHub Source',
          ),
          h(
            'a',
            { href: GITHUB_RELEASES_URL, target: '_blank', rel: 'noopener noreferrer' },
            'GitHub Releases',
          ),
          h(
            'a',
            {
              href: `${GITHUB_REPO_URL}/blob/main/JUDGES_DEMO_GUIDE.md`,
              target: '_blank',
              rel: 'noopener noreferrer',
            },
            'Judges Demo Guide',
          ),
          h('a', { href: '#download' }, 'Download'),
        ),
      ),
    ),
  );
}
