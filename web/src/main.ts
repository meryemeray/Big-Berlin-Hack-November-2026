import './styles/tokens.css';
import './styles/main.css';

import { h, wireGlassPointerLight } from './lib/dom.ts';
import { detectPlatform } from './lib/platform.ts';
import { createFallbackCatalog, fetchReleaseCatalog } from './lib/releases.ts';
import { createDownloadHub } from './sections/download-hub.ts';
import {
  createBenchmarksSection,
  createHowItWorksSection,
  createMacroIndexSection,
  createTrustAndFooter,
} from './sections/evidence.ts';
import { createHero, createTopbar } from './sections/hero.ts';
import { createPlaygroundSection } from './sections/playground.ts';

const THEME_STORAGE_KEY = 'nutriguard:theme';

function resolveInitialTheme(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Ignore storage errors in restricted contexts.
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function applyTheme(theme: 'light' | 'dark'): void {
  document.documentElement.dataset.theme = theme;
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
    applyTheme(currentTheme);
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
    createMacroIndexSection(),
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
