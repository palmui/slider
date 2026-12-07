# @palmui/slider

Decimal-safe range algorithms for ElasticSlider and TrackSlider, including partial final steps and multiple thumbs. Uses the shared numeric helpers from @palmui/forms/number, not a second implementation. Import `@palmui/slider/styles.css` after tokens and styles. Native bindings own pointer gestures, range values, focus, keyboard, ARIA and form resets. Application code supplies the existing markup; Vue owns its own rendering.

```ts
import { trackBounds, trackIndex, trackValue } from '@palmui/slider'
const grid = trackBounds(0, 1, 0.3)
trackValue(trackIndex(1, grid), grid) // 1
```

Source and CSS: palmui/palmui.github.io@cba3db0224656edaecef0737e84bd1f5fa418e2e. Run `npm test`.

## Native sliders

`mountElasticSlider(root, rangeInput, options)` binds the horizontal elastic markup and its value output. `mountTrackSlider({root, axis, rail, thumbs:[{element,input}]}, options)` binds a fixed number of native range inputs in the track markup. Set accessible labels and native form/name attributes in HTML. Optional mark elements use `data-slider-mark` with the numeric value. Track values are always arrays (including a single thumb); use `setValue` with the same thumb count. Options include bounds, step, gap, orientation, inversion, formatting and input/commit callbacks. Programmatic changes and form resets are silent. Destroy cancels active gestures and removes listeners. Bounds and thumb membership require remounting. Run `npm test` and `npm run test:browser`.

Track indices use exact decimal quotient arithmetic and are limited to safe integers. An impractically fine step may be widened to a representable spacing at extreme magnitudes; the minimum and maximum remain reachable. Partial end steps are still included, and nearest-value ties select the higher value. Ordinary decimal grids retain their requested step.

Native track thumbs must initially share one form owner. Both bindings respect disabled fieldsets and suppress stale commits if an onInput callback authoritatively changes the value, locks or destroys the binding. Setting an unchanged value does not cancel an active gesture.
