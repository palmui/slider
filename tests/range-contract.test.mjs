import test from 'node:test'
import assert from 'node:assert/strict'
import { sliderBounds, snapSliderValue, trackBounds, trackIndex, trackValue, trackPositions, thumbBounds } from '../dist/index.js'

test('decimal track grids match an independent exhaustive integer-distance oracle', () => {
  // Generate the reference grid in small integer units, never using the
  // production bounds, rounding, stepping or index helpers as an oracle.
  for (const [low, high, increment] of [
    [-100, 100, 20], [-75, 86, 17], [-120, -5, 24], [5, 12, 20], [20, 20, 3], [0, 100, 30],
  ]) {
    const reference = []
    for (let point = low; point <= high; point += increment) reference.push(point)
    const regularSteps = reference.length - 1
    const regularEnd = reference.at(-1)
    if (regularEnd !== high) reference.push(high)
    const bounds = trackBounds(low / 100, high / 100, increment / 100)
    assert.deepEqual(bounds, { min: low / 100, max: high / 100, step: increment / 100,
      regularEnd: regularEnd / 100, regularSteps, last: reference.length - 1 })
    assert.deepEqual(reference.map((_, i) => trackValue(i, bounds)), reference.map(point => point / 100))
    // Half-unit targets include exact midpoints even for odd grid increments.
    for (let twice = 2 * low - 4; twice <= 2 * high + 4; twice++) {
      let best = 0
      for (let i = 1; i < reference.length; i++) {
        if (Math.abs(twice - 2 * reference[i]) <= Math.abs(twice - 2 * reference[best])) best = i
      }
      assert.equal(trackIndex(twice / 200, bounds), best, JSON.stringify({ low, high, increment, twice }))
    }
  }
})

test('slider bound normalization preserves finite endpoints and rejects a nonfinite span', () => {
  assert.deepEqual(sliderBounds(-4, 8, 0.25), { min: -4, max: 8, step: 0.25 })
  assert.deepEqual(sliderBounds(-Infinity, 4, Infinity), { min: 0, max: 4, step: 1 })
  assert.deepEqual(sliderBounds(-4, NaN, NaN), { min: -4, max: 100, step: 1 })
  assert.deepEqual(sliderBounds(-Number.MAX_VALUE, Number.MAX_VALUE, 2), { min: -Number.MAX_VALUE, max: -Number.MAX_VALUE, step: 2 })
  const bounds = sliderBounds(-2, 2, 0.5)
  for (const [input, expected] of [[-100, -2], [100, 2], [-1.76, -2], [-1.75, -1.5], [0.24, 0], [0.25, 0.5], [NaN, -2], [Infinity, -2], [-Infinity, -2]]) {
    assert.equal(snapSliderValue(input, bounds), expected)
  }
})

test('track values and indices reject invalid index coordinates and clamp invalid values', () => {
  const bounds = trackBounds(-2, 3, 0.7)
  assert.equal(trackIndex(-100, bounds), 0)
  assert.equal(trackIndex(100, bounds), bounds.last)
  for (const value of [NaN, Infinity, -Infinity]) assert.equal(trackIndex(value, bounds), 0)
  for (const index of [NaN, Infinity, -Infinity, -1, 0.5, bounds.last + 1, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => trackValue(index, bounds), RangeError)
  }
})

test('multiple thumb positions preserve ordering and respect gaps at partial endpoints', () => {
  const bounds = trackBounds(0, 10, 3)
  const supplied = Object.freeze([10, 3, 9, 0])
  assert.deepEqual(trackPositions(supplied, bounds, 0), [0, 1, 3, 4])
  assert.deepEqual(trackPositions([10, 10], bounds, 0), [4, 4])
  assert.deepEqual(trackPositions([0, 0, 0], bounds, 1), [0, 1, 2])
  assert.deepEqual(trackPositions([10, 10, 10], bounds, 1), [1, 2, 4])
  assert.deepEqual(trackPositions([10, 10], bounds, 3), [0, 4])
  assert.deepEqual(trackPositions([10], bounds, 0), [4])
  assert.deepEqual(trackPositions([], bounds, 0), [])
  assert.deepEqual(supplied, [10, 3, 9, 0])
  for (const gap of [-1, 0.5, NaN, Infinity, 4]) assert.throws(() => trackPositions([0, 10], bounds, gap), RangeError)
  const positions = Object.freeze([1, 2, 4])
  assert.deepEqual(thumbBounds(positions, 0, bounds, 1), { min: 0, max: 1 })
  assert.deepEqual(thumbBounds(positions, 1, bounds, 1), { min: 2, max: 2 })
  assert.deepEqual(thumbBounds(positions, 2, bounds, 1), { min: 3, max: 4 })
  assert.deepEqual(thumbBounds([0, 4], 0, bounds, 0), { min: 0, max: 4 })
  assert.deepEqual(thumbBounds([0], 0, bounds, 0), { min: 0, max: 4 })
})

test('already representable integer grids retain their requested step and full regular endpoint', () => {
  const min = 1e16, max = min + 8
  const bounds = trackBounds(min, max, 2)
  assert.deepEqual(bounds, { min, max, step: 2, regularEnd: max, regularSteps: 4, last: 4 })
  assert.deepEqual(Array.from({ length: 5 }, (_, i) => trackValue(i, bounds)), [min, min + 2, min + 4, min + 6, max])
})

test('grids remain strictly ordered across changes in floating-point spacing', () => {
  for (const [min, max, step] of [
    [-1e16, -1e15, 1],
    [2 ** 53 - 1, 2 ** 53 + 8, 2],
    [2 ** 54 + 8, 2 ** 54 + 12, 1],
  ]) {
    const bounds = trackBounds(min, max, step)
    assert.ok(Number.isSafeInteger(bounds.last) && bounds.last > 0)
    assert.equal(trackValue(0, bounds), min)
    assert.equal(trackValue(bounds.last, bounds), max)
    const indices = new Set([0, 1, 2, 3, Math.floor(bounds.last / 2), bounds.last - 1, bounds.last])
    for (const index of indices) {
      if (index < 0 || index > bounds.last) continue
      const value = trackValue(index, bounds)
      assert.equal(trackIndex(value, bounds), index, `round trip: ${min}, ${max}, ${step}, ${index}`)
      if (index < bounds.last) assert.ok(trackValue(index + 1, bounds) > value, `strict ordering: ${min}, ${max}, ${step}, ${index}`)
    }
  }
})

test('thumb ordering is numeric and zero and larger gaps constrain both neighbors', () => {
  const bounds = trackBounds(0, 20, 1)
  const values = Object.freeze([12, 2, 10, 1])
  assert.deepEqual(trackPositions(values, bounds, 0), [1, 2, 10, 12])
  assert.deepEqual(trackPositions(values, bounds, 2), [1, 3, 10, 12])
  assert.deepEqual(thumbBounds([0, 0], 0, bounds, 0), { min: 0, max: 0 })
  assert.deepEqual(thumbBounds([1, 8, 15], 1, bounds, 3), { min: 4, max: 12 })
  const partial = trackBounds(0, 10, 3)
  assert.deepEqual(thumbBounds([0, 4], 0, partial, 3), { min: 0, max: 0 })
  assert.deepEqual(thumbBounds([0, 4], 1, partial, 3), { min: 3, max: 4 })
})
