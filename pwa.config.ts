import type { ManifestOptions } from 'vite-plugin-pwa';

function normalizedBase(base: string): string {
  if (!base || base === '/') return '/';
  const withLeadingSlash = base.startsWith('/') ? base : `/${base}`;
  return withLeadingSlash.endsWith('/')
    ? withLeadingSlash
    : `${withLeadingSlash}/`;
}

function baseUrl(base: string, path: string): string {
  const root = normalizedBase(base);
  return `${root}${path.replace(/^\/+/, '')}`;
}

/**
 * Web app manifest for a deployment base. Everything referenced here is served
 * from the app's own origin, so the installed PWA keeps working with the network
 * switched off.
 */
export function createManifest(base = '/'): Partial<ManifestOptions> {
  const root = normalizedBase(base);
  return {
    id: root,
    name: 'NSS Officer Desk',
    short_name: 'NSS Desk',
    description:
      'A local-first, offline NSS officer desk for plans, activities, students, attendance and finance.',
    lang: 'en',
    dir: 'ltr',
    start_url: root,
    scope: root,
    display: 'standalone',
    display_override: ['standalone', 'minimal-ui'],
    orientation: 'portrait-primary',
    theme_color: '#6750A4',
    background_color: '#FEF7FF',
    categories: ['productivity', 'education', 'utilities'],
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
        name: 'Dashboard',
        short_name: 'Home',
        description: 'Open the NSS Officer Desk dashboard',
        url: `${root}#/dashboard`,
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
        ],
      },
      {
        name: 'Action Plan',
        short_name: 'Plan',
        description: 'Open the annual action plan placeholder',
        url: `${root}#/action-plan`,
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
        ],
      },
      {
        name: 'Settings',
        short_name: 'Settings',
        description: 'Unit profile, appearance and local storage',
        url: `${root}#/settings`,
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
        ],
      },
    ],
  };
}

/**
 * Workbox configuration. The generated service worker precaches the entire
 * build output, so after the first visit every route, font and icon is served
 * from the cache with no network access required.
 */
export function createWorkbox(base = '/') {
  return {
    globPatterns: ['**/*.{js,css,html,svg,png,ico,woff,woff2}'],
    // The PWA plugin adds the manifest and its icons automatically; ignoring
    // them here avoids duplicate precache entries.
    globIgnores: ['**/swe-worker-*.js', 'icons/*.png'],
    navigateFallback: baseUrl(base, 'index.html'),
    cleanupOutdatedCaches: true,
    clientsClaim: true,
    skipWaiting: false,
    maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
  };
}

/** Default root-hosted manifest and service-worker configuration. */
export const manifest = createManifest('/');
export const workbox = createWorkbox('/');
