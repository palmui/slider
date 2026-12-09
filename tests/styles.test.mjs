import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

test('all supported component styles resolve through public package exports and are imported once', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  const required = ["slider.css"]
  const published = Object.keys(pkg.exports).filter(key => key.endsWith('.css') && key !== './styles.css').map(key => key.slice(2))
  for (const name of required) assert.ok(published.includes(name), 'Missing public CSS entry: ' + name)
  const entryUrl = import.meta.resolve('@palmui/slider/styles.css')
  const entry = readFileSync(new URL(entryUrl), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  const imports = [...entry.matchAll(/@import\s+(?:url\(\s*)?(['"])([^'"]+)\1\s*\)?\s*;/g)].map(match => new URL(match[2], entryUrl).href)
  const targets = published.map(name => {
    const url = import.meta.resolve('@palmui/slider/' + name)
    const css = readFileSync(new URL(url), 'utf8')
    assert.ok(css.trim().length, 'Empty public CSS entry: ' + name)
    return url
  })
  assert.equal(new Set(targets).size, targets.length, 'Duplicate stylesheet export targets')
  assert.deepEqual(imports.sort(), targets.sort(), 'Aggregate CSS must import every public stylesheet exactly once')
})
