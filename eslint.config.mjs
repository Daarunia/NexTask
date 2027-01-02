import js from '@eslint/js'
import prettier from 'eslint-config-prettier'
import vue from 'eslint-plugin-vue'
import { defineConfig } from 'eslint/config'
import globals from 'globals'
import tseslint from 'typescript-eslint'

/**
 * Règles qui ont besoin des types : les promesses oubliées, que tsc ne signale pas.
 * Le tsconfig est nommé explicitement, src/core étant compilé par celui du main.
 *
 * @param {string} tsconfig chemin du tsconfig qui couvre les fichiers
 */
const typed = (tsconfig) => ({
  languageOptions: {
    parserOptions: {
      project: tsconfig,
      tsconfigRootDir: import.meta.dirname,
      extraFileExtensions: ['.vue'],
    },
  },
  rules: {
    '@typescript-eslint/no-floating-promises': [
      'error',
      // nextTick(() => …) sans attente : idiome Vue pour agir après le rendu
      { allowForKnownSafeCalls: [{ from: 'package', name: 'nextTick', package: '@vue/runtime-core' }] },
    ],
    '@typescript-eslint/no-misused-promises': 'error',
  },
})

export default defineConfig(
  {
    ignores: [
      '**/node_modules/',
      '**/generated/',
      '.claude/',
      '.scannerwork/',
      'build/',
      'coverage/',
      'dist/',
      'mobile/android/',
      'docs/',
      'specs/',
      'test-results/',
      'types/components.d.ts',
    ],
  },

  js.configs.recommended,
  tseslint.configs.recommended,
  vue.configs['flat/essential'],

  {
    rules: {
      // Préfixe _ : inutilisé volontairement (champ écarté par déstructuration, argument imposé)
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      // Pages et composants nommés d'un seul mot (Home, Kanban…), importés et jamais globaux
      'vue/multi-word-component-names': 'off',
    },
  },

  {
    files: ['**/*.vue'],
    languageOptions: { parserOptions: { parser: tseslint.parser } },
    // Déjà vérifié par vue-tsc, qui connaît les types du DOM
    rules: { 'no-undef': 'off' },
  },

  { files: ['*.{js,mjs,ts}', 'scripts/**'], languageOptions: { globals: globals.node } },
  {
    files: ['src/main/**/*.ts', 'src/core/**/*.ts'],
    ignores: ['src/main/preload/**'],
    ...typed('src/main/tsconfig.json'),
  },
  { files: ['src/server/**/*.ts'], ...typed('src/server/tsconfig.json') },
  { files: ['src/main/preload/**/*.ts'], ...typed('src/main/preload/tsconfig.json') },
  { files: ['src/{renderer,mobile}/**/*.{ts,vue}'], ...typed('src/renderer/tsconfig.json') },
  { files: ['tests/**/*.ts'], ...typed('tests/tsconfig.json') },
  { files: ['scripts/**/*.ts'], ...typed('scripts/tsconfig.json') },

  {
    files: ['tests/**/*.ts'],
    rules: {
      // Réponses JSON de l'API et ponts du preload lus dans la page, sans type côté test
      '@typescript-eslint/no-explicit-any': 'off',
      // Playwright impose de déstructurer le premier argument d'une fixture, même vide
      'no-empty-pattern': ['error', { allowObjectPatternsAsParameters: true }],
    },
  },

  // Prettier garde la main sur la mise en forme
  prettier,
)
