import { test } from './coverage-fixture.mjs'

async function runPointerCase({ kind, scenario }) {
  const { mountElasticSlider, mountTrackSlider } = await import('/dist/binding.js')
  const form = document.createElement('form')
  form.style.cssText = 'position:fixed;left:20px;top:20px;z-index:2147483647;width:300px;background:white'
  document.body.append(form)
  const root = document.createElement('div'), axis = document.createElement('div'), rail = document.createElement('div')
  root.style.cssText = 'width:300px;height:40px;position:relative;touch-action:none'
  axis.style.cssText = rail.style.cssText = 'width:100%;height:100%;position:relative;touch-action:none'
  form.append(root)
  const track = kind === 'track'
  const thumbs = Array.from({ length: track ? 2 : 1 }, () => {
    const element = document.createElement('span'), input = document.createElement('input')
    input.type = 'range'; input.name = 'value'
    element.style.cssText = 'position:absolute;left:0;top:0;width:1px;height:1px;pointer-events:none'
    input.style.cssText = 'position:absolute;opacity:0;width:1px;height:1px;pointer-events:none'
    element.append(input); return { element, input }
  })
  const output = document.createElement('span')
  output.className = track ? 'palm-ui-slider-track__summary' : 'palm-ui-slider__value'
  output.style.pointerEvents = 'none'
  if (track) { rail.append(...thumbs.map(t => t.element)); axis.append(rail); root.append(axis, output) }
  else root.append(thumbs[0].element, output)
  const outside = document.createElement('button'); outside.type = 'button'; outside.textContent = 'Outside'; form.append(outside)
  const inputs = [], commits = [], snapshot = value => Array.isArray(value) ? [...value] : value
  const options = { min: 0, max: 100, step: 5, onInput: value => inputs.push(snapshot(value)), onCommit: value => commits.push(snapshot(value)) }
  const initial = track ? [20, 80] : 20
  const binding = track ? mountTrackSlider({ root, axis, rail, thumbs }, { ...options, values: initial }) : mountElasticSlider(root, thumbs[0].input, { ...options, value: initial })
  const surface = track ? axis : root, control = thumbs.at(-1).input
  let pointerId, focusCalls = 0
  surface.addEventListener('pointerdown', event => { pointerId = event.pointerId }, { capture: true })
  const eq = (actual, expected, message) => {
    if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(message + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual))
  }
  const state = (value, inputEvents = [], commitEvents = []) => {
    const values = Array.isArray(value) ? value : [value]
    eq(binding.value, value, 'public values'); eq(thumbs.map(t => t.input.valueAsNumber), values, 'native values')
    eq(new FormData(form).getAll('value'), values.map(String), 'submitted values')
    eq(output.textContent, values.join(' – '), 'rendered value')
    eq(inputs, inputEvents, 'input notifications'); eq(commits, commitEvents, 'commit notifications')
  }
  const captured = expected => {
    eq(typeof pointerId, 'number', 'native pointerdown reached the surface')
    eq(surface.hasPointerCapture(pointerId), expected, 'native capture state')
    eq(track ? thumbs.some(t => t.element.hasAttribute('data-active')) : root.hasAttribute('data-pressed'), expected, 'active gesture presentation')
  }
  const move = async ratio => {
    const r = surface.getBoundingClientRect()
    await window.palmTestPointer('move', r.left + r.width * ratio, r.top + r.height / 2)
  }
  const down = () => window.palmTestPointer('down'), up = () => window.palmTestPointer('up')
  try {
    outside.focus(); state(initial)
    if (scenario === 'authoritative' || scenario === 'discrete' || scenario === 'unchanged') {
      const newer = scenario === 'authoritative' ? (track ? [10, 90] : 45) : scenario === 'discrete' ? (track ? [20, 75] : 55) : initial
      control.addEventListener('focus', () => {
        focusCalls++
        if (scenario === 'discrete') {
          control.value = String(track ? 75 : 55)
          control.dispatchEvent(new Event('input', { bubbles: true }))
        } else binding.setValue(newer)
      }, { once: true })
      await move(0.7); await down()
      eq(focusCalls, 1, 'focus callback actually ran')
      const accepted = scenario === 'unchanged'
      captured(accepted)
      const events = scenario === 'discrete' ? [newer] : []
      state(newer, events, events)
      await up()
      const clicked = track ? [20, 70] : 70
      if (accepted) state(clicked, [clicked], [clicked])
      else {
        state(newer, events, events)
        // A later gesture is independent and can still be accepted.
        await move(0.7); await down(); captured(true); await up()
        const next = track ? [newer[0], 70] : 70
        state(next, [...events, next], [...events, next])
      }
      captured(false)
    } else if (scenario === 'cancel' || scenario === 'lost' || scenario === 'destroy') {
      await move(0.7); await down(); captured(true)
      await move(0.9)
      const moved = track ? [20, 90] : 40
      state(moved, [moved], [])
      if (scenario === 'cancel') {
        surface.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: pointerId + 1 }))
        captured(true); state(moved, [moved], [])
        // Dispatch at the public DOM seam, with the id of the real captured pointer.
        surface.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId }))
      } else if (scenario === 'lost') {
        let losses = 0
        surface.addEventListener('lostpointercapture', () => { losses++ }, { once: true })
        surface.releasePointerCapture(pointerId)
        await move(0.85)
        eq(losses, 1, 'native lostpointercapture actually delivered')
      } else { binding.destroy(); binding.destroy() }
      captured(false); await up(); state(moved, [moved], [])
      if (scenario !== 'destroy') {
        await move(0.7); await down(); captured(true); await up()
        const next = track ? [20, 70] : 70
        state(next, [moved, next], [next]); captured(false)
      } else {
        await move(0.7); await down(); await up(); state(moved, [moved], [])
        captured(false)
      }
    } else throw new Error('Unknown pointer scenario: ' + scenario)
  } finally { binding.destroy(); form.remove() }
}

for (const kind of ['elastic', 'track']) for (const scenario of ['authoritative', 'discrete', 'unchanged', 'cancel', 'lost', 'destroy']) {
  test(kind + ' pointer lifecycle: ' + scenario, async ({ page }) => {
    await page.goto('/tests/browser/fixture.html')
    await page.exposeFunction('palmTestPointer', async (action, x, y) => {
      if (action === 'move') await page.mouse.move(x, y)
      else if (action === 'down') await page.mouse.down()
      else if (action === 'up') await page.mouse.up()
      else throw new Error('Unknown mouse action')
    })
    await page.evaluate(runPointerCase, { kind, scenario })
  })
}
