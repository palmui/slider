# @palmui/slider

Decimal-safe range algorithms for ElasticSlider and TrackSlider, including partial final steps and multiple thumbs. Uses the shared numeric helpers from @palmui/forms/number, not a second implementation. Import `@palmui/slider/styles.css` after tokens and styles. Pointer gestures, rendering, form submission and keyboard events are adapter responsibilities in this extraction.

```ts
import { trackBounds, trackIndex, trackValue } from '@palmui/slider'
const grid = trackBounds(0, 1, 0.3)
trackValue(trackIndex(1, grid), grid) // 1
```

Source and CSS: palmui/palmui.github.io@cba3db0224656edaecef0737e84bd1f5fa418e2e. Run `npm test`.
