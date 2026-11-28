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
    buildCommand: string;
    pullCommand: string;
  }
> = {
  macos: {
    label: 'macOS',
    icon: 'apple',
    requirements: 'macOS 13 Ventura or later · Apple Silicon & Intel',
    noteTitle: 'First-time macOS install note (unsigned hackathon preview)',
    noteBody:
      'Unsigned builds trigger Gatekeeper on first open. Right-click NutriGuard.app → Open, or clear quarantine once in Terminal:',
    noteCommand: 'xattr -cr /Applications/NutriGuard.app',
    buildCommand: 'cd desktop-app && npm install && npm run dist:mac',
    pullCommand: './scripts/pull-model.sh',
  },
  windows: {
    label: 'Windows',
    icon: 'windows',
    requirements: 'Windows 10 / 11 (64-bit) · NSIS installer',
    noteTitle: 'First-time Windows install note (SmartScreen preview)',
    noteBody:
      'Because this open-source preview is unsigned, Windows SmartScreen may ask before running. Click "More info" → "Run anyway", or build locally from source:',
    noteCommand: 'cd desktop-app && npm install && npm run dist:win',
    buildCommand: 'cd desktop-app && npm install && npm run dist:win',
    pullCommand: 'powershell -ExecutionPolicy Bypass -File scripts/pull-model.ps1',
  },
  linux: {
    label: 'Linux',
    icon: 'linux',
    requirements: 'Ubuntu, Debian, Fedora, Arch · AppImage & .deb',
    noteTitle: 'Linux AppImage & Debian quick install',
    noteBody:
      'Make the AppImage executable once and run it—no root required. On Ubuntu/Debian you can also install the .deb package directly:',
    noteCommand: 'chmod +x NutriGuard-*.AppImage && ./NutriGuard-*.AppImage',
    buildCommand: 'cd desktop-app && npm install && npm run dist:linux',
    pullCommand: './scripts/pull-model.sh',
  },
};

function createCopySnippet(command: string): HTMLElement {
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

  return h('div', { class: 'code-copy' }, h('code', {}, command), copyBtn);
}

function createArtifactRow(artifact: ResolvedArtifact, fallbackOsLabel: string): HTMLElement {
  const isSourceTree = artifact.url.includes('/tree/');
  const buttonText = artifact.live
    ? `Download ${artifact.format}`
    : isSourceTree
      ? `Extension source (${artifact.format})`
      : `Releases (${artifact.format})`;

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
          ? h('span', { class: 'badge-soft badge-live' }, artifact.sizeLabel)
          : h('span', { class: 'badge-soft' }, artifact.format),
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
        class: `btn btn-sm${artifact.recommended ? ' btn-primary' : ''}`,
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

  const detectedBadge = h('span', { class: 'detected-pill' }, icon('check'), 'Detected for this device');
  const osReqText = h('p', { class: 'panel-sub' }, '');
  const desktopArtifactsSlot = h('div', { class: 'artifact-list' });
  const desktopNoteSlot = h('div', {});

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
      { class: 'install-note' },
      h('summary', {}, meta.noteTitle, icon('chevronDown')),
      h(
        'div',
        { class: 'install-note-body' },
        h('p', { style: 'margin:0' }, meta.noteBody),
        createCopySnippet(meta.noteCommand),
        !hasLiveBinary
          ? h(
              'div',
              { style: 'display:flex;flex-direction:column;gap:6px;margin-top:4px' },
              h('span', {}, `Or package your own ${meta.label} installer locally:`),
              createCopySnippet(meta.buildCommand),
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
            'Download & unzip the MV3 extension bundle (or run npm run build in browser-extension/).',
            'Open chrome://extensions and switch on Developer mode in the top-right corner.',
            'Click Load unpacked and select dist/chrome-mv3 — it connects automatically to your local app on 127.0.0.1:8787.',
          ]
        : [
            'Build the Firefox target with npm run build:firefox inside browser-extension/ (or use a signed .xpi release).',
            'Open about:debugging#/runtime/this-firefox and click Load Temporary Add-on (or drag-and-drop a signed .xpi).',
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

  // ---- Step 3: 229 MB Local Model Banner ----------------------------------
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
            `Step 3 · Fine-Tuned Model (${catalog.modelSizeLabel} · Live on GitHub Releases)`,
          ),
          h(
            'h3',
            { class: 'step-title' },
            'Distil Labs LFM2.5-350M downloads once inside the app',
          ),
          h(
            'p',
            { class: 'step-desc' },
            'To keep desktop installers lightweight, NutriGuard streams the 4-bit quantized GGUF once into your local user folder (verified against GitHub Releases only) and runs completely offline thereafter.',
          ),
          createCopySnippet(meta.pullCommand),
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
            `Download GGUF (${catalog.modelSizeLabel})`,
          ),
          h(
            'a',
            {
              class: 'btn',
              href: GITHUB_RELEASES_URL,
              target: '_blank',
              rel: 'noopener noreferrer',
            },
            icon('external'),
            'All Releases',
          ),
        ),
      ),
    );
  }

  renderDesktopCard();
  renderExtensionCard();
  renderModelBanner();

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
          'Pair the lightweight desktop companion with the browser extension. Modern browsers intentionally block desktop installers from silently injecting extensions, so adding the extension takes one explicit click—and automatically pairs over 127.0.0.1.',
        ),
      ),
      h(
        'div',
        { class: 'download-hub' },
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
              { style: 'margin-top:auto;padding-top:4px;font-size:12px;color:var(--ng-muted)' },
              'Want to inspect every line first? ',
              h(
                'a',
                {
                  href: `${GITHUB_REPO_URL}/tree/main/browser-extension`,
                  target: '_blank',
                  rel: 'noopener noreferrer',
                  style: 'color:var(--ng-text);font-weight:600',
                },
                'View extension source on GitHub →',
              ),
            ),
          ),
        ),
        modelBannerSlot,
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
              'Run the 229 MB LFM2.5-350M inside an MV3 Offscreen Document via ONNX Runtime Web cached in IndexedDB.',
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
      renderDesktopCard();
      renderExtensionCard();
      renderModelBanner();
    },
  };
}
