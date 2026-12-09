import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  // `dev-dist` et `.agents` sont des artefacts générés (service worker de dev,
  // stubs d'outillage), pas du code applicatif. Les Edge Functions sont du
  // Deno (global `Deno`, imports `npm:`) : elles ne suivent pas la config
  // navigateur/Node du reste du projet.
  globalIgnores(['dist', 'dev-dist', '.agents', 'supabase/functions']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
    },
  },
])
