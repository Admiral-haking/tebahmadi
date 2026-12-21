# Data ownership
A campaign_revisions document contains a slug, monotonic version, operation, author ID, creation time, published version pointer and complete versioned definition. The deterministic slug:version primary key resolves concurrent writes. Conflicting writes return 409. Revisions are inserted, never updated by the API. The index script adds history lookup by slug and descending version.

Definitions contain ordered groups, rules and named simulation inputs. Each rule owns its conditions, nested branches, relationships and action parameters. Simulations include synthetic decisions and inventory counts. Do not enter real customer information.

An isolated campaign_pools row pins a definition and stock allocated to that pool. campaign_ledger records server entitlement, account, order, version, ticket, evaluated effects, quantities, expiry and settlement. Neither collection modifies catalog stock or order records. Pool funding and allocation are not exposed through the studio.
