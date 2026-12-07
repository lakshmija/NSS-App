import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = resolve(root, 'public');
const iconsDir = resolve(publicDir, 'icons');

// Material Symbols "bolt" outline glyph (Apache-2.0, Google Fonts).
const BOLT =
  'm393-165 279-335H492l36-286-253 366h154l-36 255Zm-73 85 40-280H160l360-520h80l-40 320h240L400-80h-80Zm154-396Z';

const PRIMARY = '#6750A4';
const ON_PRIMARY = '#FFFFFF';

/**
 * Build the app mark as an SVG string.
 *
 * @param {object} options
 * @param {number} options.size Canvas size in px.
 * @param {number} options.radius Corner radius in px (0 = full bleed).
 * @param {number} options.scale Glyph size as a fraction of the canvas.
 */
function markSvg({ size, radius, scale }) {
  const box = size * scale;
  const offset = (size - box) / 2;
  // The glyph lives in a 960x960 box with y from -960 to 0.
  const transform = `translate(${offset} ${offset + box}) scale(${box / 960})`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" rx="${radius}" fill="${PRIMARY}"/>
  <g transform="${transform}">
    <path d="${BOLT}" fill="${ON_PRIMARY}"/>
  </g>
</svg>`;
}

async function png(svg, file, size) {
  await sharp(Buffer.from(svg))
    .resize(size, size)
    .png({ compressionLevel: 9 })
    .toFile(file);
  console.log(`  ${file.replace(root + '\\', '').replace(root + '/', '')}`);
}

await mkdir(iconsDir, { recursive: true });

const anyIcon = (size) =>
  markSvg({ size, radius: Math.round(size * 0.22), scale: 0.62 });
const maskableIcon = (size) => markSvg({ size, radius: 0, scale: 0.54 });
const touchIcon = (size) => markSvg({ size, radius: 0, scale: 0.64 });

console.log('Generating PWA icons...');
await png(anyIcon(192), resolve(iconsDir, 'icon-192.png'), 192);
await png(anyIcon(512), resolve(iconsDir, 'icon-512.png'), 512);
await png(maskableIcon(192), resolve(iconsDir, 'maskable-192.png'), 192);
await png(maskableIcon(512), resolve(iconsDir, 'maskable-512.png'), 512);
await png(touchIcon(180), resolve(publicDir, 'apple-touch-icon.png'), 180);
await png(anyIcon(32), resolve(publicDir, 'favicon-32.png'), 32);

await writeFile(
  resolve(publicDir, 'favicon.svg'),
  markSvg({ size: 64, radius: 14, scale: 0.62 }) + '\n',
  'utf8',
);
console.log('  public/favicon.svg');
console.log('Done.');
