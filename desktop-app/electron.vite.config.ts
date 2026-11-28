import { resolve } from 'node:path';
import { defineConfig } from 'electron-vite';
import type { ConfigEnv, Plugin } from 'vite';

/** Repo root: the renderer imports the extension's design tokens and the team's `shared/`. */
const repoRoot = resolve(import.meta.dirname, '..');

/**
 * Strict CSP for the renderer. Dev needs inline styles for Vite's CSS hot reload;
 * production loads everything from files.
 */
function contentSecurityPolicy(command: ConfigEnv['command']): Plugin {
  const styleSrc = command === 'serve' ? "'self' 'unsafe-inline'" : "'self'";
  const policy = [
    "default-src 'none'",
    "script-src 'self'",
    `style-src ${styleSrc}`,
    "img-src 'self' data:",
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
  return {
    name: 'nutriguard:csp',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: policy },
        injectTo: 'head-prepend',
      },
    ],
  };
}

export default defineConfig(({ command }) => ({
  main: {},
  preload: {
    build: {
      // Sandboxed preload scripts must be CommonJS.
      rolldownOptions: { output: { format: 'cjs', entryFileNames: '[name].cjs' } },
    },
  },
  renderer: {
    plugins: [contentSecurityPolicy(command)],
    server: { fs: { allow: [repoRoot] } },
  },
}));
