// Compiles the TypeScript computation modules (src/core/*.ts) to gen/*.js with esbuild.
//  • shared modules (browser + Node): an IIFE that defines the same global the old .js file did (window.AN, …)
//    and also sets module.exports, so the legacy renderer scripts, Electron main and the unit tests use them unchanged
//  • Node-only modules: CommonJS
// Runs automatically before vite builds, npm test and npm start (see package.json / vite/app-plugin.mjs).
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SHARED = { analysis: 'AN', bounce: 'BOUNCE', mm: 'MM', journal: 'JOURNAL' };
export const NODE_ONLY = ['ea-version', 'mt5-protocol', 'drawings-io', 'pine-export', 'money', 'journal-insights', 'alert-rules', 'risk-rules', 'offline-sync', 'mt5-drawings', 'bar-close', 'data-trust', 'backtest-stats', 'mtf-link', 'layout', 'candles', 'drawing-ops', 'symbol-catalog', 'mt5-trade', 'remote-proto', 'remote-client-core'];

// Node-only modules that are a folder (src/core/<name>/index.ts → gen/<name>.js)
export const NODE_DIRS = ['indicators'];

export async function buildCore({ quiet = false } = {}) {
  const out = path.join(root, 'gen');
  fs.mkdirSync(out, { recursive: true });
  /** @type {import('esbuild').BuildOptions} */
  const common = { bundle: true, target: 'es2022', logLevel: 'error', legalComments: 'none', charset: 'utf8' };
  await Promise.all([
    ...Object.entries(SHARED).map(([name, globalName]) => build({
      ...common, entryPoints: [path.join(root, 'src/core', name + '.ts')], outfile: path.join(out, name + '.js'),
      format: 'iife', globalName, platform: 'neutral',
      banner: { js: `// GENERATED from src/core/${name}.ts by scripts/build-core.mjs — do not edit` },
      // plain object (not an esbuild namespace with getters) + CommonJS export for Node
      footer: { js: `${globalName} = Object.assign({}, ${globalName});\nif (typeof module !== 'undefined' && module.exports) module.exports = ${globalName};` },
    })),
    ...NODE_ONLY.map((name) => build({
      ...common, entryPoints: [path.join(root, 'src/core', name + '.ts')], outfile: path.join(out, name + '.js'),
      format: 'cjs', platform: 'node',
      banner: { js: `// GENERATED from src/core/${name}.ts by scripts/build-core.mjs — do not edit` },
    })),
    ...NODE_DIRS.map((name) => build({
      ...common, entryPoints: [path.join(root, 'src/core', name, 'index.ts')], outfile: path.join(out, name + '.js'),
      format: 'cjs', platform: 'node',
      banner: { js: `// GENERATED from src/core/${name}/index.ts by scripts/build-core.mjs — do not edit` },
    })),
    // scripts injected into VCG WebTrader (src/vcg-inject.ts) — Android / web builds only. CommonJS copy for the Node
    // tests in gen/test-only/, which the desktop packages leave out (package.json): no VCG code ships on desktop.
    build({ ...common, entryPoints: [path.join(root, 'src/vcg-inject.ts')], outfile: path.join(out, 'test-only', 'vcg-inject.js'), format: 'cjs', platform: 'node',
      banner: { js: '// GENERATED from src/vcg-inject.ts by scripts/build-core.mjs — do not edit (tests only, not packaged)' } }),
    buildMain(common),
  ]);
  // files of earlier builds that must not end up in a desktop package any more (VCG WebTrader window / scripts)
  for (const f of ['vcg-inject.js', 'vcg-inject.d.ts', 'main/trader-preload.js', 'main/trader-preload.d.ts']) fs.rmSync(path.join(out, f), { force: true });
  writeStubs(out);
  if (!quiet) console.log('gen/ built:', [...Object.keys(SHARED), ...NODE_ONLY, ...MAIN_ENTRIES.map((n) => 'main/' + n), 'main/price-tracker-mcp'].join(', '));
}

// Electron main process (src/main/*.ts) → gen/main/*.js, CommonJS, one bundled file per entry:
//  • main.js           — package.json "main"; finds the app files (dist-renderer, mt5/, assets/) two folders up
//  • preload.js        — sandboxed preload: must be a single file that only requires 'electron'
//  • price-tracker-mcp.js — the Claude MCP server (standalone, no dependencies; run with ELECTRON_RUN_AS_NODE=1)
//  • logger, api, mt5, mt5-accounts, mt5-auto, journal-store, ea-update, notify, trade-run — the same modules on their own, for the unit tests
// (no VCG WebTrader window or scripts: the desktop app reads prices from MT5 only)
export const MAIN_ENTRIES = ['main', 'preload', 'logger', 'api', 'mt5', 'mt5-accounts', 'mt5-auto', 'mt5-bottle', 'journal-store', 'journal-notes', 'ea-update', 'notify', 'trade-run', 'app-update', 'remote-store', 'remote'];
/** @param {import('esbuild').BuildOptions} common */
async function buildMain(common) {
  const out = path.join(root, 'gen', 'main');
  fs.mkdirSync(out, { recursive: true });
  /** @type {import('esbuild').BuildOptions} */
  const node = { ...common, format: 'cjs', platform: 'node', target: 'node20', external: ['electron'] };
  await Promise.all([
    ...MAIN_ENTRIES.map((name) => build({ ...node, entryPoints: [path.join(root, 'src/main', name + '.ts')], outfile: path.join(out, name + '.js'),
      banner: { js: `// GENERATED from src/main/${name}.ts by scripts/build-core.mjs — do not edit` } })),
    build({ ...node, entryPoints: [path.join(root, 'src/mcp/price-tracker-mcp.ts')], outfile: path.join(out, 'price-tracker-mcp.js'),
      banner: { js: '#!/usr/bin/env node\n// GENERATED from src/mcp/price-tracker-mcp.ts by scripts/build-core.mjs — do not edit' } }),
  ]);
}

// gen/**/*.d.ts: each generated file is typed as the TypeScript module it was built from, so the type check
// of the tests and scripts (tsconfig.tools.json) sees real types instead of re-checking the generated code
/** @param {string} out */
function writeStubs(out) {
  /** @param {string} file @param {string} src */
  const stub = (file, src) => {
    const rel = path.relative(path.dirname(file), path.join(root, src)).split(path.sep).join('/').replace(/\.ts$/, '');
    fs.writeFileSync(file.replace(/\.js$/, '.d.ts'), `// GENERATED by scripts/build-core.mjs — types of ${src}\ndeclare const m: typeof import('${rel}');\nexport = m;\n`);
  };
  for (const n of [...Object.keys(SHARED), ...NODE_ONLY]) stub(path.join(out, n + '.js'), `src/core/${n}.ts`);
  for (const n of NODE_DIRS) stub(path.join(out, n + '.js'), `src/core/${n}/index.ts`);
  stub(path.join(out, 'test-only', 'vcg-inject.js'), 'src/vcg-inject.ts');
  for (const n of MAIN_ENTRIES) stub(path.join(out, 'main', n + '.js'), `src/main/${n}.ts`);
  stub(path.join(out, 'main', 'price-tracker-mcp.js'), 'src/mcp/price-tracker-mcp.ts');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) buildCore().catch((e) => { console.error(e); process.exit(1); });
