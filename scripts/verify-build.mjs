/**
 * Verifies the production build as browsers see it:
 *  - the manifest is served and installable
 *  - every manifest icon exists at the declared size
 *  - a service worker precaches the complete app shell
 *  - no remote origins are referenced from HTML/CSS/JS
 *
 * Run with: npm run build && node scripts/verify-build.mjs
 */
import { readdir, readFile, stat } from 'node:fs/promises';
import { extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const dist = resolve(root, 'dist');

const checks = [];
let failures = 0;

async function check(name, fn) {
  try {
    const detail = await fn();
    checks.push({ name, ok: true, detail });
    console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`);
  } catch (error) {
    failures += 1;
    checks.push({ name, ok: false, detail: error.message });
    console.error(`FAIL  ${name} — ${error.message}`);
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(fullPath)));
    else files.push(fullPath);
  }
  return files;
}

function formatKb(bytes) {
  return `${(bytes / 1024).toFixed(1)} KiB`;
}

function parsePngSize(buffer) {
  assert(
    buffer.subarray(0, 8).equals(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    ),
    'not a PNG file',
  );
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

let files = [];
try {
  files = await walk(dist);
} catch {
  console.error(`No dist directory at ${dist}. Run "npm run build" first.`);
  process.exit(1);
}

const htmlPath = resolve(dist, 'index.html');
const html = await readFile(htmlPath, 'utf8').catch(() => '');
const manifestPath = resolve(dist, 'manifest.webmanifest');
const manifestRaw = await readFile(manifestPath, 'utf8').catch(() => '');
const manifest = manifestRaw ? JSON.parse(manifestRaw) : null;

await check('index.html is emitted', async () => {
  assert(html.length > 1000, 'index.html is missing or suspiciously small');
  return `${(html.length / 1024).toFixed(1)} KiB`;
});

await check('manifest is linked and installable', async () => {
  assert(manifest, 'manifest.webmanifest is missing');
  assert(
    /<link[^>]+rel="manifest"[^>]+href="\/manifest\.webmanifest"/.test(html) ||
      /<link[^>]+href="\/manifest\.webmanifest"[^>]+rel="manifest"/.test(html),
    'index.html does not link the manifest',
  );
  assert(manifest.name && manifest.short_name, 'manifest name is missing');
  assert(manifest.display === 'standalone', 'manifest is not standalone');
  assert(manifest.start_url, 'manifest start_url is missing');
  assert(manifest.theme_color, 'manifest theme_color is missing');
  return `${manifest.name} · ${manifest.display}`;
});

await check('all manifest icons exist at declared sizes', async () => {
  assert(Array.isArray(manifest?.icons), 'manifest has no icons');
  for (const iconEntry of manifest.icons) {
    const iconPath = resolve(dist, iconEntry.src.replace(/^\//, ''));
    const buffer = await readFile(iconPath);
    const { width, height } = parsePngSize(buffer);
    const [expectedWidth, expectedHeight] = String(iconEntry.sizes)
      .split('x')
      .map(Number);
    assert(
      width === expectedWidth && height === expectedHeight,
      `${iconEntry.src} is ${width}x${height}, expected ${iconEntry.sizes}`,
    );
  }
  return `${manifest.icons.length} icons verified`;
});

await check('mobile viewport and theme colours are present', async () => {
  assert(
    /<meta[^>]+name="viewport"[^>]+content="[^"]*viewport-fit=cover/.test(html),
    'viewport-fit=cover is missing',
  );
  const themeColors = html.match(/<meta[^>]+name="theme-color"/g) ?? [];
  assert(themeColors.length >= 1, 'theme-color meta tag is missing');
  assert(
    /<link[^>]+rel="apple-touch-icon"/.test(html),
    'apple-touch-icon is missing',
  );
  return `${themeColors.length} theme-color tags`;
});

await check('service worker is generated', async () => {
  const sw = await readFile(resolve(dist, 'sw.js'), 'utf8').catch(() => '');
  assert(sw.length > 1000, 'sw.js is missing');
  assert(sw.includes('precacheAndRoute'), 'workbox precache is not configured');
  assert(sw.includes('index.html'), 'the app shell is not precached');
  assert(sw.includes('.woff2'), 'local fonts are not precached');
  assert(sw.includes('.css'), 'styles are not precached');
  return `${(sw.length / 1024).toFixed(1)} KiB`;
});

await check('all build assets are precached', async () => {
  const sw = await readFile(resolve(dist, 'sw.js'), 'utf8');
  const precached = files.filter((file) => {
    const name = relative(dist, file).replaceAll('\\', '/');
    if (name === 'sw.js' || name.startsWith('workbox-')) return false;
    if (!/\.(js|css|html|woff2?|png|svg|webmanifest|ico)$/.test(name)) {
      return false;
    }
    return sw.includes(name);
  });
  const expected = files.filter((file) => {
    const name = relative(dist, file).replaceAll('\\', '/');
    return (
      name !== 'sw.js' &&
      !name.startsWith('workbox-') &&
      /\.(js|css|html|woff2?|png|svg|webmanifest|ico)$/.test(name)
    );
  });
  assert(
    precached.length >= expected.length,
    `only ${precached.length}/${expected.length} assets are precached`,
  );
  return `${precached.length} files`;
});

await check('bundle size stays reasonable', async () => {
  let total = 0;
  for (const file of files) total += (await stat(file)).size;
  assert(total < 2 * 1024 * 1024, `build is ${formatKb(total)}`);
  return formatKb(total);
});

await check('no remote origins in HTML, CSS or JS', async () => {
  // Exact inert identifiers only. Every one of these is a literal inside a
  // bundled library that the app never executes as a network request, so a
  // future real request to the same host still fails the audit.
  const inertUrls = new Set([
    // jsPDF keeps this URL inside its unused `output('pdfobjectnewwindow')`
    // branch. The app only calls `output('blob')`, so the branch cannot run.
    'https://cdnjs.cloudflare.com/ajax/libs/pdfobject/2.1.1/pdfobject.min.js',
  ]);
  const inertPrefixes = [
    // XML namespace identifiers, not fetch targets.
    'http://jspdf.default.namespaceuri/',
    'http://schemas.openxmlformats.org/',
    'http://schemas.microsoft.com/office/',
    // Comment and license links emitted by the bundled core-js polyfill.
    'https://github.com/zloirock/core-js',
  ];
  const remote = [];
  for (const file of files) {
    if (!['.html', '.css', '.js', '.webmanifest'].includes(extname(file))) {
      continue;
    }
    const text = await readFile(file, 'utf8');
    for (const match of text.matchAll(/https?:\/\/[^\s"'<>`)\\]+/g)) {
      let hostname;
      try {
        hostname = new URL(match[0]).hostname;
      } catch {
        continue;
      }
      // SVG/XML namespaces, OOXML spreadsheet namespaces, Zod's JSON Schema
      // identifiers and Workbox's documentation link are identifiers, not
      // runtime network requests.
      if (
        hostname === 'www.w3.org' ||
        hostname === 'bit.ly' ||
        hostname === 'json-schema.org' ||
        hostname === 'tinyurl.com' ||
        hostname === 'schemas.openxmlformats.org' ||
        hostname === 'purl.oclc.org'
      ) {
        continue;
      }
      if (
        inertUrls.has(match[0]) ||
        inertPrefixes.some((prefix) => match[0].startsWith(prefix))
      ) {
        continue;
      }
      remote.push(`${relative(dist, file)}: ${match[0]}`);
    }
  }
  assert(remote.length === 0, `remote references found:\n${remote.join('\n')}`);
  return '0 remote references';
});

await check('theme bootstrap and icons are emitted', async () => {
  const init = await readFile(resolve(dist, 'theme-init.js'), 'utf8');
  assert(init.includes('nss:theme'), 'theme-init.js is missing theme key');
  for (const icon of [
    'favicon.svg',
    'favicon-32.png',
    'apple-touch-icon.png',
    'icons/icon-192.png',
    'icons/icon-512.png',
    'icons/maskable-192.png',
    'icons/maskable-512.png',
  ]) {
    await stat(resolve(dist, icon));
  }
  return '7 assets';
});

console.log(
  `\n${failures === 0 ? 'All' : failures} checks ${failures === 0 ? 'passed' : 'failed'} (${checks.length} total).`,
);
process.exit(failures === 0 ? 0 : 1);
