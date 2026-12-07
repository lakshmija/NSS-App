import type { ManifestOptions } from 'vite-plugin-pwa';

/**
 * Web app manifest. Everything referenced here is served from the app's own
 * origin, so the installed PWA keeps working with the network switched off.
 */
export const manifest = {
  id: '/',
  name: 'NSS',
  short_name: 'NSS',
  description:
    'A fully local, offline-first starter PWA built with Google Material Design 3.',
  lang: 'en',
  dir: 'ltr',
  start_url: '/',
  scope: '/',
  display: 'standalone',
  display_override: ['standalone', 'minimal-ui'],
  orientation: 'portrait-primary',
  theme_color: '#6750A4',
  background_color: '#FEF7FF',
  categories: ['productivity', 'utilities'],
  icons: [
    {
      src: 'icons/icon-192.png',
      sizes: '192x192',
      type: 'image/png',
      purpose: 'any',
    },
    {
      src: 'icons/icon-512.png',
      sizes: '512x512',
      type: 'image/png',
      purpose: 'any',
    },
    {
      src: 'icons/maskable-192.png',
      sizes: '192x192',
      type: 'image/png',
      purpose: 'maskable',
    },
    {
      src: 'icons/maskable-512.png',
      sizes: '512x512',
      type: 'image/png',
      purpose: 'maskable',
    },
  ],
  shortcuts: [
    {
      name: 'Add a task',
      short_name: 'Add task',
      description: 'Open the task list to add something new',
      url: '/#/tasks',
      icons: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
    },
    {
      name: 'Settings',
      short_name: 'Settings',
      description: 'Theme, install and storage options',
      url: '/#/settings',
      icons: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
    },
  ],
} satisfies Partial<ManifestOptions>;

/**
 * Workbox configuration. The generated service worker precaches the entire
 * build output, so after the first visit every route, font and icon is served
 * from the cache with no network access required.
 */
export const workbox = {
  globPatterns: ['**/*.{js,css,html,svg,png,ico,woff,woff2}'],
  // The PWA plugin adds the manifest and its icons automatically; ignoring
  // them here avoids duplicate precache entries.
  globIgnores: ['**/swe-worker-*.js', 'icons/*.png'],
  navigateFallback: '/index.html',
  cleanupOutdatedCaches: true,
  clientsClaim: true,
  skipWaiting: false,
  maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
};
