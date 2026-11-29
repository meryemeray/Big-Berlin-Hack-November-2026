import './styles/tokens.css';
import './styles/main.css';

import { h, wireGlassPointerLight } from './lib/dom.ts';
import { detectPlatform } from './lib/platform.ts';
import { createFallbackCatalog, fetchReleaseCatalog } from './lib/releases.ts';
import { createDownloadHub } from './sections/download-hub.ts';
import {
  createBenchmarksSection,
  createHowItWorksSection,
  createTrustAndFooter,
} from './sections/evidence.ts';
import { createHero, createTopbar } from './sections/hero.ts';
import { createPlaygroundSection } from './sections/playground.ts';

const THEME_STORAGE_KEY = 'sift:theme';
const THEME_COLORS: Record<'light' | 'dark', string> = {
  light: '#f5f5f7',
  dark: '#141416',
};

function resolveInitialTheme(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Ignore storage errors in restricted contexts.
  }
  return 'light';
}

function applyTheme(theme: 'light' | 'dark', persist = false): void {
  document.documentElement.dataset.theme = theme;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) meta.content = THEME_COLORS[theme];
  if (!persist) return;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage errors.
  }
}

function mount(): void {
  const root = document.getElementById('app');
  if (!root) return;

  let currentTheme = resolveInitialTheme();
  applyTheme(currentTheme);

  const platform = detectPlatform();
  const initialCatalog = createFallbackCatalog();

  const downloadHub = createDownloadHub(platform, initialCatalog);
  const hero = createHero(platform, initialCatalog, (os) => downloadHub.selectOs(os));

  const topbar = createTopbar(() => {
    currentTheme = currentTheme === 'dark' ? 'light' : 'dark';
    applyTheme(currentTheme, true);
    topbar.setThemeIcon(currentTheme);
  });
  topbar.setThemeIcon(currentTheme);

  const main = h(
    'main',
    { id: 'main' },
    hero.el,
    createHowItWorksSection(),
    createPlaygroundSection(),
    downloadHub.el,
    createBenchmarksSection(),
    createTrustAndFooter(),
  );

  root.replaceChildren(topbar.el, main);
  wireGlassPointerLight(document);

  const onScroll = () => {
    topbar.el.classList.toggle('is-scrolled', window.scrollY > 10);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // Upgrade download buttons non-blockingly with any live GitHub Release assets.
  void fetchReleaseCatalog().then((liveCatalog) => {
    hero.updateCatalog(liveCatalog);
    downloadHub.updateCatalog(liveCatalog);
  });
}

mount();
