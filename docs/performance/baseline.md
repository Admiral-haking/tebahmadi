# Store baseline
Checkout 5b2c7aa1b with local announcement and CSS changes. Node 22.18, Next 15.5.7, React 19.1, MUI 7.3.4, Mongoose 8.18.3. One anonymous curl -LsS GET https://tebahmadi.ir/ from the development host returned 200, TTFB 2.244729 s, 354447 body bytes without compression negotiation. HTML contained 24 img, 50 script and 9 link tags. These counts include inline scripts and are not network counts. Deployment revision and cache temperature unknown.

Root metadata, root layout and home request site info. Home uses tagged site configuration while the force-dynamic public layout independently awaits SiteConfig.findOne for SmartPopup. Mongo already coalesces connection attempts. Auth fetches /api/me and cart reconciles variant availability. Payment adapters call finalizeSuccessfulPayment after verification. Keep those data paths private.

No field INP, Lighthouse, LCP, CLS, API percentiles, database timings, resource utilization, cache hit rates or browser transfer waterfall measured. Other routes lack controlled baseline measurements.

A separate local control was built from the same commit with the two existing announcement edits, no Mongo connection and no developer env file. The paired measurements and limitations are in [optimization report](optimization-report.md).
