# Settings reads and preview cost

The public layout now uses loadSiteConfig, sharing the tagged read with home. React cache coalesces repeated configuration and site-info calls per server render. Existing settings writes invalidate SITE_CONFIG and SETTINGS. No auth, checkout, price or inventory reads were moved into public caches.

## Local observations
Chrome 159 headless, 390 × 844, loopback Next production mode, fresh browser context per route, external requests blocked, no CPU/network throttling, Mongo disabled, one navigation per cell, two seconds after load. The control used an archive of HEAD with the two local visual changes. The edited checkout loaded local environment settings with Mongo explicitly blank. Different build activity, environment and server warmth confound timing. These measurements cannot establish gains or predict production.

| Path | TTFB ms before → after | LCP ms | Layout shift sum | Same-origin resource entries | JS bytes | CSS bytes | img bytes |
|---|---|---|---|---|---|---|---|
| / | 473 → 320 | 608 → 496 | .392 → <.001 | 76 → 75 | 624672 → 624957 | 1499 → 1499 | 167020 → 158276 |
| /store | 65 → 108 | 128 → 232 | <.001 both | 72 → 72 | 619395 → 619724 | 1499 → 1499 | 0 → 0 |
| /cart | 62 → 117 | 128 → 220 | <.001 both | 72 → 72 | 660612 → 660896 | 1499 → 1499 | 37521 → 37521 |
| /yalda | 75 | 208 | <.001 | 63 | 626789 | 2375 | 0 |

Bytes sum Resource Timing encodedBodySize for JS and CSS URLs and img initiators. This includes late loads and prefetch, excludes inline styles and the document. Layout shift is the sum without recent input over this short observation. The homepage difference in image requests and shifts needs repeated investigation. Store and cart were slower in this sample. The observed JS totals exceed 200 KB. No verified production improvement, DB timing or field Web Vitals result. Prioritize a cold navigation trace separating hydration from prefetch, then repeat against a representative database.

## Follow-up measurement on 2026-12-21
Anonymous sequential curl GETs from the development host to https://tebahmadi.ir/ recorded http_code, time_starttransfer, time_pretransfer and num_connects. Twenty separate curl processes gave median TTFB 349 ms, nearest-rank P95 1227 ms and max 6537 ms. Median pretransfer was 102 ms. A second curl invocation made 20 requests on one connection. The first took 265 ms to first byte. The remaining 19 showed zero new connections, median 185 ms and P95 630 ms (the maximum at this sample size). All 40 responses were 200. Fresh connections are not proof of cold application or DB caches. No deployment was performed. The network handshake alone does not explain the long tail. Correlation with production server timing, pool wait, CPU and cache telemetry is outstanding.

With Chrome 159, a local Mongo fixture containing one slide, a fresh production-mode Next cache, four fresh 390 × 844 contexts and external traffic blocked, the original checkout requested /api/slides after SSR on 4/4 visits. The updated carousel did so on 0/4. Both served the slide in HTML. When the local server cache returned an empty list, the updated client retained recovery fetches on 4/4 visits. This verifies a request reduction only. The admin editor is route-local. Build estimates remained 183 kB for home and 288 kB for cart.
