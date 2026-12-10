import test from 'node:test'
import assert from 'node:assert/strict'
import { trackBounds, trackIndex, trackValue, trackPositions, thumbBounds } from '../dist/range.js'

// Enumerate small independent integer-coordinate grids. The partial last
// interval is not a full step, so the oracle uses distances in input units.
function* sortedTuples(size, length, prefix = []) {
  if (prefix.length === length) { yield prefix; return }
  for (let index = prefix.at(-1) ?? 0; index < size; index++) {
    yield* sortedTuples(size, length, [...prefix, index])
  }
}

function feasible(indices, points, separation) {
  return indices.every((index, i) => Number.isInteger(index) && index >= 0 && index < points.length &&
    (i === 0 || points[index] - points[indices[i - 1]] >= separation))
}

test('thumb normalization and allowed moves agree with exhaustive independent gap feasibility', () => {
  for (const [low, high, step] of [[0, 6, 2], [0, 7, 2], [-3, 5, 3], [-5, -2, 1], [4, 4, 1], [0, 2, 5], [0, 12, 1]]) {
    const points = []
    for (let value = low; value <= high; value += step) points.push(value)
    if (points.at(-1) !== high) points.push(high)
    const grid = trackBounds(low, high, step)
    assert.deepEqual(points.map((_, i) => trackValue(i, grid)), points)
    for (let count = 1; count <= (points.length > 10 ? 3 : 4); count++) {
      const tuples = [...sortedTuples(points.length, count)]
      for (let gap = 0; gap <= 3; gap++) {
        if (count === 1 && gap !== 0) continue
        const possible = tuples.some(tuple => feasible(tuple, points, gap * step))
        for (const requested of tuples) {
          const supplied = Object.freeze(requested.map(index => points[index]).reverse())
          const context = JSON.stringify({ low, high, step, count, gap, requested })
          if (!possible) {
            assert.throws(() => trackPositions(supplied, grid, gap), RangeError, context)
            continue
          }
          const result = trackPositions(supplied, grid, gap)
          assert.equal(result.length, count, context)
          assert.ok(feasible(result, points, gap * step), context)
          if (feasible(requested, points, gap * step)) assert.deepEqual(result, requested, context)
          assert.deepEqual(trackPositions(result.map(index => points[index]), grid, gap), result, context)
          for (let thumb = 0; thumb < count; thumb++) {
            // Try every possible replacement while keeping all other thumbs
            // fixed. This checks both inclusion and exclusion, not just that
            // the reported bounds contain the current position.
            const allowed = points.flatMap((_, index) => {
              const candidate = [...result]; candidate[thumb] = index
              return feasible(candidate, points, gap * step) ? [index] : []
            })
            const limits = thumbBounds(Object.freeze([...result]), thumb, grid, gap)
            assert.deepEqual(limits, { min: allowed[0], max: allowed.at(-1) }, context + ' thumb ' + thumb)
          }
        }
      }
    }
  }
})

// Fixed seed: sample both exponent extremes and ordinary shifted grids. This
// checks global properties at sparse indices without allocating huge grids.
test('wide-scale grids preserve endpoints, order and index identity at sparse coordinates', () => {
  let seed = 0x9e3779b9
  const random = () => {
    seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5
    return (seed >>> 0) / 4294967296
  }
  let grids = 0, samples = 0
  for (let trial = 0; trial < 512; trial++) {
    const unit = 10 ** (Math.floor(random() * 632) - 323)
    const min = (random() * 18 - 9) * unit
    const max = min + (random() * 9 + 0.001) * unit * 10 ** (-Math.floor(random() * 17))
    const step = (random() * 9 + 0.1) * unit * 10 ** (-Math.floor(random() * 23))
    if (![min, max, step].every(Number.isFinite) || max <= min || step <= 0) continue
    const grid = trackBounds(min, max, step)
    const context = JSON.stringify({ min, max, step, grid })
    grids++
    assert.ok(Number.isSafeInteger(grid.last) && grid.last > 0, context)
    assert.ok(grid.step >= step, context)
    assert.equal(trackValue(0, grid), min, context)
    assert.equal(trackValue(grid.last, grid), max, context)
    const indices = new Set([0, 1, 2, 3, grid.last - 3, grid.last - 2, grid.last - 1, grid.last,
      Math.floor(grid.last / 2), ...Array.from({ length: 6 }, () => Math.floor(random() * grid.last))])
    for (const index of indices) {
      if (index < 0 || index > grid.last) continue
      samples++
      const value = trackValue(index, grid)
      assert.equal(trackIndex(value, grid), index, context + ' index ' + index)
      if (index < grid.last) assert.ok(trackValue(index + 1, grid) > value, context + ' index ' + index)
    }
  }
  assert.ok(grids >= 450 && samples >= 4000, 'deterministic sweep must exercise a substantial corpus')
})
