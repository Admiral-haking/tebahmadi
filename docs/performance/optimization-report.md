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

## Deferred account UI and responsive banner, 2026-12-22

The account profile form and its rich-text dependencies were included in the
root layout's JavaScript. The form now loads when the account drawer opens.
The login dialog also loads on demand. Disabled popups are not mounted, and
the Zibal trust script loads when its footer badge approaches the viewport.
The fallback home banner uses responsive WebP candidates generated from the
existing artwork. Store and cart mobile gutters are set in the critical CSS.

The following medians use three fresh Chrome 159 contexts per route, a
390 × 844 viewport, reduced motion, external requests blocked, and an
800 ms post-load observation. Both builds used Next production mode with
isolated local MongoDB fixtures. The control was commit `353210014`.
Script bytes are CDP encoded transfer sizes for script resources observed
during the window, including prefetch. They are not initial-only compressed
bundle sizes. Image and CSS counts use the same method.

| Route | TTFB ms before → after | LCP ms | CLS | Script bytes | Image bytes |
|---|---:|---:|---:|---:|---:|
| / | 47 → 56 | 332 → 324 | .062 → .0122 | 635554 → 308605 | 135468 → 18746 |
| /store | 43 → 42 | 136 → 144 | .1343 → .1343 | 629191 → 367889 | 906 → 906 |
| /product/e2e-herbal | 44 → 36 | 376 → 328 | .0121 → .0121 | 654022 → 349531 | 1962 → 1962 |
| /cart | 42 → 44 | 92 → 96 | .4283 → .3899 | 673857 → 405757 | 906 → 906 |

CSS transfer was 4971 bytes in each sample. The Yalda fixture rendered the
not-found screen, so its measurements do not represent a published campaign.
Run `PERF_ORIGIN=http://127.0.0.1:3198 E2E_CHROME_PATH=/usr/bin/google-chrome node scripts/measure-storefront.mjs`
against an isolated local production build to repeat the browser sampling.

Lighthouse 12.8.2 used simulated throttling, its default mobile and desktop
presets, and blocked HTTPS requests. Each score is from one local homepage
run per preset and build. Mobile performance went from 68 to 78, with LCP
7516 to 4956 ms and total blocking time 351 to 222 ms. Desktop performance
went from 95 to 98, with LCP 1480 to 1185 ms. Final accessibility was 100 in
both runs. Mobile performance and LCP targets remain unmet. Store and cart
layout shifts still exceed .1 in short local sampling. Field INP,
production latency, memory, CPU and cache effectiveness remain unverified.

## Server-rendered RTL styles, 2026-12-22

The RTL theme now streams its Emotion styles through the MUI Next.js
provider. The initial HTML also retains the header and mobile gutter rules
through hydration. The footer reuses the site information already loaded by
the layout.

In a local production build with isolated MongoDB fixtures, Chrome 159,
reduced motion and external requests blocked, a 1.6-second trace measured
the sum of layout shifts without recent input. The control was one run.
The updated values below were consistent across three runs except desktop
cart, which ranged from 0.0498 to 0.0647 before the footer change. The final
footer change measured 0.0498 in one further trace.

| Route | 390px control → updated | 1440px control → updated |
|---|---:|---:|
| / | 0.0121 → 0.0057 | 0.0027 → 0.0003 |
| /store | 0.1595 → 0.0057 | 0.0520 → 0.0003 |
| /product/e2e-herbal | 0.0121 → 0.0057 | 0.0028 → 0.0003 |
| /cart | 0.3899 → 0.0057 | 0.5370 → 0.0498 |

The separate three-run mobile sampler measured 0.0057 CLS on the four store
routes. The local Yalda preview still measured 0.2594 CLS. This is a short
lab observation, and the control sample is too small to establish field
performance. The preview is not a published campaign. Mobile Lighthouse,
field INP and production timings were not remeasured for this change.

## Search form dependencies, 2026-12-22

The shared search form now uses React state for its single string field.
It no longer imports the form resolver, React Hook Form or Zod. Submission,
query preservation and navigation remain covered by browser tests.

With the same Next.js 15.5.29 production build configuration, the build
reported first-load JavaScript for `/store/[...slug]` at 266 kB before
and 225 kB after this change. The shared figure remained 103 kB.
These are build estimates and do not measure browser transfer or field
performance. The route remains above the 200 kB target.

The search browser fixture also exercises published results. Before deployment,
inspect the existing MongoDB text indexes and run
`node scripts/search-indexes.mjs` with the intended `MONGO_URI` after
reviewing the database load window. The script adds missing text indexes and
leaves existing indexes intact. An incompatible existing text index stops the
script for manual review. No production index was changed in this work.
