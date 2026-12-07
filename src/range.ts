import { clampNumber, finiteNumber, snapNumberToStep, stepNumber } from '@palmui/forms/number'

export function sliderBounds(min: number, max: number, step: number) {
  const lower = finiteNumber(min) ?? 0
  const upper = Math.max(lower, finiteNumber(max) ?? 100)
  return {
    min: lower,
    max: Number.isFinite(upper - lower) ? upper : lower,
    step: Number.isFinite(step) && step > 0 ? step : 1,
  }
}

export function snapSliderValue(value: number, bounds: ReturnType<typeof sliderBounds>) {
  const { min, max, step } = bounds
  return snapNumberToStep(finiteNumber(value) ?? min, min, max, step)
}

export function trackBounds(min: number, max: number, step: number) {
  const bounds = sliderBounds(min, max, step)
  const span = bounds.max - bounds.min
  bounds.step = Math.max(bounds.step, span / (Number.MAX_SAFE_INTEGER - 1))
  const regularEnd = snapSliderValue(bounds.max, bounds)
  const regularSteps = Math.round((regularEnd - bounds.min) / bounds.step)
  return { ...bounds, regularEnd, regularSteps, last: regularSteps + Number(regularEnd < bounds.max) }
}

export type TrackBounds = ReturnType<typeof trackBounds>

export function trackIndex(value: number, bounds: TrackBounds) {
  const target = finiteNumber(value) ?? bounds.min
  if (bounds.last > bounds.regularSteps && target >= bounds.regularEnd + (bounds.max - bounds.regularEnd) / 2) return bounds.last
  return clampNumber(Math.round((snapSliderValue(target, bounds) - bounds.min) / bounds.step), 0, bounds.regularSteps)
}

export function trackValue(index: number, bounds: TrackBounds) {
  if (!Number.isSafeInteger(index) || index < 0 || index > bounds.last) throw new RangeError('Invalid slider index')
  if (index === 0) return bounds.min
  return index === bounds.last ? bounds.max : stepNumber(bounds.min, bounds.step, 1, bounds.min, bounds.max, false, index)
}

export function trackPositions(values: readonly number[], bounds: TrackBounds, gap: number) {
  if (!Number.isSafeInteger(gap) || gap < 0 || gap > Math.floor(bounds.regularSteps / Math.max(1, values.length - 1))) throw new RangeError('Invalid thumb gap')
  const ordered = values.map(value => trackIndex(value, bounds)).sort((a, b) => a - b)
  return ordered.reduce<number[]>((result, index, thumb) => {
    const remaining = ordered.length - thumb - 1
    const end = gap && remaining ? bounds.regularSteps - remaining * gap : bounds.last
    result.push(clampNumber(index, thumb ? result[thumb - 1]! + gap : 0, end))
    return result
  }, [])
}

export function thumbBounds(positions: readonly number[], index: number, bounds: TrackBounds, gap: number) {
  const next = positions[index + 1]
  const end = next === bounds.last && gap ? bounds.regularSteps : next
  return {
    min: index ? positions[index - 1]! + gap : 0,
    max: end === undefined ? bounds.last : end - gap,
  }
}
