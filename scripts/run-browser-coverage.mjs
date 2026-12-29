import { spawnSync } from 'node:child_process';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { resolve, basename, dirname, relative } from 'node:path';
import { reconcileCoverage } from './coverage-inventory.mjs';
import { createRequire } from 'node:module';
import { collectFiles, summarizeBrowserCoverage } from './browser-coverage.mjs';

const require = createRequire(import.meta.url);
const resultRoot = resolve('test-results/browser-coverage');
const outputRoot = resolve('coverage/browser');
await rm(outputRoot, { recursive: true, force: true });
const cli = require.resolve('@playwright/test/cli');
const run = spawnSync(process.execPath, [
  cli, 'test', '--reporter=dot,json', '--output=' + resultRoot,
], {
  env: { ...process.env, PALMUI_BROWSER_COVERAGE: '1', PLAYWRIGHT_JSON_OUTPUT_FILE: resolve(resultRoot, 'run.json') },
  stdio: 'inherit',
});
if (run.error) throw run.error;
if (run.status !== 0) process.exit(run.status ?? 1);
const files = await collectFiles(resultRoot, path => basename(path) === 'browser-coverage.json');
const { suites } = JSON.parse(await readFile(resolve(resultRoot, 'run.json'), 'utf8'));
const ids = await Promise.all(files.map(path => readFile(resolve(dirname(path), 'test-id.txt'), 'utf8')));
const browserRoot = resolve('tests/browser');
const specs = await collectFiles(browserRoot, path => path.endsWith('.spec.mjs'));
const inventory = reconcileCoverage(suites, ids, specs.map(path => relative(browserRoot, path).replaceAll('\\', '/')));
const captures = await Promise.all(files.map(async path => JSON.parse(await readFile(path, 'utf8'))));
const report = await summarizeBrowserCoverage(captures, resolve('dist'), outputRoot, { allowUnobserved: true });
await writeFile(resolve(outputRoot, 'inventory.json'), JSON.stringify(inventory, null, 2));
console.table(report.modules.map(row => ({ file: row.file, lines: row.lines.pct, functions: row.functions.pct, 'V8 blocks': row.v8Blocks.pct })));
if (report.unobservedModules.length) console.log('UNOBSERVED_MODULES ' + JSON.stringify(report.unobservedModules));
console.log('BROWSER_COVERAGE ' + JSON.stringify(report));
