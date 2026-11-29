// U4 (plan, point 3; cicd-pipeline.md): writes api/src/http/routes.json from the route table of
// the router, `{ "routes": { "<METHOD> <path>": <needs the JWT authorizer> } }`. The Vitest test
// u4-router.test.ts fails when the file and the router disagree, and the Terraform test of
// infra/app compares the file with the routes declared in api.tf, so a route can no longer be
// missing from API Gateway (the U3 discard gap).
// Usage: node scripts/export-routes.mjs [--check]
//   --check: writes nothing; exits 1 when routes.json is not up to date.
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const ROUTER = fileURLToPath(new URL('../api/src/http/router.ts', import.meta.url));
const OUTPUT = fileURLToPath(new URL('../api/src/http/routes.json', import.meta.url));
// Inside node_modules (ignored by git), so packages such as zod resolve from the workspace.
const BUNDLE = fileURLToPath(
  new URL('../node_modules/.cache/mlc-export-routes/router.mjs', import.meta.url),
);

async function loadRouteTable() {
  // The router is TypeScript with extensionless imports: bundle it (packages stay external),
  // import the bundle, then remove it.
  await build({
    entryPoints: [ROUTER],
    bundle: true,
    packages: 'external',
    platform: 'node',
    format: 'esm',
    target: 'node22',
    outfile: BUNDLE,
    logLevel: 'silent',
  });
  let module;
  try {
    module = await import(`${pathToFileURL(BUNDLE).href}?t=${Date.now()}`);
  } finally {
    rmSync(BUNDLE, { force: true });
  }
  if (typeof module.routeTable !== 'function') {
    throw new Error('api/src/http/router.ts does not export routeTable()');
  }
  return module.routeTable();
}

function render(routes) {
  return `${JSON.stringify({ routes }, null, 2)}\n`;
}

try {
  const expected = render(await loadRouteTable());
  if (process.argv.includes('--check')) {
    let current = '';
    try {
      current = readFileSync(OUTPUT, 'utf8');
    } catch {
      // A missing file is simply out of date.
    }
    if (current !== expected) {
      console.error('api/src/http/routes.json is out of date: run node scripts/export-routes.mjs');
      process.exit(1);
    }
    console.log('api/src/http/routes.json matches the router.');
  } else {
    writeFileSync(OUTPUT, expected);
    console.log(
      `Wrote ${Object.keys(JSON.parse(expected).routes).length} routes to api/src/http/routes.json`,
    );
  }
} catch (error) {
  console.error(`Could not export the routes: ${error.message}`);
  process.exit(2);
}
