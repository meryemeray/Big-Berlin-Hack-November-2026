import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/', '.wxt/', 'node_modules/', 'test-results/', 'playwright-report/', '.auth/'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      globals: { ...globals.browser, ...globals.webextensions },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  {
    files: ['src/**'],
    rules: {
      // Guardrail: enforce zero-innerHTML DOM construction across shipped extension code so
      // untrusted social-media captions or model reasons can never inject HTML/scripts.
      'no-restricted-properties': [
        'error',
        { property: 'innerHTML', message: 'Use textContent or overlay/h.ts instead of innerHTML.' },
        { property: 'outerHTML', message: 'Use DOM APIs instead of outerHTML.' },
        {
          property: 'insertAdjacentHTML',
          message: 'Use textContent or overlay/h.ts instead of insertAdjacentHTML.',
        },
      ],
    },
  },
  {
    files: ['scripts/**'],
    languageOptions: { globals: globals.node },
  },
  prettier,
);
