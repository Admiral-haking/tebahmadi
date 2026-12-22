# Campaign security review

## Local review

The campaign administration routes re-read permissions from the database.
Financial operations also require the administrator role. Refund operations
require accounting administration. JSON mutations reject cross-site browser
requests. Customer-facing prices and rewards are revalidated at checkout.

The fortune endpoint now rejects cross-site origins before reading campaign
state. Event ingestion counts actual request bytes before JSON parsing, even
when Content-Length is absent or incorrect. The in-process fallback rate
limiter rejects new buckets at capacity.
The middleware forwards only the public event POST and the exact reconciliation
GET to their handlers. The reconciliation handler requires its bearer secret.
Attribution cookies are now set after authorization, so attribution parameters
cannot bypass the middleware's access checks.

Regression tests cover cross-site requests, oversized event bodies and the
bucket limit. The production dependency audit reported no vulnerabilities in
the installed production dependency tree at review time. A secret scan found
three matches in payment test fixtures and none in the reviewed campaign,
administration or library paths. Review scanner matches when fixtures change.

## Deployment checks

Client IP rate limiting uses forwarded headers. Configure the trusted ingress
to overwrite untrusted incoming forwarding headers and prevent direct access
to the origin. The deployed proxy chain and header behavior still require
verification. Configure the canonical application origin for browser origin
checks. Retain edge rate limits as well as application limits.

This review did not include live penetration testing, provider credentials or
production infrastructure access.

## Focused follow-up, 2026-12-22

The campaign editor, customer event ingestion, cart/checkout boundary, Zibal
refund adapter and refund administration routes were rechecked. Administrative
mutations authorize against the database, campaign settlement revalidates the
server quote, public event writes are bounded and rate limited, and the private
generic event preview is rejected by middleware before streaming unless the
JWT carries the administrator role; the page performs a second database-backed
permission check. The local E2E suite passed 47 cases with one duplicate
viewport case skipped.

The skill-provided secret scanner reported zero findings in the reviewed
campaign, payment, admin API and middleware paths. `npm audit --omit=dev
--audit-level=high` reported zero vulnerabilities in the current production
dependency tree. These checks do not replace a full-repository historical
secret scan or live penetration test.

ArvanCloud's read-only API showed the active CDN domain has aggregate reporting
disabled and the account has no Edge Compute instance. The trusted ingress
header chain and origin-level timing remain unverified. Provider refund code
matches Zibal's published platform contract, but merchant platform credentials
and an isolated refund sandbox were unavailable for provider-side execution.
