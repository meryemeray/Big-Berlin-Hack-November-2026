import type { PlatformOs } from './platform.ts';

export const GITHUB_REPO = 'meryemeray/Big-Berlin-Hack-November-2026';
export const GITHUB_REPO_URL = `https://github.com/${GITHUB_REPO}`;
export const GITHUB_RELEASES_URL = `${GITHUB_REPO_URL}/releases`;
export const GITHUB_RELEASES_API = `https://api.github.com/repos/${GITHUB_REPO}/releases?per_page=15`;

export const APP_RELEASE_TAG = 'v0.7.1-sift';
export const APP_RELEASE_URL = `${GITHUB_REPO_URL}/releases/tag/${APP_RELEASE_TAG}`;
export const MAC_DMG_NAME = 'Sift-0.7.1-mac-arm64.dmg';
export const MAC_ZIP_NAME = 'Sift-0.7.1-mac-arm64.zip';
export const WIN_INSTALLER_NAME = 'Sift-Setup-0.7.1-win-x64.exe';
export const LINUX_APPIMAGE_NAME = 'Sift-0.7.1-linux-x86_64.AppImage';
export const LINUX_DEB_NAME = 'Sift-0.7.1-linux-amd64.deb';
export const CHROME_EXTENSION_ZIP = 'sift-extension-0.7.1-chrome.zip';
export const FIREFOX_EXTENSION_ZIP = 'sift-extension-0.7.1-firefox.zip';

export const MODEL_RELEASE_TAG = 'v0.7-lfm25-350m';
export const MODEL_RELEASE_URL = `${GITHUB_REPO_URL}/releases/tag/${MODEL_RELEASE_TAG}`;
export const MODEL_GGUF_NAME = 'nutriguard-lfm25-350m-v7-q4_k_m.gguf';
export const MODEL_GGUF_URL = `${GITHUB_REPO_URL}/releases/download/${MODEL_RELEASE_TAG}/${MODEL_GGUF_NAME}`;

export const PRO_MODEL_RELEASE_TAG = 'v0.7-lfm25-12b';
export const PRO_MODEL_GGUF_NAME = 'nutriguard-lfm25-12b-v7-q4_k_m.gguf';
export const PRO_MODEL_GGUF_URL = `${GITHUB_REPO_URL}/releases/download/${PRO_MODEL_RELEASE_TAG}/${PRO_MODEL_GGUF_NAME}`;

const ALLOWED_RELEASE_HOSTS = new Set([
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
]);

export interface RawReleaseAsset {
  name: string;
  browser_download_url: string;
  size: number;
}

export interface RawGitHubRelease {
  tag_name: string;
  name?: string | null;
  draft?: boolean;
  prerelease?: boolean;
  html_url: string;
  published_at?: string;
  assets?: RawReleaseAsset[];
}

export interface ResolvedArtifact {
  id: string;
  label: string;
  subtitle: string;
  format: string;
  url: string;
  sizeLabel: string;
  live: boolean;
  recommended?: boolean;
}

export interface ReleaseCatalog {
  appVersion: string;
  appReleaseUrl: string;
  modelVersion: string;
  modelReleaseUrl: string;
  modelUrl: string;
  modelSizeLabel: string;
  proModelVersion: string;
  proModelUrl: string;
  proModelSizeLabel: string;
  desktop: Record<PlatformOs, ResolvedArtifact[]>;
  extensionChrome: ResolvedArtifact;
  extensionFirefox: ResolvedArtifact;
  source: 'github-live' | 'fallback';
}

/**
 * Allowlists every release download link returned by the GitHub Releases API strictly to
 * official HTTPS GitHub release hosts for this repository (no credentials, no custom ports).
 * Why: defends users against tampered or spoofed installer/model links in the download hub.
 */
export function isSafeGitHubUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password || parsed.port) return false;
    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_RELEASE_HOSTS.has(host)) return false;
    if (host === 'github.com' && !parsed.pathname.startsWith(`/${GITHUB_REPO}/`)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  if (mb >= 10) return `${Math.round(mb)} MB`;
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function createFallbackCatalog(): ReleaseCatalog {
  return {
    appVersion: APP_RELEASE_TAG,
    appReleaseUrl: APP_RELEASE_URL,
    modelVersion: MODEL_RELEASE_TAG,
    modelReleaseUrl: MODEL_RELEASE_URL,
    modelUrl: MODEL_GGUF_URL,
    modelSizeLabel: '219 MB',
    proModelVersion: PRO_MODEL_RELEASE_TAG,
    proModelUrl: PRO_MODEL_GGUF_URL,
    proModelSizeLabel: '697 MB',
    source: 'fallback',
    desktop: {
      macos: [
        {
          id: 'mac-dmg',
          label: 'Sift for macOS',
          subtitle: 'Disk image · macOS 13 Ventura or later (Apple Silicon)',
          format: '.dmg',
          url: `${GITHUB_REPO_URL}/releases/download/${APP_RELEASE_TAG}/${MAC_DMG_NAME}`,
          sizeLabel: '116 MB',
          live: true,
          recommended: true,
        },
        {
          id: 'mac-zip',
          label: 'macOS Portable Archive',
          subtitle: 'Drag straight into /Applications',
          format: '.zip',
          url: `${GITHUB_REPO_URL}/releases/download/${APP_RELEASE_TAG}/${MAC_ZIP_NAME}`,
          sizeLabel: '112 MB',
          live: true,
        },
      ],
      windows: [
        {
          id: 'win-nsis',
          label: 'Sift Setup for Windows',
          subtitle: 'Windows 10 & 11 (64-bit) · NSIS installer',
          format: '.exe',
          url: `${GITHUB_REPO_URL}/releases/download/${APP_RELEASE_TAG}/${WIN_INSTALLER_NAME}`,
          sizeLabel: '116 MB',
          live: true,
          recommended: true,
        },
      ],
      linux: [
        {
          id: 'linux-appimage',
          label: 'Sift Universal AppImage',
          subtitle: 'Ubuntu, Fedora, Arch & derivatives · no install needed',
          format: '.AppImage',
          url: `${GITHUB_REPO_URL}/releases/download/${APP_RELEASE_TAG}/${LINUX_APPIMAGE_NAME}`,
          sizeLabel: '120 MB',
          live: true,
          recommended: true,
        },
        {
          id: 'linux-deb',
          label: 'Debian / Ubuntu Package',
          subtitle: 'Installs cleanly via apt or dpkg',
          format: '.deb',
          url: `${GITHUB_REPO_URL}/releases/download/${APP_RELEASE_TAG}/${LINUX_DEB_NAME}`,
          sizeLabel: '97 MB',
          live: true,
        },
      ],
    },
    extensionChrome: {
      id: 'ext-chrome',
      label: 'Chrome, Brave, Arc & Edge Extension',
      subtitle: 'Manifest V3 · works on macOS, Windows & Linux · minimal permissions',
      format: 'MV3 .zip',
      url: `${GITHUB_REPO_URL}/releases/download/${APP_RELEASE_TAG}/${CHROME_EXTENSION_ZIP}`,
      sizeLabel: '50 KB',
      live: true,
      recommended: true,
    },
    extensionFirefox: {
      id: 'ext-firefox',
      label: 'Firefox Extension Bundle',
      subtitle: 'WXT Firefox build · works on macOS, Windows & Linux',
      format: '.zip',
      url: `${GITHUB_REPO_URL}/releases/download/${APP_RELEASE_TAG}/${FIREFOX_EXTENSION_ZIP}`,
      sizeLabel: '50 KB',
      live: true,
    },
  };
}

export function resolveReleasesCatalog(releases: readonly RawGitHubRelease[]): ReleaseCatalog {
  const catalog = createFallbackCatalog();
  const published = releases
    .filter((r) => !r.draft && !r.prerelease && Array.isArray(r.assets))
    .sort((a, b) => {
      const ta = a.published_at ? Date.parse(a.published_at) : 0;
      const tb = b.published_at ? Date.parse(b.published_at) : 0;
      return tb - ta;
    });
  if (published.length === 0) return catalog;

  const allAssets: Array<{ tag: string; htmlUrl: string; asset: RawReleaseAsset }> = [];
  for (const rel of published) {
    const safeHtmlUrl = isSafeGitHubUrl(rel.html_url) ? rel.html_url : GITHUB_RELEASES_URL;
    for (const asset of rel.assets ?? []) {
      if (
        typeof asset?.name === 'string' &&
        typeof asset?.browser_download_url === 'string' &&
        isSafeGitHubUrl(asset.browser_download_url)
      ) {
        allAssets.push({ tag: rel.tag_name, htmlUrl: safeHtmlUrl, asset });
      }
    }
  }

  const findAsset = (matcher: (name: string) => boolean) =>
    allAssets.find(({ asset }) => matcher(asset.name.toLowerCase()));

  let appVersionResolved = false;
  const setAppVersionOnce = (tag: string, htmlUrl: string) => {
    if (!appVersionResolved && tag) {
      catalog.appVersion = tag;
      catalog.appReleaseUrl = htmlUrl;
      appVersionResolved = true;
    }
  };

  const gguf =
    findAsset((n) => n.endsWith('.gguf') && n.includes('350m')) ??
    findAsset((n) => n.endsWith('.gguf'));
  if (gguf) {
    catalog.modelVersion = gguf.tag;
    catalog.modelReleaseUrl = gguf.htmlUrl;
    catalog.modelUrl = gguf.asset.browser_download_url;
    catalog.modelSizeLabel = formatBytes(gguf.asset.size);
  }

  const proGguf = findAsset((n) => n.endsWith('.gguf') && n.includes('12b'));
  if (proGguf) {
    catalog.proModelVersion = proGguf.tag;
    catalog.proModelUrl = proGguf.asset.browser_download_url;
    catalog.proModelSizeLabel = formatBytes(proGguf.asset.size);
  }

  const macDmg = findAsset((n) => n.endsWith('.dmg'));
  if (macDmg) {
    setAppVersionOnce(macDmg.tag, macDmg.htmlUrl);
    catalog.desktop.macos[0] = {
      ...catalog.desktop.macos[0],
      subtitle: 'Disk image · macOS 13 Ventura or later (Apple Silicon / Intel)',
      url: macDmg.asset.browser_download_url,
      sizeLabel: formatBytes(macDmg.asset.size),
      live: true,
    };
  }

  const macZip = findAsset(
    (n) =>
      n.endsWith('.zip') &&
      !n.includes('extension') &&
      (n.includes('mac') || n.includes('darwin') || n.includes('arm64')),
  );
  if (macZip) {
    catalog.desktop.macos[1] = {
      ...catalog.desktop.macos[1],
      subtitle: 'Drag straight into /Applications',
      url: macZip.asset.browser_download_url,
      sizeLabel: formatBytes(macZip.asset.size),
      live: true,
    };
  }

  const winExe = findAsset((n) => n.endsWith('.exe'));
  if (winExe) {
    setAppVersionOnce(winExe.tag, winExe.htmlUrl);
    catalog.desktop.windows[0] = {
      ...catalog.desktop.windows[0],
      url: winExe.asset.browser_download_url,
      sizeLabel: formatBytes(winExe.asset.size),
      live: true,
    };
  } else {
    catalog.desktop.windows[0] = {
      ...catalog.desktop.windows[0],
      url: `${GITHUB_REPO_URL}/tree/main/desktop-app`,
      sizeLabel: 'Build locally',
      live: false,
    };
  }

  const linuxAppImage = findAsset((n) => n.endsWith('.appimage'));
  if (linuxAppImage) {
    setAppVersionOnce(linuxAppImage.tag, linuxAppImage.htmlUrl);
    catalog.desktop.linux[0] = {
      ...catalog.desktop.linux[0],
      subtitle: 'Ubuntu, Fedora, Arch & derivatives · no install needed',
      url: linuxAppImage.asset.browser_download_url,
      sizeLabel: formatBytes(linuxAppImage.asset.size),
      live: true,
    };
  }

  const linuxDeb = findAsset((n) => n.endsWith('.deb'));
  if (linuxDeb) {
    catalog.desktop.linux[1] = {
      ...catalog.desktop.linux[1],
      subtitle: 'Installs cleanly via apt or dpkg',
      url: linuxDeb.asset.browser_download_url,
      sizeLabel: formatBytes(linuxDeb.asset.size),
      live: true,
    };
  }

  const chromeZip = findAsset(
    (n) => n.endsWith('.zip') && !n.includes('sources') && (n.includes('chrome') || n.includes('extension')),
  );
  if (chromeZip) {
    setAppVersionOnce(chromeZip.tag, chromeZip.htmlUrl);
    catalog.extensionChrome = {
      ...catalog.extensionChrome,
      url: chromeZip.asset.browser_download_url,
      sizeLabel: formatBytes(chromeZip.asset.size),
      live: true,
    };
  } else {
    catalog.extensionChrome = {
      ...catalog.extensionChrome,
      url: `${GITHUB_REPO_URL}/tree/main/browser-extension`,
      sizeLabel: 'Load unpacked',
      live: false,
    };
  }

  const firefoxBundle = findAsset(
    (n) => n.endsWith('.xpi') || (n.endsWith('.zip') && !n.includes('sources') && n.includes('firefox')),
  );
  if (firefoxBundle) {
    catalog.extensionFirefox = {
      ...catalog.extensionFirefox,
      url: firefoxBundle.asset.browser_download_url,
      sizeLabel: formatBytes(firefoxBundle.asset.size),
      live: true,
    };
  } else {
    catalog.extensionFirefox = {
      ...catalog.extensionFirefox,
      url: `${GITHUB_REPO_URL}/tree/main/browser-extension`,
      sizeLabel: 'build:firefox',
      live: false,
    };
  }

  catalog.source = 'github-live';
  return catalog;
}

const CACHE_KEY = 'sift:releases:v3';
const CACHE_TTL_MS = 5 * 60_000;

export async function fetchReleaseCatalog(fetchImpl: typeof fetch = fetch): Promise<ReleaseCatalog> {
  try {
    const cached = sessionStorage.getItem(CACHE_KEY);
    if (cached) {
      const parsed = JSON.parse(cached) as { ts: number; releases: RawGitHubRelease[] };
      if (Date.now() - parsed.ts < CACHE_TTL_MS && Array.isArray(parsed.releases)) {
        return resolveReleasesCatalog(parsed.releases);
      }
    }
  } catch {
    // Ignore storage errors in private browsing.
  }

  try {
    const res = await fetchImpl(GITHUB_RELEASES_API, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return createFallbackCatalog();
    const releases = (await res.json()) as RawGitHubRelease[];
    if (!Array.isArray(releases)) return createFallbackCatalog();
    try {
      sessionStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), releases }));
    } catch {
      // Ignore quota errors.
    }
    return resolveReleasesCatalog(releases);
  } catch {
    return createFallbackCatalog();
  }
}
