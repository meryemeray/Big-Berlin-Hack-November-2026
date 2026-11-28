export type PlatformOs = 'macos' | 'windows' | 'linux';

export interface DetectedPlatform {
  os: PlatformOs;
  label: string;
  primaryFormat: string;
  detected: boolean;
}

export interface NavigatorLike {
  userAgent?: string;
  platform?: string;
  userAgentData?: {
    platform?: string;
  };
}

export function detectPlatform(nav?: NavigatorLike): DetectedPlatform {
  const source = nav ?? (typeof navigator !== 'undefined' ? (navigator as NavigatorLike) : {});
  const hint = (source.userAgentData?.platform ?? source.platform ?? '').toLowerCase();
  const ua = (source.userAgent ?? '').toLowerCase();
  const combined = `${hint} ${ua}`;

  if (/\b(win|windows)\b/.test(combined) || combined.includes('win32') || combined.includes('win64')) {
    return { os: 'windows', label: 'Windows', primaryFormat: '.exe installer', detected: true };
  }
  if (combined.includes('mac') || combined.includes('darwin')) {
    return { os: 'macos', label: 'macOS', primaryFormat: '.dmg', detected: true };
  }
  if (combined.includes('linux') || combined.includes('x11') || combined.includes('ubuntu')) {
    return { os: 'linux', label: 'Linux', primaryFormat: '.AppImage / .deb', detected: true };
  }

  return { os: 'macos', label: 'macOS', primaryFormat: '.dmg', detected: false };
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below when clipboard permission is denied.
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.append(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    textarea.remove();
    return ok;
  } catch {
    return false;
  }
}
