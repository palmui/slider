import { test } from './coverage-fixture.mjs'

async function runMarkCase(name) {
  const { mountTrackSlider } = await import('/dist/binding.js')
  const sandbox = document.createElement('section'); document.body.append(sandbox)
  const bindings = []
  const eq = (actual, expected, message) => {
    if (!Object.is(actual, expected)) throw new Error(message + ': expected ' + expected + ', got ' + actual)
  }
  const list = (actual, expected, message) => eq(JSON.stringify(actual), JSON.stringify(expected), message)
  function fixture() {
    const form = document.createElement('form'), root = document.createElement('div')
    const axis = document.createElement('div'), rail = document.createElement('div')
    const summary = document.createElement('span'); summary.className = 'palm-ui-slider-track__summary'
    const thumbs = [0, 1].map(() => {
      const element = document.createElement('span'), input = document.createElement('input')
      input.type = 'range'; input.name = 'price'; element.append(input); rail.append(element)
      return { element, input }
    })
    const fieldset = document.createElement('fieldset'), mark = document.createElement('button')
    mark.textContent = '60'; mark.setAttribute('data-slider-mark', '60'); fieldset.append(mark); rail.append(fieldset)
    axis.append(rail); root.append(axis, summary); form.append(root); sandbox.append(form)
    const outside = document.createElement('button'); outside.textContent = 'Outside'; sandbox.append(outside)
    const inputs = [], commits = []
    const binding = mountTrackSlider({ root, axis, rail, thumbs }, {
      min: 0, max: 100, step: 5, values: [20, 80], minStepsBetweenThumbs: 1,
      onInput: value => inputs.push([...value]), onCommit: value => commits.push([...value]),
    }); bindings.push(binding)
    return { form, root, thumbs, summary, fieldset, mark, outside, binding, inputs, commits }
  }
  function state(f, expected, inputs = [], commits = []) {
    list(f.binding.value, expected, 'public values')
    list(f.thumbs.map(t => t.input.valueAsNumber), expected, 'native values')
    list(new FormData(f.form).getAll('price'), expected.map(String), 'submitted values')
    eq(f.summary.textContent, expected.join(' – '), 'rendered summary')
    list(f.inputs, inputs, 'input notifications'); list(f.commits, commits, 'commit notifications')
  }
  const click = mark => mark.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  try {
    switch (name) {
      case 'a canceled mark click changes neither selection nor focus': {
        const f = fixture(); f.outside.focus()
        f.mark.addEventListener('click', event => event.preventDefault(), { once: true, capture: true })
        eq(click(f.mark), false, 'application canceled event'); state(f, [20, 80])
        eq(document.activeElement, f.outside, 'canceled mark cannot move focus')
        eq(click(f.mark), true, 'next ordinary mark click'); state(f, [20, 60], [[20, 60]], [[20, 60]])
        eq(document.activeElement, f.thumbs[1].input, 'accepted mark focuses nearest thumb')
        break
      }
      case 'a disabled or inherited-disabled mark cannot act on enabled thumbs': {
        const f = fixture(); f.outside.focus(); f.mark.disabled = true
        eq(click(f.mark), true, 'synthetic disabled event reaches listeners'); state(f, [20, 80])
        eq(document.activeElement, f.outside, 'disabled mark cannot move focus')
        f.mark.disabled = false; f.fieldset.disabled = true
        eq(f.mark.disabled, false, 'mark disability is inherited'); eq(f.mark.matches(':disabled'), true, 'native disabled state')
        eq(f.thumbs.every(t => !t.input.matches(':disabled')), true, 'thumbs remain enabled')
        eq(click(f.mark), true, 'synthetic inherited-disabled click'); state(f, [20, 80])
        eq(document.activeElement, f.outside, 'inherited-disabled mark cannot focus thumb')
        f.fieldset.disabled = false; click(f.mark); state(f, [20, 60], [[20, 60]], [[20, 60]])
        break
      }
      case 'newer authoritative state during thumb focus supersedes the older mark action': {
        const f = fixture(); f.outside.focus(); let calls = 0
        f.thumbs[1].input.addEventListener('focus', () => { calls++; f.binding.setValue([10, 90]) }, { once: true })
        click(f.mark); eq(calls, 1, 'focus callback actually executed'); state(f, [10, 90])
        click(f.mark); state(f, [10, 60], [[10, 60]], [[10, 60]])
        break
      }
      case 'a discrete keyboard action from the focus callback owns its commit': {
        const f = fixture(); f.outside.focus(); let calls = 0
        const input = f.thumbs[1].input
        input.addEventListener('focus', () => {
          calls++
          input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }))
        }, { once: true })
        click(f.mark); eq(calls, 1, 'focus callback actually executed')
        state(f, [20, 75], [[20, 75]], [[20, 75]])
        click(f.mark); state(f, [20, 60], [[20, 75], [20, 60]], [[20, 75], [20, 60]])
        break
      }
      case 'mark disabled during thumb focus cannot finish the older action': {
        const f = fixture(); f.outside.focus(); let calls = 0
        f.thumbs[1].input.addEventListener('focus', () => { calls++; f.fieldset.disabled = true }, { once: true })
        click(f.mark); eq(calls, 1, 'focus callback actually executed'); state(f, [20, 80])
        f.fieldset.disabled = false; click(f.mark); state(f, [20, 60], [[20, 60]], [[20, 60]])
        break
      }
      default: throw new Error('Unknown mark contract: ' + name)
    }
  } finally { for (const binding of bindings.reverse()) binding.destroy(); sandbox.remove() }
}

for (const name of [
  'a canceled mark click changes neither selection nor focus',
  'a disabled or inherited-disabled mark cannot act on enabled thumbs',
  'newer authoritative state during thumb focus supersedes the older mark action',
  'a discrete keyboard action from the focus callback owns its commit',
  'mark disabled during thumb focus cannot finish the older action',
]) {
  test(name, async ({ page }) => {
    await page.goto('/tests/browser/fixture.html')
    await page.evaluate(runMarkCase, name)
  })
}
