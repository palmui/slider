// The coverage lane has one Chromium project, with exactly one capture per passing test.
export function reconcileCoverage(suites, testIds, files) {
  function flatten(items) {
    return items.flatMap(suite => [...suite.specs, ...flatten(suite.suites ?? [])]);
  }
  const specs = flatten(suites);
  const pending = new Set(testIds);
  if (pending.size !== testIds.length) throw new Error('Duplicate browser coverage capture');
  const tests = [], skipped = [];
  for (const { id, file, line, title, tests: runs } of specs) {
    const test = { id, file, line, title };
    if (runs.length !== 1) throw new Error('Expected one Chromium run for ' + title);
    if (runs[0].status === 'skipped') { skipped.push(test); continue; }
    if (runs[0].status !== 'expected' || runs[0].results.at(-1)?.status !== 'passed') {
      throw new Error('Expected a clean pass for ' + title);
    }
    if (!pending.delete(id)) throw new Error('Missing capture for ' + file + ' / ' + title);
    tests.push(test);
  }
  if (pending.size) throw new Error('Unexpected browser capture ' + [...pending][0]);
  const selected = new Set(specs.map(spec => spec.file));
  return { tests, skipped, excludedFiles: files.filter(file => !selected.has(file)).sort() };
}
