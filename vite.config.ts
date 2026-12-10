import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { createManifest, createWorkbox } from './pwa.config.ts';

const pkg = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
) as { version: string };

// GitHub Pages project sites are served from /<repository>/. The deployment
// workflow sets GITHUB_PAGES_BASE; local builds and previews keep using '/'.
const deploymentBase = process.env.GITHUB_PAGES_BASE?.trim() || '/';

export default defineConfig({
  base: deploymentBase,
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  server: {
    port: 5173,
    host: true,
  },
  preview: {
    port: 4173,
    host: true,
  },
  build: {
    target: 'es2022',
    cssCodeSplit: false,
  },
  plugins: [
    VitePWA({
      registerType: 'prompt',
      injectRegister: null,
      manifestFilename: 'manifest.webmanifest',
      manifest: createManifest(deploymentBase),
      workbox: createWorkbox(deploymentBase),
    }),
  ],
});
