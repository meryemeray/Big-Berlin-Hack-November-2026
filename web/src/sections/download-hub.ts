import { h, icon, type IconName } from '../lib/dom.ts';
import { copyToClipboard, type DetectedPlatform, type PlatformOs } from '../lib/platform.ts';
import {
  GITHUB_RELEASES_URL,
  GITHUB_REPO_URL,
  type ReleaseCatalog,
  type ResolvedArtifact,
} from '../lib/releases.ts';

const OS_META: Record<
  PlatformOs,
  {
    label: string;
    icon: IconName;
    requirements: string;
    noteTitle: string;
    noteBody: string;
    noteCommand: string;
    runCommand: string;
    buildCommand: string;
    pullCommand: string;
    bridgeCommand: string;
  }
> = {
  macos: {
    label: 'macOS',
    icon: 'apple',
    requirements: 'macOS 13 Ventura or later · Apple Silicon & Intel',
    noteTitle: 'macOS setup & Gatekeeper note (run in 1 command)',
    noteBody:
      'Until a signed .dmg is attached for macOS, launch the Sift Desktop App directly from the repo (or run npm run dist:mac to build your own .dmg). For unsigned .app bundles, clear quarantine once with xattr:',
    noteCommand: 'xattr -cr /Applications/Sift.app',
    runCommand:
      'git clone https://github.com/meryemeray/Big-Berlin-Hack-November-2026.git && cd Big-Berlin-Hack-November-2026/desktop-app && npm install && npm run dev',
    buildCommand: 'cd desktop-app && npm install && npm run dist:mac',
    pullCommand: './scripts/pull-model.sh',
    bridgeCommand: 'ENABLE_OCR=1 python3 ml/experiments/nutriscore-v2/serve_local.py',
  },
  windows: {
    label: 'Windows',
    icon: 'windows',
    requirements: 'Windows 10 / 11 (64-bit) · Direct NSIS .exe installer',
    noteTitle: 'First-time Windows install note (SmartScreen preview)',
    noteBody:
      'Because this open-source hackathon build is unsigned, Windows SmartScreen may prompt on first launch: click "More info" → "Run anyway". You can also run from source:',
    noteCommand: 'cd desktop-app; npm install; npm run dev',
    runCommand: 'cd desktop-app; npm install; npm run dev',
    buildCommand: 'cd desktop-app; npm install; npm run dist:win',
    pullCommand: 'powershell -ExecutionPolicy Bypass -File scripts/pull-model.ps1',
    bridgeCommand: '$env:ENABLE_OCR="1"; python ml/experiments/nutriscore-v2/serve_local.py',
  },
  linux: {
    label: 'Linux',
    icon: 'linux',
    requirements: 'Ubuntu, Debian, Fedora, Arch · AppImage / source',
    noteTitle: 'Linux quick setup (run in 1 command)',
    noteBody:
      'Until an .AppImage is attached from a Linux runner, launch Sift Desktop directly from the repo (or package your own AppImage/.deb with npm run dist:linux):',
    noteCommand: 'chmod +x Sift-*.AppImage && ./Sift-*.AppImage',
    runCommand:
      'git clone https://github.com/meryemeray/Big-Berlin-Hack-November-2026.git && cd Big-Berlin-Hack-November-2026/desktop-app && npm install && npm run dev',
    buildCommand: 'cd desktop-app && npm install && npm run dist:linux',
    pullCommand: './scripts/pull-model.sh',
    bridgeCommand: 'ENABLE_OCR=1 python3 ml/experiments/nutriscore-v2/serve_local.py',
  },
};

function createCopySnippet(command: string, label?: string): HTMLElement {
  const btnLabel = h('span', {}, 'Copy');
  const copyBtn = h('button', { type: 'button', class: 'copy-btn' }, icon('copy'), btnLabel);
  copyBtn.addEventListener('click', () => {
    void copyToClipboard(command).then((ok) => {
      btnLabel.textContent = ok ? 'Copied' : 'Select text';
      window.setTimeout(() => {
        btnLabel.textContent = 'Copy';
      }, 1800);
    });
  });

  const bar = h('div', { class: 'code-copy' }, h('code', {}, command), copyBtn);
  if (!label) return bar;
  return h('div', { class: 'snippet-group' }, h('span', { class: 'snippet-label' }, label), bar);
}

function createArtifactRow(artifact: ResolvedArtifact, fallbackOsLabel: string): HTMLElement {
  const isSourceTree = artifact.url.includes('/tree/');
  const buttonText = artifact.live
    ? `Download ${artifact.format}`
    : isSourceTree
      ? 'View Source & Setup'
      : `Build Guide (${artifact.format})`;

  return h(
    'div',
    { class: `artifact-row${artifact.recommended ? ' is-primary' : ''}` },
    h(
      'div',
      { class: 'artifact-info' },
      h(
        'div',
        { class: 'artifact-name' },
        artifact.label,
        artifact.live
          ? h('span', { class: 'badge-soft badge-live' }, `Latest · ${artifact.sizeLabel}`)
          : h('span', { class: 'badge-soft' }, artifact.sizeLabel),
      ),
      h(
        'div',
        { class: 'artifact-meta' },
        artifact.live ? artifact.subtitle : `${artifact.subtitle} · ${fallbackOsLabel}`,
      ),
    ),
    h(
      'a',
      {
        class: `btn btn-sm${artifact.recommended && artifact.live ? ' btn-primary' : ''}`,
        href: artifact.url,
        target: '_blank',
        rel: 'noopener noreferrer',
      },
      icon(artifact.live ? 'download' : 'external'),
      buttonText,
    ),
  );
}

export interface DownloadHubController {
  el: HTMLElement;
  selectOs: (os: PlatformOs) => void;
  updateCatalog: (catalog: ReleaseCatalog) => void;
}

export function createDownloadHub(
  detected: DetectedPlatform,
  initialCatalog: ReleaseCatalog,
): DownloadHubController {
  let selectedOs: PlatformOs = detected.os;
  let selectedBrowser: 'chrome' | 'firefox' = 'chrome';
  let catalog: ReleaseCatalog = initialCatalog;

  const osOrder: readonly PlatformOs[] = ['macos', 'windows', 'linux'];
  const osTabButtons = osOrder.map((os) => {
    const meta = OS_META[os];
    const btn = h(
      'button',
      {
        type: 'button',
        class: 'os-tab',
        role: 'tab',
        'aria-selected': String(os === selectedOs),
      },
      icon(meta.icon),
      meta.label,
    );
    btn.addEventListener('click', () => {
      selectedOs = os;
      renderDesktopCard();
      renderModelBanner();
    });
    return { os, btn };
  });

  const versionStripSlot = h('div', {});
  const detectedBadge = h('span', { class: 'detected-pill' }, icon('check'), 'Detected for this device');
  const osReqText = h('p', { class: 'panel-sub' }, '');
  const desktopArtifactsSlot = h('div', { class: 'artifact-list' });
  const desktopNoteSlot = h('div', {});

  function renderVersionStrip(): void {
    versionStripSlot.replaceChildren(
      h(
        'div',
        { class: 'card release-version-strip', 'data-glass': true },
        h(
          'div',
          { class: 'release-version-pills' },
          h(
            'a',
            {
              class: 'micro-pill',
              href: catalog.appReleaseUrl,
              target: '_blank',
              rel: 'noopener noreferrer',
            },
            h('span', { class: 'eyebrow-dot', 'aria-hidden': 'true' }),
            'Latest App & Extension: ',
            h('strong', { class: 'mono' }, catalog.appVersion),
          ),
          h(
            'a',
            {
              class: 'micro-pill',
              href: catalog.modelReleaseUrl,
              target: '_blank',
              rel: 'noopener noreferrer',
            },
            'Default Model: ',
            h('strong', { class: 'mono' }, `${catalog.modelVersion} (${catalog.modelSizeLabel})`),
          ),
          h(
            'a',
            {
              class: 'micro-pill',
              href: catalog.proModelUrl,
              target: '_blank',
              rel: 'noopener noreferrer',
            },
            'Optional Pro Tier: ',
            h('strong', { class: 'mono' }, `${catalog.proModelVersion} (${catalog.proModelSizeLabel})`),
          ),
        ),
        h(
          'a',
          {
            class: 'ext-source-link',
            href: GITHUB_RELEASES_URL,
            target: '_blank',
            rel: 'noopener noreferrer',
          },
          'Browse all GitHub Releases →',
        ),
      ),
    );
  }

  function renderDesktopCard(): void {
    const meta = OS_META[selectedOs];
    for (const tab of osTabButtons) {
      tab.btn.setAttribute('aria-selected', String(tab.os === selectedOs));
    }
    detectedBadge.hidden = !(detected.detected && selectedOs === detected.os);
    osReqText.textContent = meta.requirements;

    const artifacts = catalog.desktop[selectedOs];
    const hasLiveBinary = artifacts.some((a) => a.live);
    desktopArtifactsSlot.replaceChildren(
      ...artifacts.map((a) => createArtifactRow(a, meta.label)),
    );

    const details = h(
      'details',
      { class: 'install-note', open: !hasLiveBinary },
      h('summary', {}, meta.noteTitle, icon('chevronDown')),
      h(
        'div',
        { class: 'install-note-body' },
        h('p', { class: 'install-note-copy' }, meta.noteBody),
        !hasLiveBinary
          ? createCopySnippet(meta.runCommand, `Launch Sift Desktop on ${meta.label}:`)
          : createCopySnippet(meta.noteCommand, 'Or run from source:'),
        !hasLiveBinary
          ? h(
              'div',
              { class: 'install-build-block' },
              createCopySnippet(meta.buildCommand, `Package your own ${meta.label} installer:`),
            )
          : false,
      ),
    );
    desktopNoteSlot.replaceChildren(details);
  }

  // ---- Step 2: Browser Extension Card -------------------------------------
  const browserTabs = (
    [
      { id: 'chrome', label: 'Chrome / Brave / Edge', iconName: 'chrome' },
      { id: 'firefox', label: 'Firefox', iconName: 'firefox' },
    ] as const
  ).map((b) => {
    const btn = h(
      'button',
      {
        type: 'button',
        class: 'os-tab',
        role: 'tab',
        'aria-selected': String(b.id === selectedBrowser),
      },
      icon(b.iconName),
      b.label,
    );
    btn.addEventListener('click', () => {
      selectedBrowser = b.id;
      renderExtensionCard();
    });
    return { id: b.id, btn };
  });

  const extArtifactSlot = h('div', {});
  const extStepsSlot = h('div', {});

  function renderExtensionCard(): void {
    for (const tab of browserTabs) {
      tab.btn.setAttribute('aria-selected', String(tab.id === selectedBrowser));
    }

    const artifact =
      selectedBrowser === 'chrome' ? catalog.extensionChrome : catalog.extensionFirefox;

    extArtifactSlot.replaceChildren(
      createArtifactRow(artifact, selectedBrowser === 'chrome' ? 'Chromium MV3' : 'Firefox MV3'),
    );

    const steps =
      selectedBrowser === 'chrome'
        ? [
            'Click Download MV3 .zip above and unzip the folder (or run npm run build in browser-extension/).',
            'Open chrome://extensions and switch Developer mode ON in the top-right corner.',
            'Click Load unpacked and select the unzipped folder — Sift connects automatically to 127.0.0.1:8787.',
          ]
        : [
            'Click Download .zip above and unzip it (or run npm run build:firefox in browser-extension/).',
            'Open about:debugging#/runtime/this-firefox and click Load Temporary Add-on, then pick manifest.json.',
            'Open Instagram or LinkedIn — your desktop Digital Diet rules sync automatically over localhost.',
          ];

    extStepsSlot.replaceChildren(
      h(
        'ol',
        { class: 'ext-steps' },
        steps.map((text, idx) =>
          h(
            'li',
            { class: 'ext-step' },
            h('span', { class: 'ext-step-num' }, String(idx + 1)),
            h('span', {}, text),
          ),
        ),
      ),
    );
  }

  // ---- Step 3: 219 MB Local Model + Local Bridge Banner -------------------
  const modelBannerSlot = h('div', {});

  function renderModelBanner(): void {
    const meta = OS_META[selectedOs];
    modelBannerSlot.replaceChildren(
      h(
        'div',
        { class: 'card model-banner', 'data-glass': true },
        h(
          'div',
          { class: 'model-banner-copy' },
          h(
            'div',
            { class: 'download-step-tag' },
            h('span', { class: 'eyebrow-dot', 'aria-hidden': 'true' }),
            `Step 3 · Local AI Model (${catalog.modelVersion} · ${catalog.modelSizeLabel}) & Offline Bridge`,
          ),
          h(
            'h3',
            { class: 'step-title' },
            'Pull the v0.7 GGUF once & start the 127.0.0.1:8787 bridge',
          ),
          h(
            'p',
            { class: 'step-desc' },
            'Install Ollama (ollama.com), then run the two commands below (or click 1-Click Download inside the Sift Desktop App). Once the bridge is up, both the Chrome/Firefox extension and http://127.0.0.1:8787/demo-feed run 100% offline — even with Wi-Fi switched off.',
          ),
          createCopySnippet(meta.pullCommand, `1. Pull & register ${catalog.modelVersion} (${catalog.modelSizeLabel}, SHA-256 verified):`),
          createCopySnippet(meta.bridgeCommand, '2. Start local AI + RapidOCR bridge (127.0.0.1:8787):'),
        ),
        h(
          'div',
          { class: 'model-banner-actions' },
          h(
            'a',
            {
              class: 'btn btn-primary',
              href: catalog.modelUrl,
              target: '_blank',
              rel: 'noopener noreferrer',
            },
            icon('download'),
            `Default v0.7 (${catalog.modelSizeLabel})`,
          ),
          h(
            'a',
            {
              class: 'btn',
              href: catalog.proModelUrl,
              target: '_blank',
              rel: 'noopener noreferrer',
            },
            icon('download'),
            `Pro 1.2B v0.7 (${catalog.proModelSizeLabel})`,
          ),
          h(
            'a',
            {
              class: 'btn',
              href: catalog.appReleaseUrl,
              target: '_blank',
              rel: 'noopener noreferrer',
            },
            icon('external'),
            `Release Notes (${catalog.appVersion})`,
          ),
        ),
      ),
    );
  }

  renderVersionStrip();
  renderDesktopCard();
  renderExtensionCard();
  renderModelBanner();

  const quickstartSteps = [
    {
      num: '1',
      title: 'Pull model & start bridge',
      desc: 'Run pull-model + serve_local.py so 127.0.0.1:8787 scores posts offline.',
    },
    {
      num: '2',
      title: 'Load the browser extension',
      desc: 'Unzip the MV3 .zip and load it in chrome://extensions or Firefox.',
    },
    {
      num: '3',
      title: 'Tune filters in Sift Desktop',
      desc: 'Pick presets, Nutri-Score A–E floor, custom topics, or 2FA Privacy Lock.',
    },
    {
      num: '4',
      title: 'Scroll protected & offline',
      desc: 'Open Instagram, LinkedIn, or 127.0.0.1:8787/demo-feed (works with Wi-Fi OFF).',
    },
  ];

  const el = h(
    'section',
    { class: 'section section-divider', id: 'download' },
    h(
      'div',
      { class: 'container' },
      h(
        'div',
        { class: 'section-head' },
        h('span', { class: 'eyebrow' }, 'Cross-Platform Distribution'),
        h('h2', { class: 'section-title' }, 'Install in two minutes on macOS, Windows, or Linux.'),
        h(
          'p',
          { class: 'section-lead' },
          'Every Sift setup has three small pieces that stay 100% on your machine: the Desktop App for your Digital Diet & 2FA lock, the Chrome/Firefox Extension for your feed overlay, and the 219 MB v0.7 local model bridge on 127.0.0.1:8787.',
        ),
      ),
      h(
        'div',
        { class: 'download-hub' },
        versionStripSlot,
        h(
          'div',
          { class: 'download-two-col' },
          h(
            'div',
            { class: 'card download-card', 'data-glass': true },
            h(
              'div',
              { class: 'os-header' },
              h('span', { class: 'download-step-tag' }, 'Step 1 · Desktop App'),
              detectedBadge,
            ),
            h('div', { class: 'os-tabs', role: 'tablist', 'aria-label': 'Operating system' }, osTabButtons.map((t) => t.btn)),
            osReqText,
            desktopArtifactsSlot,
            desktopNoteSlot,
          ),
          h(
            'div',
            { class: 'card download-card', 'data-glass': true },
            h(
              'div',
              { class: 'os-header' },
              h('span', { class: 'download-step-tag' }, 'Step 2 · Browser Extension'),
              h('span', { class: 'badge-soft' }, 'Minimal permissions'),
            ),
            h('div', { class: 'os-tabs', role: 'tablist', 'aria-label': 'Browser' }, browserTabs.map((t) => t.btn)),
            h(
              'p',
              { class: 'panel-sub' },
              'Only asks for local storage and 127.0.0.1 (8787 for the model, 8788 for Reel speech-to-text). Zero remote hosts, zero tracking, Shadow DOM isolated.',
            ),
            extArtifactSlot,
            extStepsSlot,
            h(
              'div',
              { class: 'ext-source-note' },
              'Want to inspect every line first? ',
              h(
                'a',
                {
                  href: `${GITHUB_REPO_URL}/tree/main/browser-extension`,
                  target: '_blank',
                  rel: 'noopener noreferrer',
                  class: 'ext-source-link',
                },
                'View extension source on GitHub →',
              ),
            ),
          ),
        ),
        modelBannerSlot,
        h(
          'div',
          { class: 'quickstart-strip' },
          quickstartSteps.map((step) =>
            h(
              'div',
              { class: 'quickstart-card' },
              h('span', { class: 'ext-step-num' }, step.num),
              h(
                'div',
                {},
                h('div', { class: 'quickstart-title' }, step.title),
                h('div', { class: 'quickstart-desc' }, step.desc),
              ),
            ),
          ),
        ),
        h(
          'div',
          { class: 'roadmap-strip' },
          h(
            'div',
            { class: 'roadmap-pill' },
            h(
              'div',
              { class: 'roadmap-pill-title' },
              'Zero-Installer WebGPU',
              h('span', { class: 'badge-soft' }, 'Next'),
            ),
            h(
              'span',
              { class: 'roadmap-pill-desc' },
              'Run the 219 MB LFM2.5-350M v7 inside an MV3 Offscreen Document via ONNX Runtime Web cached in IndexedDB.',
            ),
          ),
          h(
            'div',
            { class: 'roadmap-pill' },
            h(
              'div',
              { class: 'roadmap-pill-title' },
              'Android App Shield',
              h('span', { class: 'badge-soft' }, 'Mobile'),
            ),
            h(
              'span',
              { class: 'roadmap-pill-desc' },
              'ExecuTorch / llama.cpp JNI on phone NPU + AccessibilityService overlay inside native Instagram & TikTok.',
            ),
          ),
          h(
            'div',
            { class: 'roadmap-pill' },
            h(
              'div',
              { class: 'roadmap-pill-title' },
              'iOS Safari + CoreML',
              h('span', { class: 'badge-soft' }, 'Mobile'),
            ),
            h(
              'span',
              { class: 'roadmap-pill-desc' },
              'Apple Neural Engine inference shared via App Group + FamilyControls for tamper-resistant strict mode.',
            ),
          ),
        ),
      ),
    ),
  );

  return {
    el,
    selectOs: (os) => {
      selectedOs = os;
      renderDesktopCard();
      renderModelBanner();
    },
    updateCatalog: (next) => {
      catalog = next;
      renderVersionStrip();
      renderDesktopCard();
      renderExtensionCard();
      renderModelBanner();
    },
  };
}
