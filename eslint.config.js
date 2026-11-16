import js from '@eslint/js'
import prettier from 'eslint-config-prettier'
import reactHooks from 'eslint-plugin-react-hooks'
import { reactRefresh } from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'
import globals from 'globals'
import tseslint from 'typescript-eslint'

export default defineConfig([
  // Vendored React Bits Pro source (react-bits, blocks) is type-checked by tsc but not linted.
  globalIgnores([
    'dist',
    'coverage',
    'playwright-report',
    'test-results',
    'sample-data',
    'src/components/react-bits/**',
    'src/components/blocks/**',
    '.local',
  ]),
  {
    files: ['src/**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite(),
    ],
    languageOptions: { ecmaVersion: 2023, globals: { ...globals.browser, ...globals.worker } },
    rules: {
      'react-hooks/incompatible-library': 'off', // React Compiler is not used; fires on useVirtualizer()
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'cn', message: "Import cn from '@/lib/utils' (it carries the theme config)." },
            { name: 'clsx', message: "Use cn from '@/lib/utils'." },
            { name: 'tailwind-merge', message: "Use cn from '@/lib/utils'." },
            { name: 'react-router-dom', message: "Import from 'react-router'." },
            { name: 'framer-motion', message: "Import from 'motion/react'." },
          ],
        },
      ],
    },
  },
  {
    files: ['src/components/ui/**/*.{ts,tsx}'],
    rules: {
      'react-refresh/only-export-components': 'off',
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "TSTypeReference[typeName.name='ComponentProps'], TSTypeReference[typeName.right.name='ComponentProps']",
          message:
            'React 18: refs are not props. Wrap the component in React.forwardRef and type props with ComponentPropsWithoutRef.',
        },
      ],
    },
  },
  {
    files: ['src/**/*.test.{ts,tsx}', 'src/test/**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.vitest } },
    rules: { 'react-refresh/only-export-components': 'off' },
  },
  {
    files: ['*.config.{js,ts}', 'scripts/**/*.mjs', 'e2e/**/*.ts'],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    languageOptions: { ecmaVersion: 2023, globals: { ...globals.node } },
  },
  prettier,
])
