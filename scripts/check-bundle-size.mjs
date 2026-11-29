// Bundle size checks of the web build (NFR5.4, NFR5.9):
// 1. the whole build is at most 200 KB gzip;
// 2. the main bundle (the entry script and stylesheet that index.html loads) grows at most
//    10 KB gzip over scripts/bundle-baseline.json, which only an approved delivery updates;
// 3. U3 (NFR5.13): the phase sound sounds/phase.ogg exists and weighs at most 20 KB. It is
//    loaded apart, on the first interaction, so it does not count in the bundle above.
// Usage: node scripts/check-bundle-size.mjs web/dist
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

export const LIMIT_BYTES = 200 * 1024;
export const MAIN_GROWTH_LIMIT_BYTES = 10 * 1024;
export const SOUND_LIMIT_BYTES = 20 * 1024;
const SOUND_PATH = 'sounds/phase.ogg';
const COUNTED = new Set(['.js', '.css', '.html']);
const BASELINE_PATH = fileURLToPath(new URL('./bundle-baseline.json', import.meta.url));

function listFiles(directory) {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    return statSync(path).isDirectory() ? listFiles(path) : [path];
  });
}

const kb = (bytes) => `${(bytes / 1024).toFixed(1).padStart(8)} KB`;
const gzipSize = (file) => gzipSync(readFileSync(file)).length;

/** Paths (relative to the dist root) of the entry script and stylesheets in index.html. */
export function mainBundleFiles(indexHtml) {
  const found = [];
  const patterns = [
    /<script\b[^>]*type="module"[^>]*\ssrc="\/?([^"]+)"/g,
    /<link\b[^>]*rel="stylesheet"[^>]*\shref="\/?([^"]+)"/g,
  ];
  for (const pattern of patterns) {
    for (const match of indexHtml.matchAll(pattern)) found.push(match[1]);
  }
  return found;
}

function readBaseline() {
  try {
    const baseline = JSON.parse(readFileSync(BASELINE_PATH, 'utf8'));
    if (!Number.isInteger(baseline.mainBytes) || baseline.mainBytes <= 0) {
      throw new Error('mainBytes must be a positive integer');
    }
    return baseline;
  } catch (error) {
    console.error(`Cannot read ${relative(process.cwd(), BASELINE_PATH)}: ${error.message}`);
    process.exit(2);
  }
}

const root = process.argv[2];
if (!root) {
  console.error('usage: node scripts/check-bundle-size.mjs <dist-directory>');
  process.exit(2);
}

let files;
let indexHtml;
try {
  files = listFiles(root).filter((file) => COUNTED.has(extname(file)));
  indexHtml = readFileSync(join(root, 'index.html'), 'utf8');
} catch (error) {
  console.error(`Cannot read ${root}: ${error.message}`);
  process.exit(2);
}
if (files.length === 0) {
  console.error(`No .js, .css or .html files under ${root}: was the build run?`);
  process.exit(2);
}

let total = 0;
for (const file of files) {
  const size = gzipSize(file);
  total += size;
  console.log(`${kb(size)}  ${relative(root, file)}`);
}
const totalOk = total <= LIMIT_BYTES;
console.log(`${kb(total)}  total gzip (limit 200 KB): ${totalOk ? 'OK' : 'TOO LARGE'}`);

const mainFiles = mainBundleFiles(indexHtml);
if (mainFiles.length === 0) {
  console.error('index.html loads no entry script or stylesheet: cannot measure the main bundle.');
  process.exit(2);
}
const baseline = readBaseline();
const mainBytes = mainFiles.reduce((sum, file) => sum + gzipSize(join(root, file)), 0);
const growth = mainBytes - baseline.mainBytes;
const growthOk = growth <= MAIN_GROWTH_LIMIT_BYTES;
console.log(
  `${kb(mainBytes)}  main bundle gzip (${mainFiles.join(', ')}); ` +
    `baseline ${kb(baseline.mainBytes).trim()}, growth ${(growth / 1024).toFixed(1)} KB ` +
    `(limit 10 KB): ${growthOk ? 'OK' : 'TOO LARGE'}`,
);

let soundBytes;
try {
  soundBytes = statSync(join(root, SOUND_PATH)).size;
} catch (error) {
  console.error(`Cannot read ${SOUND_PATH} in ${root}: ${error.message}`);
  process.exit(2);
}
const soundOk = soundBytes <= SOUND_LIMIT_BYTES;
console.log(`${kb(soundBytes)}  ${SOUND_PATH} (limit 20 KB): ${soundOk ? 'OK' : 'TOO LARGE'}`);
process.exit(totalOk && growthOk && soundOk ? 0 : 1);
