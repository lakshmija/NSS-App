import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createManifest, createWorkbox, manifest, workbox } from '../pwa.config';

const publicDir = resolve(__dirname, '..', 'public');

function pngDimensions(path: string): { width: number; height: number } {
  const buffer = readFileSync(path);
  const signature = buffer.subarray(0, 8);
  expect(signature).toEqual(
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  );
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
  };
}

describe('web app manifest', () => {
  it('has the fields browsers require for installability', () => {
    expect(manifest.name).toBe('NSS Officer Desk');
    expect(manifest.short_name).toBe('NSS Desk');
    expect(manifest.description).toContain('offline');
    expect(manifest.start_url).toBe('/');
    expect(manifest.scope).toBe('/');
    expect(manifest.display).toBe('standalone');
    expect(manifest.id).toBe('/');
    expect(manifest.lang).toBe('en');
  });

  it('uses valid M3 theme colours', () => {
    expect(manifest.theme_color).toMatch(/^#[0-9a-f]{6}$/i);
    expect(manifest.background_color).toMatch(/^#[0-9a-f]{6}$/i);
    expect(manifest.theme_color).toBe('#6750A4');
    expect(manifest.background_color).toBe('#FEF7FF');
  });

  it('ships 192/512 any and maskable icons at real pixel sizes', () => {
    const icons = manifest.icons ?? [];
    const purposes = icons.map((iconOption) => ({
      ...iconOption,
      purpose: String(iconOption.purpose),
    }));

    for (const size of ['192x192', '512x512']) {
      expect(
        purposes.some(
          (entry) => entry.sizes === size && entry.purpose.includes('any'),
        ),
      ).toBe(true);
      expect(
        purposes.some(
          (entry) =>
            entry.sizes === size && entry.purpose.includes('maskable'),
        ),
      ).toBe(true);
    }

    for (const entry of icons) {
      expect(entry.type).toBe('image/png');
      expect(entry.src).not.toMatch(/^https?:/);
      const match = /^(\d+)x(\d+)$/.exec(entry.sizes ?? '');
      expect(match).not.toBeNull();
      const dimensions = pngDimensions(
        resolve(publicDir, entry.src as string),
      );
      expect(dimensions.width).toBe(Number(match?.[1]));
      expect(dimensions.height).toBe(Number(match?.[2]));
    }
  });

  it('provides an apple touch icon, favicon and module shortcuts', () => {
    expect(pngDimensions(resolve(publicDir, 'apple-touch-icon.png'))).toEqual({
      width: 180,
      height: 180,
    });
    expect(readFileSync(resolve(publicDir, 'favicon.svg'), 'utf8')).toContain(
      '<svg',
    );
    expect(manifest.shortcuts?.length).toBeGreaterThanOrEqual(2);
    for (const shortcut of manifest.shortcuts ?? []) {
      expect(shortcut.url).toMatch(/^\/#\//);
    }
    expect(manifest.shortcuts?.map((shortcut) => shortcut.url)).toContain(
      '/#/dashboard',
    );
    expect(manifest.shortcuts?.map((shortcut) => shortcut.url)).toContain(
      '/#/settings',
    );
  });

  it('precaches the full app shell for offline use', () => {
    expect(workbox.globPatterns.join(' ')).toContain('js');
    expect(workbox.globPatterns.join(' ')).toContain('css');
    expect(workbox.globPatterns.join(' ')).toContain('html');
    expect(workbox.globPatterns.join(' ')).toContain('woff2');
    expect(workbox.navigateFallback).toBe('/index.html');
    expect(workbox.cleanupOutdatedCaches).toBe(true);
  });

  it('moves the manifest scope, shortcuts and fallback under a Pages base path', () => {
    const pagesManifest = createManifest('/NSS-App/');
    const pagesWorkbox = createWorkbox('/NSS-App/');

    expect(pagesManifest.id).toBe('/NSS-App/');
    expect(pagesManifest.start_url).toBe('/NSS-App/');
    expect(pagesManifest.scope).toBe('/NSS-App/');
    expect(pagesManifest.shortcuts?.map((shortcut) => shortcut.url)).toContain(
      '/NSS-App/#/dashboard',
    );
    expect(pagesWorkbox.navigateFallback).toBe('/NSS-App/index.html');
  });
});
