import { test, expect } from './coverage-fixture.mjs'
import { setupTrack } from './track-fixture.mjs'

const label = '.palm-ui-slider-track__mark-label'
const bubble = '.palm-ui-slider-track__bubble'
const words = ['Very low', 'Low', 'Medium', 'High', 'Very high']

async function inspect(page, selector) {
  return page.locator(selector).evaluateAll(elements => {
    const rects = []
    const issues = []
    const overlap = (a, b) => a.left < b.right - .5 && b.left < a.right - .5
      && a.top < b.bottom - .5 && b.top < a.bottom - .5
    const track = document.querySelector('#track').getBoundingClientRect()
    const header = document.querySelector('.palm-ui-slider-track__header').getBoundingClientRect()
    for (const el of elements) {
      if (Number(getComputedStyle(el).opacity) === 0) continue
      const box = el.getBoundingClientRect()
      const range = document.createRange()
      range.selectNodeContents(el)
      if (box.left < 0 || box.right > innerWidth || box.left < track.left - 1 || box.right > track.right + 1
        || el.scrollWidth > el.clientWidth + 1
        || [...range.getClientRects()].some(r => r.left < box.left - 1 || r.right > box.right + 1
          || r.top < box.top - 1 || r.bottom > box.bottom + 1)) issues.push('clipped ' + el.textContent)
      if ([header, ...rects].some(other => overlap(box, other))) issues.push('overlap ' + el.textContent)
      if (el.tagName === 'BUTTON' && document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) !== el) {
        issues.push('covered ' + el.textContent)
      }
      rects.push(box)
    }
    return { visible: rects.length, issues }
  })
}

async function resize(page, width, font) {
  await page.setViewportSize({ width: Math.max(320, width + 32), height: 1100 })
  await page.evaluate(({ width, font }) => {
    document.getElementById('track').style.width = width + 'px'
    document.documentElement.style.fontSize = font + 'px'
    return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  }, { width, font })
}

for (const dir of ['ltr', 'rtl']) for (const orientation of ['horizontal', 'vertical']) {
  const title = orientation + ' ' + dir
  test('marks fit through changes of width and font ' + title, async ({ page }) => {
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    for (const descriptive of [true, false]) {
      const marks = [0, 25, 50, 75, 100].map((value, i) => [value, descriptive ? words[i] : String(value)])
      await setupTrack(page, { values: [10], orientation, dir, marks })
      for (const width of [180, 288, 640]) for (const font of [16, 32]) {
        await resize(page, width, font)
        expect.soft(await inspect(page, label), [descriptive, width, font].join(' ')).toEqual({ visible: 5, issues: [] })
      }
      for (const i of [0, 4]) {
        await page.locator(label).nth(i).press('Enter')
        expect(await page.evaluate(() => track.value)).toEqual([marks[i][0]])
      }
    }
    expect(errors).toEqual([])
  })

  test('each densely grouped mark owns its center and keyboard action ' + title, async ({ page }) => {
    const marks = [48, 50, 52].map(value => [value, String(value)])
    await setupTrack(page, { values: [10], orientation, dir, marks })
    await resize(page, 288, 16)
    expect.soft(await inspect(page, label)).toEqual({ visible: 3, issues: [] })
    const middle = await page.locator(label).nth(1).boundingBox()
    const rail = await page.locator('#rail').boundingBox()
    const center = box => orientation === 'horizontal' ? box.x + box.width / 2 : box.y + box.height / 2
    expect(Math.abs(center(middle) - center(rail))).toBeLessThan(1)
    for (const [i, [value]] of marks.entries()) {
      const button = page.locator(label).nth(i)
      const box = await button.boundingBox()
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
      expect.soft(await page.evaluate(() => track.value)).toEqual([value])
      await page.evaluate(() => track.setValue([10]))
      await button.press('Space')
      expect(await page.evaluate(() => track.value)).toEqual([value])
      await page.evaluate(() => track.setValue([10]))
    }
    const changes = [[48], [48], [50], [50], [52], [52]]
    expect(await page.evaluate(() => [inputs, commits])).toEqual([changes, changes])
  })

  test('always visible values stay distinct after edits and resizing ' + title, async ({ page }) => {
    for (const format of [false, true]) {
      await setupTrack(page, { values: [46, 54], orientation, dir, mode: 'always', format })
      for (const [width, font] of [[180, 32], [288, 16], [640, 16]]) {
        await resize(page, width, font)
        for (const values of [[46, 54], [25, 75], [48, 49]]) {
          await page.evaluate(values => track.setValue(values), values)
          await expect.poll(() => inspect(page, bubble)).toEqual({ visible: 2, issues: [] })
          await page.locator('#a input').press('ArrowLeft')
          await expect.poll(() => inspect(page, bubble)).toEqual({ visible: 2, issues: [] })
        }
      }
    }
  })
}

test('CSS direction centers hit targets independently of the page language', async ({ page }) => {
  await setupTrack(page, { values: [0, 100], marks: [[0, 'Low'], [100, 'High']], mode: 'always' })
  await page.locator('#track').evaluate(track => { track.style.direction = 'rtl' })
  const rail = await page.locator('#rail').boundingBox()
  for (const [index, endpoint] of [rail.x + rail.width, rail.x].entries()) {
    const knob = await page.locator('.palm-ui-slider-track__knob').nth(index).boundingBox()
    expect(Math.abs(knob.x + knob.width / 2 - endpoint)).toBeLessThan(1)
  }
  expect(await inspect(page, label + ',' + bubble)).toEqual({ visible: 4, issues: [] })
})

for (const dir of ['ltr', 'rtl']) {
  test('automatic bubbles clear both ends of the header ' + dir, async ({ page }) => {
    await setupTrack(page, { values: [0, 100], dir })
    await resize(page, 288, 16)
    await page.locator('#elastic-input').focus()
    for (const name of ['Minimum', 'Maximum']) {
      await page.keyboard.press('Tab')
      await expect(page.getByRole('slider', { name })).toBeFocused()
      expect.soft(await inspect(page, bubble)).toEqual({ visible: 1, issues: [] })
    }
    await page.keyboard.press('Tab')
    expect(await inspect(page, bubble)).toEqual({ visible: 0, issues: [] })
  })
}
