# ArvanCloud read-only audit

On 2026-12-22, the connected ArvanCloud account reported the domain active
with full DNS management. The assigned and current name server lists matched.
The apex and www A records were proxied with a 120-second TTL. DNSSEC was
disabled and smart routing was off. These are configuration observations and
do not establish cache hit rates or explain origin latency.

No DNS, firewall, cache or routing settings were changed. Check registrar
support and the DS record procedure before considering DNSSEC changes.
Origin CPU, database pool waits, cache hit rates and CDN analytics require
separate telemetry access. See [latency measurements](latency-report.md)
and [private origin metrics](origin-metrics.md).

Reference [ArvanCloud documentation](https://docs.arvancloud.ir/fa/).
