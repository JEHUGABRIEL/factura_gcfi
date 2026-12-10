import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  build: {
    // react-pdf est isolé dans son propre chunk (~1,27 Mo minifié : moteur PDF,
    // polices et yoga-layout). Son poids est assumé : il n'est chargé que par
    // les écrans qui produisent un PDF.
    chunkSizeWarningLimit: 2500,
    rollupOptions: {
      output: {
        // react-pdf (rendu PDF + polices) pèse l'essentiel du bundle et n'est
        // utilisé que par le bouton « PDF » d'une facture : le sortir dans son
        // propre fichier évite de le re-télécharger à chaque changement de
        // l'application (l'index retombe à ~636 ko).
        // Rolldown n'accepte que la forme fonction (pas l'objet de Rollup).
        manualChunks(moduleId) {
          return moduleId.includes('node_modules/@react-pdf')
            ? 'react-pdf'
            : undefined
        },
      },
    },
  },
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      devOptions: {
        enabled: true,
      },
      manifest: {
        name: 'Factura GCFI-Telecom',
        short_name: 'Factura GCFI',
        theme_color: '#0A0A0A',
        background_color: '#FFFFFF',
        display: 'standalone',
        icons: [
          {
            // Générées par `npm run icons` depuis public/logo.svg.
            src: 'pwa-192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'pwa-512.png',
            sizes: '512x512',
            type: 'image/png',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/[a-z0-9-]+\.supabase\.co\/.*/i,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'supabase-cache',
              networkTimeoutSeconds: 5,
            },
          },
        ],
      },
    }),
  ],
})
