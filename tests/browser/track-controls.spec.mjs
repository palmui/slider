import { test, expect } from './coverage-fixture.mjs'
import { setupTrack } from './track-fixture.mjs'

test('mixed disabled controls retain their own locks, focus and form membership', async ({ page }) => {
  await setupTrack(page, { mixed: true, marks: [[40, 'Locked', true], [65, 'Available']] })
  const lower = page.getByRole('slider', { name: 'Minimum' })
  const upper = page.getByRole('slider', { name: 'Maximum' })
  const locked = page.getByRole('button', { name: 'Locked' })
  const available = page.getByRole('button', { name: 'Available' })
  const read = () => page.evaluate(() => ({
    disabled: [...document.querySelectorAll('#track input,#track button')].map(el => el.disabled),
    data: new FormData(document.querySelector('form')).getAll('price[]'),
  }))
  expect(await read()).toEqual({ disabled: [true, false, true, false], data: ['80'] })
  await page.evaluate(() => { track.setValue([25, 75]); track.setDisabled(true) })
  expect(await read()).toEqual({ disabled: [true, true, true, true], data: [] })
  await page.evaluate(() => { track.setDisabled(false); track.setReadonly(true) })
  await expect(available).toBeDisabled()
  await page.evaluate(() => track.setReadonly(false))
  expect(await read()).toEqual({ disabled: [true, false, true, false], data: ['75'] })
  const clickAt = async locator => {
    const box = await locator.boundingBox()
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  }
  await clickAt(lower)
  await clickAt(locked)
  expect(await page.evaluate(() => [track.value, inputs, commits])).toEqual([[25, 75], [], []])
  await upper.press('ArrowRight')
  await available.click()
  await expect(upper).toBeFocused()
  await expect(lower).toBeDisabled()
  expect(await read()).toEqual({ disabled: [true, false, true, false], data: ['65'] })
  const changes = [[25, 76], [25, 65]]
  expect(await page.evaluate(() => [inputs, commits])).toEqual([changes, changes])
})

test('only explicit numeric marks can focus and commit zero', async ({ page }) => {
  await setupTrack(page, { marks: [['', 'Empty'], ['  \t', 'Spaces'], ['bogus', 'Invalid'], ['0', 'Zero']] })
  // Caller-owned buttons with invalid marks have no position from the binding.
  await page.evaluate(() => {
    for (const button of document.querySelectorAll('#rail button')) {
      button.className = ''
      button.style.whiteSpace = 'nowrap'
    }
  })
  for (const name of ['Empty', 'Spaces', 'Invalid']) {
    const button = page.getByRole('button', { name, exact: true })
    expect(await button.evaluate(el => el.style.getPropertyValue('--palm-slider-track-position'))).toBe('')
    await button.press('Enter')
    await expect(button).toBeFocused()
    expect(await page.evaluate(() => [track.value, inputs, commits])).toEqual([[20, 80], [], []])
  }
  await page.getByRole('button', { name: 'Zero' }).press('Space')
  await expect(page.getByRole('slider', { name: 'Minimum' })).toBeFocused()
  expect(await page.evaluate(() => [track.value, inputs, commits])).toEqual([[0, 80], [[0, 80]], [[0, 80]]])
})

for (const mode of ['document', 'open', 'closed']) {
  test('elastic and track follow their form across a move into ' + mode, async ({ page }) => {
    await setupTrack(page)
    await page.evaluate(mode => {
      window.owner = document.querySelector('form')
      const host = document.createElement('section')
      document.body.append(host)
      const tree = mode === 'document' ? host : host.attachShadow({ mode })
      elastic.setValue(60)
      track.setValue([30, 70])
      tree.append(owner)
    }, mode)
    const afterReset = () => page.evaluate(() => new Promise(resolve => setTimeout(() => {
      const data = new FormData(owner)
      resolve([elastic.value, track.value, data.get('volume'), data.getAll('price[]'), inputs, commits])
    }, 0)))
    const baseline = [25, [20, 80], '25', ['20', '80'], [], []]
    if (mode === 'closed') await page.evaluate(() => owner.querySelector('button[type=reset]').click())
    else await page.getByRole('button', { name: 'Reset' }).click()
    expect(await afterReset()).toEqual(baseline)
    await page.evaluate(() => {
      elastic.setValue(60)
      track.setValue([30, 70])
      owner.addEventListener('reset', e => e.preventDefault(), { once: true })
      owner.reset()
    })
    expect(await afterReset()).toEqual([60, [30, 70], '60', ['30', '70'], [], []])
    await page.evaluate(() => {
      owner.reset()
      elastic.setValue(55)
      track.setValue([35, 65])
    })
    expect(await afterReset()).toEqual([55, [35, 65], '55', ['35', '65'], [], []])
    await page.evaluate(() => { document.body.append(owner); owner.reset() })
    expect(await afterReset()).toEqual(baseline)
  })
}

for (const dir of ['ltr', 'rtl']) for (const inverted of [false, true]) {
  test('physical arrows match the rendered axis with opposite input direction ' + dir + ' inverted=' + inverted, async ({ page }) => {
    await setupTrack(page, { values: [50], step: 5, dir, inverted })
    const thumb = page.getByRole('slider', { name: 'Minimum' })
    await thumb.evaluate((input, dir) => { input.dir = dir }, dir === 'ltr' ? 'rtl' : 'ltr')
    const box = await thumb.boundingBox()
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 24, y)
    await page.mouse.up()
    const moved = (await thumb.boundingBox()).x
    expect(moved).toBeGreaterThan(box.x)
    await thumb.press('ArrowRight')
    expect((await thumb.boundingBox()).x).toBeGreaterThan(moved)
    await thumb.press('ArrowLeft')
    expect((await thumb.boundingBox()).x).toBeCloseTo(moved, 1)
    expect(await page.evaluate(() => [inputs.length, commits.length])).toEqual([3, 3])
  })
}
