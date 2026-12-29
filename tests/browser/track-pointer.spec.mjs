import { test, expect } from './coverage-fixture.mjs'
import { setupTrack } from './track-fixture.mjs'

const center = async locator => {
  const box = await locator.boundingBox()
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

for (const orientation of ['horizontal', 'vertical']) for (const dir of ['ltr', 'rtl']) {
  const vertical = orientation === 'vertical'
  test('the visible knob owns a drag through another hit area ' + orientation + ' ' + dir, async ({ page }) => {
    const values = vertical ? [46, 54] : [47, 53]
    await setupTrack(page, { values, orientation, dir })
    const knobs = page.locator('.palm-ui-slider-track__knob')
    for (const index of [0, 1]) {
      await page.evaluate(values => { track.setValue(values); inputs.length = commits.length = 0 }, values)
      const { x, y } = await center(knobs.nth(index))
      const signed = index ? 24 : -24
      const dx = vertical ? 0 : dir === 'rtl' ? -signed : signed
      const dy = vertical ? -signed : 0
      await page.mouse.move(x, y)
      await page.mouse.down()
      const thumb = page.locator('#track input').nth(index)
      expect(await thumb.evaluate(el => document.activeElement === el)).toBe(true)
      await page.mouse.move(x + dx, y + dy)
      const preview = await page.evaluate(() => [track.value, commits])
      expect(preview[0][1 - index]).toBe(values[1 - index])
      expect((preview[0][index] - values[index]) * signed).toBeGreaterThan(0)
      expect(preview[1]).toEqual([])
      await page.mouse.up()
      expect(await page.evaluate(() => [track.value, commits])).toEqual([preview[0], [preview[0]]])
    }
  })
}

test.describe('touch gesture ownership', () => {
  test.use({ hasTouch: true })
  for (const dir of ['ltr', 'rtl']) for (const orientation of ['horizontal', 'vertical']) {
    test('contact, cancel and release do not create native range edits ' + orientation + ' ' + dir,
      async ({ page, browserName }) => {
        test.skip(browserName !== 'chromium', 'CDP touch input')
        await setupTrack(page, { values: [25, 75], orientation, dir })
        const session = await page.context().newCDPSession(page)
        const { x, y } = await center(page.locator('#a .palm-ui-slider-track__knob'))
        const rail = await page.locator('#rail').boundingBox()
        const vertical = orientation === 'vertical'
        const dx = vertical ? 0 : rail.width * (dir === 'rtl' ? .1 : -.1)
        const dy = vertical ? rail.height * .1 : 0
        await page.evaluate(() => {
          window.contacts = []
          window.nativeEdits = []
          const root = document.getElementById('track')
          root.addEventListener('pointerdown', e => contacts.push([e.pointerType, e.isTrusted]), true)
          root.addEventListener('input', e => nativeEdits.push(e.target.value))
        })
        const send = (type, move = false) => session.send('Input.dispatchTouchEvent', {
          type, touchPoints: type === 'touchEnd' || type === 'touchCancel' ? []
            : [{ x: x + (move ? dx : 0), y: y + (move ? dy : 0), radiusX: 2, radiusY: 2 }],
        })
        const state = () => page.evaluate(() => [track.value, inputs, commits, nativeEdits])
        const initial = [[25, 75], [], [], []]
        await send('touchStart')
        expect(await page.evaluate(() => contacts)).toEqual([['touch', true]])
        expect(await state()).toEqual(initial)
        await send('touchEnd')
        expect(await state()).toEqual(initial)
        await send('touchStart')
        await send('touchCancel')
        expect(await state()).toEqual(initial)
        await send('touchStart')
        await send('touchMove', true)
        await expect.poll(state).toEqual([[15, 75], [[15, 75]], [], []])
        await send('touchEnd')
        expect(await state()).toEqual([[15, 75], [[15, 75]], [[15, 75]], []])
        await expect(page.locator('#track [data-active]')).toHaveCount(0)
      })
  }
})
