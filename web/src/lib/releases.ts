import type { PlatformOs } from './platform.ts';

export const GITHUB_REPO = 'meryemeray/Big-Berlin-Hack-November-2026';
export const GITHUB_REPO_URL = `https://github.com/${GITHUB_REPO}`;
export const GITHUB_RELEASES_URL = `${GITHUB_REPO_URL}/releases`;
export const GITHUB_RELEASES_API = `https://api.github.com/repos/${GITHUB_REPO}/releases?per_page=10`;

export const MODEL_RELEASE_TAG = 'v0.7-lfm25-350m';
export const MODEL_GGUF_NAME = 'nutriguard-lfm25-350m-v7-q4_k_m.gguf';
export const MODEL_GGUF_URL = `${GITHUB_REPO_URL}/releases/download/${MODEL_RELEASE_TAG}/${MODEL_GGUF_NAME}`;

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
  modelVersion: string;
  modelUrl: string;
  modelSizeLabel: string;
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
    appVersion: 'v0.1.0',
    modelVersion: MODEL_RELEASE_TAG,
    modelUrl: MODEL_GGUF_URL,
    modelSizeLabel: '219 MB',
    source: 'fallback',
    desktop: {
      macos: [
        {
          id: 'mac-dmg',
          label: 'NutriGuard for macOS',
          subtitle: 'Disk image · macOS 13 Ventura or later (Apple Silicon / Intel)',
          format: '.dmg',
          url: GITHUB_RELEASES_URL,
          sizeLabel: 'Build via dist:mac',
          live: false,
          recommended: true,
        },
        {
          id: 'mac-zip',
          label: 'macOS Portable Archive',
          subtitle: 'Drag straight into /Applications',
          format: '.zip',
          url: GITHUB_RELEASES_URL,
          sizeLabel: 'GitHub Releases',
          live: false,
        },
      ],
      windows: [
        {
          id: 'win-nsis',
          label: 'NutriGuard Setup for Windows',
          subtitle: 'Windows 10 & 11 (64-bit) · NSIS installer',
          format: '.exe',
          url: GITHUB_RELEASES_URL,
          sizeLabel: 'Build via dist:win',
          live: false,
          recommended: true,
        },
      ],
      linux: [
        {
          id: 'linux-appimage',
          label: 'NutriGuard Universal AppImage',
          subtitle: 'Ubuntu, Fedora, Arch & derivatives · no install needed',
          format: '.AppImage',
          url: GITHUB_RELEASES_URL,
          sizeLabel: 'Build via dist:linux',
          live: false,
          recommended: true,
        },
        {
          id: 'linux-deb',
          label: 'Debian / Ubuntu Package',
          subtitle: 'Installs cleanly via apt or dpkg',
          format: '.deb',
          url: GITHUB_RELEASES_URL,
          sizeLabel: 'GitHub Releases',
          live: false,
        },
      ],
    },
    extensionChrome: {
      id: 'ext-chrome',
      label: 'Chrome, Brave, Arc & Edge Extension',
      subtitle: 'Manifest V3 · minimal permissions (storage + 127.0.0.1)',
      format: 'MV3 .zip',
      url: `${GITHUB_REPO_URL}/tree/main/browser-extension`,
      sizeLabel: 'Load unpacked',
      live: false,
      recommended: true,
    },
    extensionFirefox: {
      id: 'ext-firefox',
      label: 'Firefox Extension Build',
      subtitle: 'WXT Firefox target · self-signable via AMO',
      format: '.xpi / .zip',
      url: `${GITHUB_REPO_URL}/tree/main/browser-extension`,
      sizeLabel: 'build:firefox',
      live: false,
    },
  };
}

export function resolveReleasesCatalog(releases: readonly RawGitHubRelease[]): ReleaseCatalog {
  const catalog = createFallbackCatalog();
  const published = releases.filter((r) => !r.draft && Array.isArray(r.assets));
  if (published.length === 0) return catalog;

  const allAssets: Array<{ tag: string; asset: RawReleaseAsset }> = [];
  for (const rel of published) {
    for (const asset of rel.assets ?? []) {
      if (
        typeof asset?.name === 'string' &&
        typeof asset?.browser_download_url === 'string' &&
        isSafeGitHubUrl(asset.browser_download_url)
      ) {
        allAssets.push({ tag: rel.tag_name, asset });
      }
    }
  }

  const findAsset = (matcher: (name: string) => boolean) =>
    allAssets.find(({ asset }) => matcher(asset.name.toLowerCase()));

  let appVersionResolved = false;
  const setAppVersionOnce = (tag: string) => {
    if (!appVersionResolved && tag) {
      catalog.appVersion = tag;
      appVersionResolved = true;
    }
  };

  const gguf =
    findAsset((n) => n.endsWith('.gguf') && n.includes('350m')) ??
    findAsset((n) => n.endsWith('.gguf'));
  if (gguf) {
    catalog.modelVersion = gguf.tag;
    catalog.modelUrl = gguf.asset.browser_download_url;
    catalog.modelSizeLabel = formatBytes(gguf.asset.size);
  }

  const macDmg = findAsset((n) => n.endsWith('.dmg'));
  if (macDmg) {
    setAppVersionOnce(macDmg.tag);
    catalog.desktop.macos[0] = {
      ...catalog.desktop.macos[0],
      url: macDmg.asset.browser_download_url,
      sizeLabel: formatBytes(macDmg.asset.size),
      live: true,
    };
  }

  const macZip = findAsset((n) => n.endsWith('.zip') && (n.includes('mac') || n.includes('darwin') || n.includes('arm64')));
  if (macZip) {
    catalog.desktop.macos[1] = {
      ...catalog.desktop.macos[1],
      url: macZip.asset.browser_download_url,
      sizeLabel: formatBytes(macZip.asset.size),
      live: true,
    };
  }

  const winExe = findAsset((n) => n.endsWith('.exe'));
  if (winExe) {
    setAppVersionOnce(winExe.tag);
    catalog.desktop.windows[0] = {
      ...catalog.desktop.windows[0],
      url: winExe.asset.browser_download_url,
      sizeLabel: formatBytes(winExe.asset.size),
      live: true,
    };
  }

  const linuxAppImage = findAsset((n) => n.endsWith('.appimage'));
  if (linuxAppImage) {
    setAppVersionOnce(linuxAppImage.tag);
    catalog.desktop.linux[0] = {
      ...catalog.desktop.linux[0],
      url: linuxAppImage.asset.browser_download_url,
      sizeLabel: formatBytes(linuxAppImage.asset.size),
      live: true,
    };
  }

  const linuxDeb = findAsset((n) => n.endsWith('.deb'));
  if (linuxDeb) {
    catalog.desktop.linux[1] = {
      ...catalog.desktop.linux[1],
      url: linuxDeb.asset.browser_download_url,
      sizeLabel: formatBytes(linuxDeb.asset.size),
      live: true,
    };
  }

  const chromeZip = findAsset(
    (n) => n.endsWith('.zip') && (n.includes('chrome') || n.includes('extension')),
  );
  if (chromeZip) {
    catalog.extensionChrome = {
      ...catalog.extensionChrome,
      url: chromeZip.asset.browser_download_url,
      sizeLabel: formatBytes(chromeZip.asset.size),
      live: true,
    };
  }

  const firefoxBundle = findAsset(
    (n) => n.endsWith('.xpi') || (n.endsWith('.zip') && n.includes('firefox')),
  );
  if (firefoxBundle) {
    catalog.extensionFirefox = {
      ...catalog.extensionFirefox,
      url: firefoxBundle.asset.browser_download_url,
      sizeLabel: formatBytes(firefoxBundle.asset.size),
      live: true,
    };
  }

  catalog.source = 'github-live';
  return catalog;
}

const CACHE_KEY = 'nutriguard:releases:v1';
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
