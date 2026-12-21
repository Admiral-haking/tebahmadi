# Anonymous production probes, 2026-12-21

Optional private process and MongoDB timing collection is documented in
[origin metrics](origin-metrics.md). It requires deployment-side activation.

One client, fresh curl connections, 20 attempts per URL spaced about 1.2 seconds apart. Times in ms, nearest-rank percentiles, median of central pair. Excluded timeouts (14 s) from distributions. No P99 estimate at this sample size. Checkout is a state of /cart, not separately exercised with a production identity.

| Route | Completed | HTTP | Timeout | Min | Median | P75 | P90 | P95 | Max | Median DNS / TCP / TLS / pretransfer to first byte / body |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| / | 20 | 200 | 0 | 270 | 310 | 329 | 395 | 632 | 942 | 34 / 27 / 44 / 188 / 331 |
| /store/herbal-supplements | 20 | 200 | 0 | 235 | 307 | 369 | 599 | 1157 | 1365 | 33 / 29 / 43 / 193 / 159 |
| /product/pumpkin-seed-oil-250ml | 20 | 200 | 0 | 232 | 288 | 317 | 395 | 2441 | 5251 | 32 / 28 / 44 / 169 / 152 |
| /search?q=oil | 20 | 200 | 0 | 249 | 326 | 388 | 462 | 690 | 2486 | 31 / 29 / 43 / 220 / 130 |
| /cart | 20 | 200 | 0 | 234 | 288 | 320 | 348 | 369 | 5278 | 37 / 27 / 46 / 170 / 143 |
| /yalda | 19 | 404 | 1 | 225 | 269 | 312 | 367 | 2369 | 2369 | 33 / 29 / 44 / 156 / 146 |
| /admin/campaigns | 19 | 404 | 1 | 190 | 233 | 248 | 312 | 398 | 398 | 32 / 27 / 44 / 122 / 114 |

Timeout rate was 5% on each of the last two routes and zero elsewhere. Their completed responses were all 404 and do not measure campaign rendering. The other five routes completed with HTTP 200. DNS accounted for 5041 ms of the cart maximum and 5044 ms of the product maximum. This does not establish the cause of the earlier 6540 ms observation. Search took 2486 ms on one request despite pretransfer completing at 145 ms. The interval includes network, edge and origin. Do not attribute it to Mongo from client timings.

Set STORE_TIMING=1 privately to log phase, duration, success and RSS for failures, durations of at least 100 ms and a 2% sample of other calls. Cache reads include loading on misses. Loader and read timings overlap. Sampled logs cannot give exact hit rates. Compare resolver and origin traces on the same time window before changing hosting or DNS. No origin CPU, GC, pool wait, event-loop, middleware, external service spans or field INP available. This is not a matched before/after comparison.

## Local Chrome comparison

Two production-mode builds from this integration pass, before and after the cart hydration and Yalda illustration changes. One navigation per page per build, 390×844, unthrottled, localhost, empty Mongo URI, third-party network blocked, new browser contexts, Yalda preview on. Two seconds of observation after load. Resource Timing encoded body sizes include deferred requests. Image column counts img initiators only. External stylesheet bytes exclude inline CSS. Font bytes were 121476 each. CLS column sums observed shifts without recent input.

| Route | TTFB ms before → after | LCP ms before → after | CLS before → after | JS bytes before → after | CSS after | Images after | Resources after | Longest task ms after |
|---|---|---|---|---|---:|---:|---:|---:|
| / |474 → 168|632 → 292|0.404 → <0.001|625018 → 625037|1499|167020|76|115|
| /store |53 → 50|116 → 104|<0.001 → <0.001|619767 → 619786|1499|0|72|0|
| /cart |60 → 123|124 → 204|<0.001 → <0.001|661640 → 661676|1499|37521|72|94|
| /yalda |57 → 54|172 → 300|<0.001 → <0.001|626674 → 626728|2723|0|67|52|

One run cannot demonstrate a CLS fix or a speed regression. Investigate intermittent homepage shifts and script execution on populated pages. These transfers exceed 200 KB over the observation window. No Lighthouse, real-device or origin performance claim.

## 2026-12-21 · public edge sample

Five interleaved GET requests per path from one client, fresh curl process per request, one second idle between requests. All values in ms. The resolver and TCP measurements reflect this client network and may include a proxy. TLS is appconnect minus connect. Post-TLS wait includes network, CDN and application work. Transfer is total minus TTFB.

|Path|HTTP|DNS median|TCP median|TLS median|Post-TLS median|TTFB min / median / max|Transfer median|
|---|---|---:|---:|---:|---:|---:|---:|
| / | 200 | 0.018|0.089|580.842|572.843 | 1082 / 1154 / 1494 | 826.98 |
| /cart | 200 | 0.02|0.085|527.293|580.447 | 1063 / 1098 / 1329 | 335.13 |
| /yalda | 404 | 0.016|0.087|539.378|477.939 | 909 / 1036 / 1536 | 271.939 |

The ArvanCloud domain was active and assigned name servers matched current delegation. No DNS or cache settings were changed. Yalda returned a 404 for every request and is excluded from successful storefront comparisons. Both successful paths missed the 500 ms median target. The previous 6.54 s delay was not reproduced. Five observations cannot establish tail latency, origin timing, cache hit rates or browser rendering performance.
