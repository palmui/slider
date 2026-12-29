# Palm UI Slider

Elastic and track sliders with decimal-safe stepping, keyboard and pointer input, multiple thumbs and native form values. Range calculations can be used without the DOM.

## Setup

Source-package documentation for 0.1.0; registry availability is not assumed. Obtain compatible source-built archives of core, tokens, styles, forms, slider; the [gallery bootstrap](https://github.com/palmui/palmui.github.io/blob/main/scripts/bootstrap.mjs) records the pinned dependency set and packaging order. Install the matching archives in the consumer application. For styled DOM controls, import:

```ts
import '@palmui/tokens/palm.css';
import '@palmui/styles/index.css';
import '@palmui/slider/styles.css';
```

## Usage

```ts
import { trackBounds, trackIndex, trackValue } from '@palmui/slider';

const grid = trackBounds(0, 1, 0.3);
trackValue(trackIndex(1, grid), grid); // 1
```

## Range API

- `sliderBounds(min, max, step)` normalizes numeric bounds; `snapSliderValue(value, bounds)` snaps to the grid.
- `trackBounds(min, max, step)` includes partial final steps; `trackIndex(value, bounds)` maps a value to the nearest index; `trackValue(index, bounds)` maps a valid integer index back to a value and throws RangeError for invalid indices.
- `trackPositions(values, bounds, gap)` sorts and constrains thumb positions; `thumbBounds(positions, index, bounds, gap)` calculates the permitted range. Gaps are measured in steps, not value units.

## Native sliders

`mountElasticSlider(root, rangeInput, options)` binds the horizontal elastic markup and its value output. `mountTrackSlider({root, axis, rail, thumbs:[{element,input}]}, options)` binds a fixed number of native range inputs in the track markup. Set accessible labels and native form/name attributes in HTML. Optional mark elements use `data-slider-mark` with the numeric value. Track values are always arrays (including a single thumb); use `setValue` with the same thumb count. Both bindings expose readonly `value`, `setValue`, `setDisabled`, `setReadonly` and `destroy`. Elastic options accept `value` and `format`; track options accept `values`, `minStepsBetweenThumbs`, `orientation`, `inverted`, `format` and `formatSummary`, in addition to shared bounds, step and input/commit callbacks. Defaults for bounds and step are 0, 100 and 1. Programmatic changes and form resets are silent. Destroy cancels active gestures and removes listeners. Bounds and thumb membership require remounting.

Track indices use exact decimal quotient arithmetic and are limited to safe integers. An impractically fine step may be widened to a representable spacing at extreme magnitudes; the minimum and maximum remain reachable. Partial end steps are still included, and nearest-value ties select the higher value. Ordinary decimal grids retain their requested step.

Track controls can be individually disabled. If only some thumbs are disabled at mount, they keep their native disabled state across renders and binding-wide locks. Disabled marks remain disabled. If all thumbs are initially disabled, that initializes the binding-wide switch as before. Blank and nonnumeric `data-slider-mark` values are ignored. Use `data-slider-mark="0"` for zero.

Use Core [`892f401`](https://github.com/palmui/core/commit/892f4018d104d8b3fa7282c1b41fe880c13eb04f) or a compatible build with form reset tracking across DOM roots. This applies when moving a mounted form between a document and a shadow tree.

Native track thumbs must initially share one form owner. Both bindings respect disabled fieldsets and suppress stale commits if an onInput callback authoritatively changes the value, locks or destroys the binding. Setting an unchanged value does not cancel an active gesture. A changed discrete keyboard or native input action supersedes a captured pointer gesture. Reentrant input changes publish only the newest accepted commit.

If a formatter throws, the binding synchronizes its numeric presentation and native form values, cancels the active gesture, and propagates the original exception. A newer reentrant update is not overwritten. If an input or commit callback throws, the already applied value is retained, the gesture is canceled, and the original exception is propagated. No successful commit is emitted after a failed input callback.

### Track presentation

Put the `palm-ui-slider-track__mark-label` class on each labelled mark button and `data-mark-labels` on the track root. Use `data-value="always"` for persistent thumb values. Keep a `palm-ui-slider-track__knob` inside each thumb so hit testing can distinguish the visible knob from an adjacent control's transparent area. Pointer handling belongs to the axis. The native range continues to own keyboard focus and the submitted value.

`mountTrackSlider` manages layout automatically. Other renderers can use `trackThumbHit(thumbElements, event)` to resolve the pressed thumb index (−1 for a rail press) and `createTrackLayout(axis, rail)` to lay out marks and persistent values. Call `refresh()` after rendering positions or labels and `destroy()` on teardown.

### Browser coverage

`npm run test:browser:coverage` uses normal Playwright discovery in Chromium. It matches the test IDs in the Playwright report to the recorded captures. The output in `coverage/browser/inventory.json` lists captured and skipped tests and any spec files outside the run.

## Component guides

[slider](https://github.com/palmui/palmui.github.io/blob/main/docs/components/slider.md). [Vue adapter](https://github.com/palmui/vue/tree/main/packages/slider). The gallery uses pinned dependencies; its examples are not a complete reference for every source revision.

MIT — [license](LICENSE).
