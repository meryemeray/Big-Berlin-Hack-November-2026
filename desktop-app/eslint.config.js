import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['out/', 'release/', 'node_modules/', 'test-results/', 'playwright-report/'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  {
    files: ['src/renderer/**'],
    languageOptions: { globals: globals.browser },
    rules: {
      // Build UI with createElement/textContent only (team rule, see root README).
      'no-restricted-properties': [
        'error',
        { property: 'innerHTML', message: 'Use createElement + textContent.' },
        { property: 'outerHTML', message: 'Use createElement + textContent.' },
        { property: 'insertAdjacentHTML', message: 'Use createElement + textContent.' },
      ],
    },
  },
  {
    files: ['src/main/**', 'src/preload/**', 'e2e/**', '*.config.ts'],
    languageOptions: { globals: globals.node },
  },
  prettier,
);
