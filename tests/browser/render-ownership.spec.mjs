import { test } from './coverage-fixture.mjs'

async function runRenderCase({ kind, scenario }) {
  const { mountElasticSlider, mountTrackSlider } = await import('/dist/binding.js')
  const form = document.createElement('form'), root = document.createElement('div')
  const axis = document.createElement('div'), rail = document.createElement('div'), summary = document.createElement('span')
  const track = kind !== 'elastic', markFocus = kind === 'mark'
  summary.className = track ? 'palm-ui-slider-track__summary' : 'palm-ui-slider__value'
  const thumbs = Array.from({ length: track ? 2 : 1 }, () => {
    const element = document.createElement('div'), input = document.createElement('input'), bubble = document.createElement('span')
    input.type = 'range'; input.name = 'value'; bubble.className = 'palm-ui-slider-track__bubble'
    element.append(input, bubble); return { element, input, bubble }
  })
  const mark = document.createElement('button'); mark.textContent = '50'; mark.dataset.sliderMark = '50'
  if (track) { rail.append(...thumbs.map(t => t.element), mark); axis.append(rail); root.append(axis, summary) }
  else root.append(thumbs[0].element, summary)
  form.append(root); document.body.append(form)
  const bindings = [], inputs = [], commits = []
  const mount = (values, suffix, format) => {
    const options = { min: 0, max: 100, step: 5, disabled: false, readonly: false, format: format ?? (value => value + suffix),
      onInput: value => inputs.push(value), onCommit: value => commits.push(value) }
    const binding = track ? mountTrackSlider({ root, axis, rail, thumbs }, { ...options, values }) : mountElasticSlider(root, thumbs[0].input, { ...options, value: values })
    bindings.push(binding); return binding
  }
  const eq = (actual, expected, message) => {
    if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(message + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual))
  }
  const initial = track ? [20, 80] : 20, next = track ? [35, 95] : 35
  const failure = new Error('consumer formatter failure')
  let throwNext = false
  const format = value => { if (throwNext) { throwNext = false; throw failure } return value + ' old' }
  let binding = mount(initial, ' old', format)
  const retired = binding, focused = markFocus ? mark : thumbs[0].input
  function state(expected, suffix, disabled, readonly) {
    const values = Array.isArray(expected) ? expected : [expected]
    const labels = values.map(value => value + suffix)
    eq(binding.value, expected, 'public values')
    eq(thumbs.map(t => t.input.valueAsNumber), values, 'native values')
    eq(thumbs.map(t => t.input.disabled), values.map(() => disabled), 'native disabled state')
    eq(thumbs.map(t => t.input.getAttribute('aria-valuetext')), labels, 'accessible values')
    eq(thumbs.map(t => t.input.hasAttribute('aria-readonly')), values.map(() => readonly), 'accessible readonly state')
    eq(root.hasAttribute('data-disabled'), disabled, 'root disabled state')
    eq(root.hasAttribute('data-readonly'), readonly, 'root readonly state')
    eq(summary.textContent, labels.join(' – '), 'rendered summary')
    if (track) {
      eq(thumbs.map(t => t.bubble.textContent), labels, 'rendered bubbles')
      eq(mark.disabled, disabled || readonly, 'mark lock state')
    }
    eq(new FormData(form).getAll('value'), disabled ? [] : values.map(String), 'submitted values')
    eq(inputs, [], 'programmatic operations do not emit input'); eq(commits, [], 'programmatic operations do not commit')
  }
  try {
    state(initial, ' old', false, false)
    focused.focus(); eq(document.activeElement === focused, true, 'control initially focused')
    let calls = 0
    focused.addEventListener('blur', () => {
      calls++
      if (scenario === 'remount') { binding.destroy(); binding = mount(next, ' new') }
      else binding.setValue(next)
    }, { once: true })
    if (scenario === 'failure') throwNext = true
    let error
    try { if (markFocus) retired.setReadonly(true); else retired.setDisabled(true) } catch (cause) { error = cause }
    eq(error === failure, scenario === 'failure', 'original formatter failure remains visible')
    if (scenario !== 'failure') eq(error, undefined, 'ordinary update succeeds')
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    eq(calls, 1, 'native blur callback actually ran')
    const remount = scenario === 'remount', suffix = remount ? ' new' : ' old'
    state(next, suffix, !remount && !markFocus, !remount && markFocus)
    if (remount) { retired.setValue(initial); retired.destroy(); state(next, suffix, false, false) }
    else { binding.setDisabled(false); binding.setReadonly(false); state(next, suffix, false, false) }
  } finally { for (const owner of bindings.reverse()) owner.destroy(); form.remove() }
}

for (const kind of ['elastic', 'track', 'mark']) for (const scenario of ['value', 'remount', 'failure']) {
  test(kind + ' render ownership after native blur: ' + scenario, async ({ page }) => {
    await page.goto('/tests/browser/fixture.html')
    await page.evaluate(runRenderCase, { kind, scenario })
  })
}
