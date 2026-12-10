import { test } from './coverage-fixture.mjs'

async function runResourceCase({ kind, scenario }) {
  const { mountElasticSlider, mountTrackSlider } = await import('/dist/binding.js')
  const sandbox = document.createElement('section')
  document.body.append(sandbox)
  const firstForm = document.createElement('form'), secondForm = document.createElement('form')
  firstForm.id = 'slider-resource-first'; secondForm.id = 'slider-resource-second'
  const root = document.createElement('div'), axis = document.createElement('div'), rail = document.createElement('div')
  const track = kind === 'track'
  const summary = document.createElement('span')
  summary.className = track ? 'palm-ui-slider-track__summary' : 'palm-ui-slider__value'
  const thumbs = Array.from({ length: track ? 2 : 1 }, () => {
    const element = document.createElement('div'), input = document.createElement('input')
    input.type = 'range'; input.name = 'value'; input.setAttribute('form', firstForm.id)
    element.append(input); rail.append(element)
    return { element, input }
  })
  const mark = document.createElement('button'); mark.dataset.sliderMark = '60'; mark.textContent = '60'
  if (track) { rail.append(mark); axis.append(rail); root.append(axis, summary) }
  else root.append(thumbs[0].element, summary)
  sandbox.append(firstForm, secondForm, root)
  const bindings = [], inputs = [], commits = []
  const initial = track ? [20, 80] : 20
  const edited = track ? [35, 90] : 35
  const replacement = track ? [45, 95] : 45
  const eq = (actual, expected, message) => {
    if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(message + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual))
  }
  function mount(values = initial) {
    const options = { min: 0, max: 100, step: 5, format: value => value + ' units',
      onInput: value => inputs.push(value), onCommit: value => commits.push(value) }
    const binding = track ? mountTrackSlider({ root, axis, rail, thumbs }, { ...options, values }) : mountElasticSlider(root, thumbs[0].input, { ...options, value: values })
    bindings.push(binding); return binding
  }
  function state(binding, expected, owner) {
    const values = Array.isArray(expected) ? expected : [expected]
    const formatted = values.map(value => value + ' units')
    eq(binding.value, expected, 'public values')
    eq(thumbs.map(t => t.input.valueAsNumber), values, 'native values')
    eq(thumbs.map(t => t.input.getAttribute('aria-valuetext')), formatted, 'accessible values')
    eq(summary.textContent, formatted.join(' – '), 'rendered summary')
    eq(new FormData(owner).getAll('value'), values.map(String), 'submitted values')
    eq(new FormData(owner === firstForm ? secondForm : firstForm).getAll('value'), [], 'other form has no slider controls')
  }
  // Core defers reset reconciliation until after native default actions.
  const afterReset = () => new Promise(resolve => setTimeout(resolve, 0))
  function nativeEdit(value) {
    thumbs[0].input.valueAsNumber = value
    thumbs[0].input.dispatchEvent(new Event('input', { bubbles: true }))
  }
  function observe(target, types) {
    const add = target.addEventListener, remove = target.removeEventListener
    const registrations = []
    const capture = options => typeof options === 'boolean' ? options : Boolean(options?.capture)
    let failure
    target.addEventListener = function (type, listener, options) {
      if (types.includes(type) && failure) throw failure
      const result = add.call(this, type, listener, options)
      if (types.includes(type) && !registrations.some(r => r.type === type && r.listener === listener && r.capture === capture(options))) {
        registrations.push({ type, listener, capture: capture(options) })
      }
      return result
    }
    target.removeEventListener = function (type, listener, options) {
      const result = remove.call(this, type, listener, options)
      const index = registrations.findIndex(r => r.type === type && r.listener === listener && r.capture === capture(options))
      if (index >= 0) registrations.splice(index, 1)
      return result
    }
    return {
      fail(error) { failure = error },
      count() { return registrations.length },
      restore() { target.addEventListener = add; target.removeEventListener = remove },
    }
  }
  try {
    if (scenario === 'reset') {
      const binding = mount()
      state(binding, initial, firstForm)
      binding.setValue(edited)
      firstForm.addEventListener('reset', event => event.preventDefault(), { once: true })
      firstForm.reset(); await afterReset(); state(binding, edited, firstForm)
      // The reset was captured for the old owner, but the form changes
      // during native dispatch, before the deferred continuation runs.
      firstForm.addEventListener('reset', () => {
        for (const { input } of thumbs) input.setAttribute('form', secondForm.id)
      }, { once: true })
      firstForm.reset(); await afterReset()
      eq(thumbs.every(t => t.input.form === secondForm), true, 'form owner actually changed')
      state(binding, edited, secondForm)
      firstForm.reset(); await afterReset(); state(binding, edited, secondForm)
      secondForm.reset(); await afterReset(); state(binding, initial, secondForm)
      binding.setValue(edited)
      secondForm.addEventListener('reset', event => event.preventDefault(), { once: true })
      secondForm.reset(); await afterReset(); state(binding, edited, secondForm)
      for (const { input } of thumbs) input.setAttribute('form', firstForm.id)
      secondForm.reset(); await afterReset(); state(binding, edited, firstForm)
      firstForm.reset(); await afterReset(); state(binding, initial, firstForm)
      eq(inputs, [], 'resets and programmatic updates do not emit input')
      eq(commits, [], 'resets and programmatic updates do not commit')
    } else if (scenario === 'pending') {
      const retired = mount(); retired.setValue(edited)
      firstForm.reset()
      retired.destroy(); retired.destroy()
      const current = mount(replacement)
      await afterReset()
      state(current, replacement, firstForm)
      eq(retired.value, edited, 'pending reset cannot mutate retired model')
      retired.setValue(initial); retired.destroy()
      let duplicate
      try { mount(replacement) } catch (error) { duplicate = error }
      eq(duplicate instanceof Error, true, 'retired destroy must not release current ownership')
      state(current, replacement, firstForm)
      nativeEdit(50)
      const accepted = track ? [50, 95] : 50
      state(current, accepted, firstForm)
      eq(inputs, [accepted], 'only current owner emits input')
      eq(commits, [accepted], 'only current owner commits')
      firstForm.reset(); await afterReset(); state(current, replacement, firstForm)
      eq(inputs, [accepted], 'replacement reset remains silent')
      eq(commits, [accepted], 'replacement reset does not commit')
    } else if (scenario === 'rollback') {
      const pointerTarget = track ? axis : root
      const watched = [observe(pointerTarget, ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'lostpointercapture']),
        ...thumbs.map(t => observe(t.input, ['input', 'keydown'])),
        ...(track ? [observe(mark, ['click'])] : []), observe(document, ['reset'])]
      const reset = watched.at(-1), counts = () => watched.map(w => w.count())
      let callerCalls = 0, callerResets = 0
      const caller = () => { callerCalls++ }, callerReset = () => { callerResets++ }
      thumbs[0].input.addEventListener('input', caller)
      document.addEventListener('reset', callerReset, true)
      const baseline = counts()
      try {
        const failure = new Error('native reset listener registration failed')
        reset.fail(failure)
        let actual
        try { mount() } catch (error) { actual = error }
        eq(actual === failure, true, 'original registration failure must propagate')
        eq(counts(), baseline, 'late mount failure releases every earlier owned listener')
        reset.fail(undefined)
        const binding = mount()
        eq(counts().slice(0, -1).some((n, i) => n > baseline[i]), true, 'binding acquired input resources')
        eq(reset.count() > baseline.at(-1), true, 'binding acquired reset subscription')
        nativeEdit(35)
        const accepted = track ? [35, 80] : 35
        state(binding, accepted, firstForm)
        eq(inputs, [accepted], 'retry emits exactly once')
        eq(commits, [accepted], 'retry commits exactly once')
        firstForm.reset(); await afterReset(); state(binding, initial, firstForm)
        binding.destroy(); binding.destroy(); eq(counts(), baseline, 'destroy releases all owned registrations')
        nativeEdit(40)
        eq(binding.value, initial, 'retired binding does not handle native input')
        eq(inputs, [accepted], 'destroy prevents further notifications')
        eq(commits, [accepted], 'destroy prevents further commits')
        firstForm.reset(); await afterReset()
        eq(callerCalls, 2, 'caller input listener survives both failure and destroy')
        eq(callerResets, 2, 'caller reset listener survives both failure and destroy')
        const next = mount(replacement), registered = counts()
        binding.destroy(); eq(counts(), registered, 'retired binding cannot remove new owner subscriptions')
        state(next, replacement, firstForm)
        next.destroy(); eq(counts(), baseline, 'replacement releases its own subscriptions')
      } finally {
        for (const owner of bindings.reverse()) owner.destroy()
        thumbs[0].input.removeEventListener('input', caller)
        document.removeEventListener('reset', callerReset, true)
        watched.forEach(w => w.restore())
      }
    } else throw new Error('Unknown resource scenario: ' + scenario)
  } finally { for (const owner of bindings.reverse()) owner.destroy(); sandbox.remove() }
}

for (const kind of ['elastic', 'track']) for (const scenario of ['reset', 'pending', 'rollback']) {
  test(kind + ' resource lifecycle: ' + scenario, async ({ page }) => {
    await page.goto('/tests/browser/fixture.html')
    await page.evaluate(runResourceCase, { kind, scenario })
  })
}
