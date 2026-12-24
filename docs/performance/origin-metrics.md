# Private origin metrics

Set `STORE_RUNTIME_METRICS=1` in the Node server environment and restart the
application to enable metrics. It is off by default. Every process writes a
`[store-runtime]` summary as a JSON payload approximately once per minute to
its server log.
Restrict access to those logs and apply the existing retention policy.

The summary contains process CPU percentage, RSS and heap usage, event-loop
utilization and delay, GC count and duration, and bounded MongoDB command and
pool-checkout timings. CPU percentage can exceed 100 on multiple cores.
Event-loop delay uses a 20 ms sampling resolution. Mongo p50, p75, p90, p95
and p99 are upper histogram buckets, or null when no samples exist or the
percentile exceeds 5 s. P99 requires at least 100 samples.
Command duration includes driver and network time and is not server-only query
execution time. Pool checkout time can include connection creation.

Only allowlisted command names, counts and durations are retained. The logs
exclude query contents, replies, addresses and customer identifiers. Initial
connection establishment occurs before the monitoring listener is attached.
Use the existing `STORE_TIMING=1` phase logs for application operations.

Compare timestamps with edge request logs and MongoDB server telemetry to
separate network, origin, query execution and pool contention. The application
cannot observe client DNS, TLS negotiation, field INP or CDN cache hits from
these metrics. Disable the flag and restart to remove monitoring overhead.
