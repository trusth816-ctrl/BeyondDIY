// After `expo export --platform web`, fonts and icons sit deep inside
// dist/assets/node_modules/... Netlify (and some other hosts) skip folders called
// node_modules, and also drop some of the deep package folders, so icons go missing.
// This script moves every one of those files into one flat folder, dist/assets/lib,
// and updates the addresses in the built files. File names already contain a
// content hash, so they stay unique.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, relative, sep } from 'node:path';

const dist = join(process.cwd(), 'dist');
const deep = join(dist, 'assets', 'node_modules');
const flat = join(dist, 'assets', 'lib');

function fail(msg) {
  console.error(msg);
  process.exit(1);
}
if (!existsSync(dist)) fail('No dist folder. Run the web build first.');
if (!existsSync(deep)) fail('Nothing to fix: dist/assets/node_modules is missing. Delete dist and build again.');
if (existsSync(flat)) fail('dist/assets/lib already exists. Delete the dist folder and build again.');

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? files(p) : [p];
  });
}

// 1. Move each file to the flat folder, remembering old → new address.
mkdirSync(flat, { recursive: true });
const moves = new Map();
for (const p of files(deep)) {
  const name = basename(p);
  const target = join(flat, name);
  if (existsSync(target)) fail(`Two files share the name ${name}. Tell your developer.`);
  renameSync(p, target);
  moves.set('/' + relative(dist, p).split(sep).join('/'), '/assets/lib/' + name);
}
rmSync(deep, { recursive: true, force: true });

// 2. Rewrite the addresses in the built code (longest first, so no partial matches).
const pairs = [...moves.entries()].sort((a, b) => b[0].length - a[0].length);
let changed = 0;
for (const p of files(dist)) {
  if (!/\.(js|html|css|json|map)$/.test(p)) continue;
  const text = readFileSync(p, 'utf8');
  let next = text;
  for (const [from, to] of pairs) if (next.includes(from)) next = next.split(from).join(to);
  if (next !== text) {
    writeFileSync(p, next);
    changed++;
  }
}

// 3. Check nothing still points at the old place.
for (const p of files(dist)) {
  if (/\.(js|html|css)$/.test(p) && readFileSync(p, 'utf8').includes('/assets/node_modules/')) {
    fail(`Still pointing at the old folder: ${relative(dist, p)}. Tell your developer.`);
  }
}
console.log(`Web build ready for Netlify: ${moves.size} font and icon files moved to assets/lib (${changed} files updated).`);
