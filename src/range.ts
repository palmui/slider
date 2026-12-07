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

const maxRegularSteps = Number.MAX_SAFE_INTEGER - 1
// Decimal strings, rather than a floating subtraction/division, define the
// grid. This matches the shared forms arithmetic and keeps indices exact.
function decimal(value: number) {
  const [mantissa = '0', exponent = '0'] = value.toString().split('e')
  return {
    coefficient: BigInt(mantissa.replace('.', '')),
    scale: (mantissa.split('.')[1]?.length ?? 0) - Number(exponent),
  }
}
function decimalIntegers(values: readonly number[]) {
  const parts = values.map(decimal)
  const scale = Math.max(0, ...parts.map(part => part.scale))
  return { scale, integers: parts.map(part => part.coefficient * 10n ** BigInt(scale - part.scale)) }
}
function regularCount(min: number, max: number, step: number): bigint {
  const { integers: [lower, upper, increment] } = decimalIntegers([min, max, step])
  return (upper! - lower!) / increment!
}
const bits = new DataView(new ArrayBuffer(8))
function adjacentPositive(value: number, direction: -1 | 1) {
  bits.setFloat64(0, value)
  bits.setBigUint64(0, bits.getBigUint64(0) + BigInt(direction))
  return bits.getFloat64(0)
}
function resolution(magnitude: number) {
  const next = adjacentPositive(magnitude, 1)
  return Number.isFinite(next) ? next - magnitude : magnitude - adjacentPositive(magnitude, -1)
}

export function trackBounds(min: number, max: number, step: number) {
  const bounds = sliderBounds(min, max, step)
  const span = bounds.max - bounds.min
  if (span === 0) return { ...bounds, regularEnd: bounds.min, regularSteps: 0, last: 0 }
  // At extreme magnitudes, a nominal step smaller than the representable
  // spacing creates duplicate thumb values. Widen it only when needed.
  const spacing = resolution(Math.max(Math.abs(bounds.min), Math.abs(bounds.max)))
  const integralGrid = Number.isInteger(bounds.min) && Number.isInteger(bounds.max) &&
    Number.isInteger(bounds.step) && spacing >= 1 && bounds.step % spacing === 0 && bounds.min % spacing === 0
  const minimumStep = integralGrid ? spacing : adjacentPositive(spacing, 1)
  bounds.step = Math.max(bounds.step, minimumStep, span / maxRegularSteps)
  let count = regularCount(bounds.min, bounds.max, bounds.step)
  // Division of the floating span can round the bound down by one ULP.
  // Compute the real decimal quotient before converting to a JS index.
  while (count > BigInt(maxRegularSteps)) {
    bounds.step = adjacentPositive(bounds.step, 1)
    count = regularCount(bounds.min, bounds.max, bounds.step)
  }
  const regularSteps = Number(count)
  const regularEnd = regularSteps === 0 ? bounds.min :
    stepNumber(bounds.min, bounds.step, 1, bounds.min, bounds.max, false, regularSteps)
  return { ...bounds, regularEnd, regularSteps, last: regularSteps + Number(regularEnd < bounds.max) }
}

export type TrackBounds = ReturnType<typeof trackBounds>

export function trackIndex(value: number, bounds: TrackBounds) {
  const target = clampNumber(finiteNumber(value) ?? bounds.min, bounds.min, bounds.max)
  if (target === bounds.min) return 0
  if (target === bounds.max) return bounds.last
  const { integers: [lower, increment, point] } = decimalIntegers([bounds.min, bounds.step, target])
  const base = Math.min(bounds.regularSteps, Number((point! - lower!) / increment!))
  // Check neighboring representable values, plus the optional partial endpoint.
  // Comparing decimal distances preserves half-up ties (e.g. .95 on .3 steps).
  const candidates = new Set([Math.max(0, base - 1), base,
    Math.min(bounds.regularSteps, base + 1), Math.min(bounds.regularSteps, base + 2), bounds.last])
  const indices = [...candidates]
  const { integers } = decimalIntegers([target, ...indices.map(index => trackValue(index, bounds))])
  let best = indices[0]!, bestDistance: bigint | undefined
  for (const [i, index] of indices.entries()) {
    const delta = integers[i + 1]! - integers[0]!
    const distance = delta < 0n ? -delta : delta
    if (bestDistance === undefined || distance < bestDistance || (distance === bestDistance && index > best)) {
      best = index; bestDistance = distance
    }
  }
  return best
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
