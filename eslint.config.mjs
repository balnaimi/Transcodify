import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import eslintConfigPrettier from 'eslint-config-prettier'
import globals from 'globals'

export default tseslint.config(
  {
    ignores: [
      'out/**',
      'dist/**',
      'release/**',
      'node_modules/**',
      'coverage/**',
      'build/**',
      '.cache/**',
      '.chrome/**',
      '.electron-cache/**',
      '.npm-cache/**',
      '.shots/**',
      'tests/.tmp/**',
      'tests/.visual/**',
      'site/assets/**'
    ]
  },
  {
    files: ['**/*.mjs', '**/*.cjs'],
    languageOptions: { globals: globals.node }
  },
  {
    files: ['site/**/*.js'],
    languageOptions: { globals: globals.browser, sourceType: 'module' }
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  eslintConfigPrettier
)
