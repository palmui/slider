/** A transparent hit area must not steal a press on a different visible knob. */
export function trackThumbHit(thumbs: readonly HTMLElement[], event: PointerEvent): number {
  const covers = (element: HTMLElement) => {
    const rect = element.getBoundingClientRect()
    return event.clientX >= rect.left && event.clientX <= rect.right
      && event.clientY >= rect.top && event.clientY <= rect.bottom
  }
  const direct = thumbs.findIndex(thumb => thumb.contains(event.target as Node) && covers(thumb))
  if (direct < 0 || thumbs.length === 1) return direct
  const onKnob = (thumb: HTMLElement) => {
    const knob = thumb.querySelector<HTMLElement>('.palm-ui-slider-track__knob')
    return knob !== null && covers(knob)
  }
  // Preserve the actual topmost thumb if the knobs themselves coincide.
  if (onKnob(thumbs[direct]!)) return direct
  const visible = thumbs.findIndex(onKnob)
  return visible < 0 ? direct : visible
}

interface TrackLabel {
  node: HTMLElement
  center: number
  length: number
  height: number
}

function pixels(node: HTMLElement, property: string, value: number) {
  const size = value ? value + 'px' : ''
  if (node.style.getPropertyValue(property) !== size) node.style.setProperty(property, size)
}

// Positions increase from inline-start or from the bottom. Keep the ticks and
// hit areas of the thumbs fixed, moving only their labels when necessary.
function arrange(nodes: HTMLElement[], rail: number, extent: number, vertical: boolean, bubbles: boolean) {
  const labels: TrackLabel[] = []
  for (const node of nodes) {
    const source = bubbles ? node.parentElement : node
    const position = parseFloat(source?.style.getPropertyValue('--palm-slider-track-position') ?? '')
    if (!Number.isFinite(position)) continue
    const center = (extent - rail) / 2 + rail * position / 100
    const height = node.offsetHeight
    // Include a pixel of clearance for rounding fractional glyph bounds.
    labels.push({ node, center, length: (vertical ? height : node.offsetWidth) + 1, height })
  }
  labels.sort((a, b) => a.center - b.center)
  const total = labels.reduce((sum, label) => sum + label.length, 0)
  const rows: { end: number; height: number }[] = []
  const placements = []
  let free = Math.max(0, extent - total)
  let cursor = 0
  for (const label of labels) {
    const ideal = label.center - label.length / 2
    let row = 0
    let start: number
    if (!vertical && total > extent) {
      // Rows are only needed when the full text cannot fit on one line.
      start = Math.max(0, Math.min(ideal, extent - label.length))
      while (rows[row] && rows[row]!.end > start) row++
    } else {
      // Reserve enough room for every subsequent label, including the end mark.
      start = Math.max(cursor, Math.min(ideal, cursor + free))
      free -= start - cursor
      cursor = start + label.length
    }
    rows[row] = { end: start + label.length, height: Math.max(rows[row]?.height ?? 0, label.height) }
    placements.push({ node: label.node, shift: start - ideal, row })
  }
  // Balance each collision from both ends, keeping dense groups centered over their ticks.
  if (total <= extent) {
    cursor = extent
    free = extent - total
    for (let i = labels.length - 1; i >= 0; i--) {
      const label = labels[i]!
      const ideal = label.center + label.length / 2
      const end = Math.min(cursor, Math.max(ideal, cursor - free))
      free -= cursor - end
      cursor = end - label.length
      const placement = placements[i]!
      placement.shift = (placement.shift + end - ideal) / 2
    }
  }
  let depth = 0
  const offsets = rows.map(row => {
    const offset = depth
    depth += row.height
    return offset
  })
  for (const { node, shift, row } of placements) {
    pixels(node, '--palm-track-label-shift', shift)
    pixels(node, '--palm-track-label-row', offsets[row]!)
  }
  return vertical ? total : depth
}

/** Share label measurements across native and Vue renderers. Refresh after rendering values or marks. */
export function createTrackLayout(axis: HTMLElement, rail: HTMLElement) {
  const root = axis.closest('.palm-ui-slider-track')
  const view = axis.ownerDocument.defaultView
  const Observer = view?.ResizeObserver
  let observer: ResizeObserver | undefined
  let frame: number | undefined
  function resized() {
    // A taller vertical stack may resize the rail itself. Write outside
    // the observer's delivery cycle and coalesce all changes in this frame.
    if (frame === undefined) frame = view?.requestAnimationFrame(() => { frame = undefined; measure() })
  }
  let marks: HTMLElement[] = []
  let bubbles: HTMLElement[] = []
  function measure() {
    const vertical = root?.getAttribute('data-orientation') === 'vertical'
    const length = vertical ? rail.clientHeight : rail.clientWidth
    const extent = vertical ? axis.clientHeight : axis.clientWidth
    if (!length || !extent) return
    if (vertical) {
      // Text wrapping can change the minimum rail height. Position labels
      // against that new geometry in the same frame.
      const total = (list: HTMLElement[]) => list.reduce((sum, item) => sum + item.offsetHeight + 1, 0)
      pixels(axis, '--palm-track-min-height', Math.max(total(marks), total(bubbles)))
    } else {
      pixels(axis, '--palm-track-min-height', 0)
    }
    const size = vertical ? rail.clientHeight : length
    const available = vertical ? axis.clientHeight : extent
    const tickSpace = arrange(marks, size, available, vertical, false)
    // Automatic values can use the space of hidden neighbours.
    const valueSpace = root?.getAttribute('data-value') === 'always'
      ? arrange(bubbles, size, available, vertical, true)
      : bubbles.reduce((max, bubble) => Math.max(max, arrange([bubble], size, available, vertical, true)), 0)
    pixels(axis, '--palm-track-marks-height', vertical ? 0 : tickSpace)
    pixels(axis, '--palm-track-values-height', vertical ? 0 : valueSpace)
  }
  function clear(node: HTMLElement) {
    node.style.removeProperty('--palm-track-label-shift')
    node.style.removeProperty('--palm-track-label-row')
  }
  function refresh() {
    const nextMarks = [...rail.querySelectorAll<HTMLElement>('.palm-ui-slider-track__mark-label')]
    const nextBubbles = root?.getAttribute('data-value') === 'never'
      ? [] : [...rail.querySelectorAll<HTMLElement>('.palm-ui-slider-track__bubble')]
    const before = [...marks, ...bubbles]
    const after = [...nextMarks, ...nextBubbles]
    if (!before.length && !after.length) return
    marks = nextMarks
    bubbles = nextBubbles
    if (before.length !== after.length || before.some((el, i) => el !== after[i])) {
      observer?.disconnect()
      const current = new Set(after)
      for (const el of before) if (!current.has(el)) clear(el)
      if (Observer && after.length) {
        observer ??= new Observer(resized)
        observer.observe(rail)
        for (const el of after) observer.observe(el)
      }
    }
    measure()
  }
  function destroy() {
    observer?.disconnect()
    if (frame !== undefined) view?.cancelAnimationFrame(frame)
    for (const el of [...marks, ...bubbles]) clear(el)
    marks = []
    bubbles = []
    for (const key of ['marks-height', 'values-height', 'min-height']) axis.style.removeProperty('--palm-track-' + key)
  }
  return { refresh, destroy }
}
