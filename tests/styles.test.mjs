import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
test('CSS entry exports every component stylesheet and resolves local imports', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  const entry = readFileSync(new URL('../styles/index.css', import.meta.url), 'utf8')
  for (const [key, file] of Object.entries(pkg.exports)) {
    if (!key.endsWith('.css')) continue
    const css = readFileSync(new URL('../' + file, import.meta.url), 'utf8')
    assert.ok(css.trim().length)
    if (key !== './styles.css') assert.ok(entry.includes(key))
  }
})
