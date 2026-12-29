export async function setupTrack(page, options = {}) {
  await page.goto('/tests/browser/fixture.html')
  await page.waitForFunction(() => document.body.dataset.ready === 'true')
  await page.evaluate(({
    values = [20, 80], dir = 'ltr', orientation = 'horizontal', inverted = false,
    width = 288, marks = [], mixed = false, mode = 'auto', format = false, step = 1,
  }) => {
    window.track.destroy()
    const root = document.getElementById('track')
    const axis = document.getElementById('axis')
    const rail = document.getElementById('rail')
    root.style.width = width + 'px'
    root.dir = dir
    root.dataset.value = mode
    root.toggleAttribute('data-mark-labels', marks.length > 0)
    const thumbs = [...rail.querySelectorAll('.palm-ui-slider-track__thumb')].map(element => ({
      element, input: element.querySelector('input'),
    }))
    if (values.length === 1) thumbs.pop().element.remove()
    if (mixed) thumbs[0].input.disabled = true
    for (const [value, label, disabled = false] of marks) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'palm-ui-slider-track__mark-label'
      button.dataset.sliderMark = value
      button.textContent = label
      button.disabled = disabled
      rail.append(button)
    }
    window.track = mountTrackSlider({ root, axis, rail, thumbs }, {
      values, step, minStepsBetweenThumbs: 1, orientation, inverted,
      format: format ? value => value + ' units' : undefined,
      onInput: value => inputs.push(value), onCommit: value => commits.push(value),
    })
  }, options)
}
