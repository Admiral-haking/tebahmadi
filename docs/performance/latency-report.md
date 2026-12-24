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

## 2026-12-22 · current public edge sample

Ten sequential anonymous requests per route from the development host, using
fresh curl processes with a 14-second timeout and 250 ms between requests.
The reported percentiles use nearest rank. At ten samples, P95 is the maximum
and P99 is not meaningful. These timings include the client network, CDN and
origin. They do not identify the responsible layer.

| Route | Responses | Min | Median | P75 | P90 / P95 / max | Median DNS / TCP / TLS / total |
|---|---:|---:|---:|---:|---:|---:|
| `/` | 10 × 200 | 305 | 451 | 768 | 1820 / 2033 / 2033 | 90 / 119 / 50 / 785 |
| `/store/herbal-supplements` | 10 × 200 | 335 | 411 | 595 | 673 / 2272 / 2272 | 94 / 121 / 47 / 604 |
| `/product/pumpkin-seed-oil-250ml` | 10 × 200 | 288 | 391 | 589 | 641 / 685 / 685 | 85 / 124 / 51 / 566 |
| `/search?q=oil` | 10 × 200 | 334 | 393 | 501 | 669 / 1941 / 1941 | 90 / 128 / 48 / 596 |
| `/cart` | 10 × 200 | 322 | 362 | 443 | 658 / 3134 / 3134 | 95 / 121 / 47 / 523 |
| `/yalda` | 10 × 404 | 281 | 372 | 527 | 1084 / 2482 / 2482 | 102 / 128 / 49 / 494 |
| `/admin/campaigns` | 10 × 404 | 256 | 282 | 322 | 332 / 1498 / 1498 | 85 / 109 / 43 / 448 |

All 70 requests completed. The five ordinary storefront routes returned HTTP
200. The campaign and anonymous admin paths returned 404, so their numbers
describe those responses rather than campaign rendering or authenticated admin
work. `/cart` is not an authenticated checkout measurement. Public storefront
median TTFB met the 500 ms target in this small sample, while P95 equalled
2033 ms on home, 2272 ms on category, 1941 ms on search and 3134 ms on cart.
This confirms that the long tail remains. It does not attribute it to DNS,
TLS, CDN, server rendering, database or external services.

The ArvanCloud API again reported an active DNS zone with current name servers
matching the assigned pair. Apex and `www` A records remain proxied with a
120-second TTL. Live `dig` results resolved to ArvanCloud addresses. No DNS,
firewall, cache or routing settings were changed. Origin and CDN telemetry are
still required to diagnose the intermittent tail.

## 2026-12-22 · short follow-up edge sample

Three sequential fresh curl requests per route from the development host,
12-second timeout, no cache-busting parameters. The sample is too small for
percentiles; values below are min / median / max in milliseconds. TTFB includes
network, CDN and origin work. Sizes are downloaded response bytes without
content encoding requested by curl.

| Route | HTTP | TTFB min / median / max | Median DNS / TCP / TLS / total | Response bytes |
|---|---:|---:|---:|---:|
| `/` | 200 | 422 / 507 / 929 | 34 / 71 / 127 / 1193 | 354447 |
| `/store` | 200 | 289 / 1020 / 1075 | 25 / 59 / 103 / 1162 | 198111 |
| `/cart` | 200 | 286 / 365 / 388 | 26 / 55 / 102 / 479 | 202199 |
| `/search?q=عسل` | 200 | 270 / 306 / 323 | 26 / 70 / 117 / 448 | 196231 |

This low-impact sample did not reproduce a 6.54-second delay. It observed a
1.075-second maximum TTFB on `/store` and 0.929 seconds on `/`. It neither
establishes a tail distribution nor identifies server, database, CDN or
network responsibility. Production origin spans, cache observations, and
host CPU/memory/event-loop telemetry are still unavailable from this client.

## 2026-12-22 · ArvanCloud configuration inspection

Read-only ArvanCloud API inspection found `tebahmadi.ir` active with DNS cloud
enabled and the current nameservers `g.ns.arvancdn.ir` and `v.ns.arvancdn.ir`.
The apex and `www` A records are proxied with a configured TTL of 120 seconds.
The domain's aggregated report flag is off, and the account has no Edge
Compute instances. A live `dig` query from the development host returned the
same nameserver pair and ArvanCloud addresses. No DNS, CDN, firewall, cache or
routing settings were changed. These facts explain why this inspection cannot
provide request-level CDN timing or origin CPU/database telemetry; origin
instrumentation or an approved reporting configuration is still needed for
the 6.54-second tail diagnosis.
