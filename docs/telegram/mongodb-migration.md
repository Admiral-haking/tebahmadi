# MongoDB migration

The integration requires current MongoDB driver security fixes. The store now uses Mongoose 9.13.4 and MongoDB driver 7.9.1. Next.js was updated to 15.5.29 and Sharp to 0.35.6. Database data and indexes require no schema migration for the driver upgrade.

## Compatibility changes

- Replace the removed `FilterQuery` type with `QueryFilter`. Dynamic dotted-path filters retain their existing query documents with explicit filter types.
- Opt in to update pipelines at the four existing marketplace synchronization call sites.
- Use document validation and `save()` for single-document creation where stricter model overloads reject existing input types.
- Store new GridFS media types in file metadata and retain support for reading the legacy top-level content type.
- Mongoose 9 requires Node.js 20.19 or later. The existing undici dependency raises the effective minimum to Node.js 22.19.

## Verification

The migration was tested with isolated standalone and replica-set MongoDB instances. Telegram delivery uses mocked Telegram HTTP. Campaign invoice and customer cohort integration tests ran against a temporary replica set with the test endpoints adjusted to its port in the isolated test copy. GridFS upload, metadata and download were verified against a temporary instance. The full test suite, TypeScript, lint and production build were run in the current checkout.

## Changed source files

- `src/app/api/admin/blog/posts/route.ts`
- `src/app/api/admin/orders/route.ts`
- `src/app/api/admin/tapin/overview/route.ts`
- `src/app/api/admin/tracking/route.ts`
- `src/app/api/holoo/products/batch/route.ts`
- `src/app/api/holoo/products/reconcile/route.ts`
- `src/app/api/media/[id]/route.ts`
- `src/app/api/pages/route.ts`
- `src/basalaam/services/create-tracker-record.ts`
- `src/basalaam/services/syncOrders.ts`
- `src/catalog/services/categoryService.ts`
- `src/catalog/services/productService.ts`
- `src/catalog/services/productUtilService.ts`
- `src/content/services/pageService.ts`
- `src/content/services/postService.ts`
- `src/digikala/services/create-tracker-record.ts`
- `src/digikala/services/sync-active-orders.ts`
- `src/digikala/services/sync-history-orders.ts`
- `src/lib/gridfs.migration.test.ts`
- `src/lib/gridfs.ts`
- `src/services/accounting/financialService.ts`
- `src/services/tapin/persist-status.ts`
- `src/services/tapin/sync.ts`
- `src/snapp/services/sync-orders.ts`
- `src/support/services/ticket-service.ts`
- `src/tracking/service/enrich-tracking.ts`
- `src/tracking/service/tracking-list.ts`
- `src/views/blog/data.ts`
- `src/views/store/data.ts`
- `package.json`
- `package-lock.json`
