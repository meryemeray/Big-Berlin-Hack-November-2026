import { describe, expect, it } from 'vitest';
import { DEMO_POSTS, PRESET_OPTIONS, evaluatePostAction } from '../data/content.ts';
import { detectPlatform } from './platform.ts';
import {
  GITHUB_REPO,
  MODEL_GGUF_URL,
  createFallbackCatalog,
  formatBytes,
  isSafeGitHubUrl,
  resolveReleasesCatalog,
} from './releases.ts';

describe('detectPlatform', () => {
  it('identifies Windows, macOS, and Linux reliably', () => {
    expect(detectPlatform({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }).os).toBe(
      'windows',
    );
    expect(detectPlatform({ platform: 'MacIntel', userAgent: 'Macintosh' }).os).toBe('macos');
    expect(detectPlatform({ userAgent: 'Mozilla/5.0 (X11; Ubuntu; Linux x86_64)' }).os).toBe(
      'linux',
    );
  });

  it('falls back cleanly when user agent is empty', () => {
    const result = detectPlatform({});
    expect(result.os).toBe('macos');
    expect(result.detected).toBe(false);
  });
});

describe('releases resolver & URL allowlist', () => {
  it('allows only HTTPS URLs on official GitHub release hosts', () => {
    expect(isSafeGitHubUrl(MODEL_GGUF_URL)).toBe(true);
    expect(
      isSafeGitHubUrl('https://objects.githubusercontent.com/github-production-release-asset/foo'),
    ).toBe(true);
    expect(isSafeGitHubUrl('http://github.com/meryemeray/Big-Berlin-Hack-November-2026')).toBe(
      false,
    );
    expect(isSafeGitHubUrl('https://evil.example/NutriGuard.exe')).toBe(false);
    expect(isSafeGitHubUrl('https://github.com/other-org/other-repo/releases/download/v1/x')).toBe(
      false,
    );
    expect(
      isSafeGitHubUrl(`https://github.com:8443/${GITHUB_REPO}/releases/download/v0.2/model.gguf`),
    ).toBe(false);
    expect(createFallbackCatalog().modelSizeLabel).toBe('219 MB');
  });

  it('matches desktop installers, extensions, and latest v0.7 GGUF assets across GitHub releases', () => {
    const base = `https://github.com/${GITHUB_REPO}/releases/download`;
    const catalog = resolveReleasesCatalog([
      {
        tag_name: 'v0.7.0-sift',
        html_url: `https://github.com/${GITHUB_REPO}/releases/tag/v0.7.0-sift`,
        published_at: '2026-11-29T10:55:00Z',
        assets: [
          {
            name: 'Sift-0.7.0.dmg',
            browser_download_url: `${base}/v0.7.0-sift/Sift-0.7.0.dmg`,
            size: 92 * 1024 * 1024,
          },
          {
            name: 'Sift-Setup-0.7.0-win-x64.exe',
            browser_download_url: `${base}/v0.7.0-sift/Sift-Setup-0.7.0-win-x64.exe`,
            size: 84 * 1024 * 1024,
          },
          {
            name: 'Sift-0.7.0.AppImage',
            browser_download_url: `${base}/v0.7.0-sift/Sift-0.7.0.AppImage`,
            size: 96 * 1024 * 1024,
          },
          {
            name: 'sift-extension-0.7.0-chrome.zip',
            browser_download_url: `${base}/v0.7.0-sift/sift-extension-0.7.0-chrome.zip`,
            size: 50 * 1024,
          },
          {
            name: 'sift-extension-0.7.0-firefox.zip',
            browser_download_url: `${base}/v0.7.0-sift/sift-extension-0.7.0-firefox.zip`,
            size: 50 * 1024,
          },
        ],
      },
      {
        tag_name: 'v0.7-lfm25-12b',
        html_url: `https://github.com/${GITHUB_REPO}/releases/tag/v0.7-lfm25-12b`,
        published_at: '2026-11-29T04:28:00Z',
        assets: [
          {
            name: 'nutriguard-lfm25-12b-v7-q4_k_m.gguf',
            browser_download_url: `${base}/v0.7-lfm25-12b/nutriguard-lfm25-12b-v7-q4_k_m.gguf`,
            size: 697 * 1024 * 1024,
          },
        ],
      },
      {
        tag_name: 'v0.7-lfm25-350m',
        html_url: `https://github.com/${GITHUB_REPO}/releases/tag/v0.7-lfm25-350m`,
        published_at: '2026-11-29T04:24:00Z',
        assets: [
          {
            name: 'nutriguard-lfm25-350m-v7-q4_k_m.gguf',
            browser_download_url: `${base}/v0.7-lfm25-350m/nutriguard-lfm25-350m-v7-q4_k_m.gguf`,
            size: 219 * 1024 * 1024,
          },
        ],
      },
      {
        tag_name: 'v0.1-lfm25-350m',
        html_url: `https://github.com/${GITHUB_REPO}/releases/tag/v0.1-lfm25-350m`,
        published_at: '2026-11-28T19:36:00Z',
        assets: [
          {
            name: 'nutriguard-lfm25-350m-v1-q4_k_m.gguf',
            browser_download_url: `${base}/v0.1-lfm25-350m/nutriguard-lfm25-350m-v1-q4_k_m.gguf`,
            size: 229 * 1024 * 1024,
          },
        ],
      },
    ]);

    expect(catalog.source).toBe('github-live');
    expect(catalog.appVersion).toBe('v0.7.0-sift');
    expect(catalog.desktop.macos[0].live).toBe(true);
    expect(catalog.desktop.macos[0].sizeLabel).toBe('92 MB');
    expect(catalog.desktop.windows[0].live).toBe(true);
    expect(catalog.desktop.linux[0].live).toBe(true);
    expect(catalog.extensionChrome.live).toBe(true);
    expect(catalog.extensionFirefox.live).toBe(true);
    expect(catalog.modelVersion).toBe('v0.7-lfm25-350m');
    expect(catalog.modelSizeLabel).toBe('219 MB');
    expect(catalog.proModelVersion).toBe('v0.7-lfm25-12b');
    expect(catalog.proModelSizeLabel).toBe('697 MB');
  });

  it('formats file sizes cleanly', () => {
    expect(formatBytes(229 * 1024 * 1024)).toBe('229 MB');
    expect(formatBytes(420 * 1024)).toBe('420 KB');
  });
});

describe('Digital Diet policy evaluation', () => {
  it('never blocks benign hard-negative control posts under any preset', () => {
    const benignPosts = DEMO_POSTS.filter((p) => p.flag === 'benign');
    expect(benignPosts.length).toBeGreaterThanOrEqual(2);
    for (const preset of PRESET_OPTIONS) {
      for (const post of benignPosts) {
        expect(evaluatePostAction(post, preset.rules)).toBe('allow');
      }
    }
  });

  it('escalates body-image triggers from blur to remove under ED recovery preset', () => {
    const edPost = DEMO_POSTS.find((p) => p.flag === 'ed_body_trigger');
    expect(edPost).toBeDefined();
    const balanced = PRESET_OPTIONS.find((p) => p.id === 'balanced')!;
    const edRecovery = PRESET_OPTIONS.find((p) => p.id === 'ed_recovery')!;
    expect(evaluatePostAction(edPost!, balanced.rules)).toBe('blur');
    expect(evaluatePostAction(edPost!, edRecovery.rules)).toBe('skip');
  });

  it('covers all 6 harmful categories in DEMO_POSTS so every Playground control toggles', () => {
    const flags = new Set(DEMO_POSTS.map((p) => p.flag));
    for (const required of [
      'political_outrage_bait',
      'dangerous_harm',
      'ed_body_trigger',
      'emotional_doom_manip',
      'scam_fomo',
      'dark_pattern_urgency',
    ] as const) {
      expect(flags.has(required)).toBe(true);
    }
  });
});
