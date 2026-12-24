import { describe, expect, it } from 'vitest';
import { MongoClient, ObjectId } from 'mongodb';
import { readAccountCart, writeAccountCart } from './account-cart-store';
import { emptyAccountCart } from './account-cart';
import { reconcilePaidAccountCart } from './account-cart-checkout';

describe.runIf(Boolean(process.env.CART_TEST_MONGO_URI))('account cart persistence', () => {
  it('serializes competing writes and deduplicates a retried guest import', async () => {
    const client = await MongoClient.connect(process.env.CART_TEST_MONGO_URI!);
    try {
      const db = client.db(), owner = new ObjectId();
      const guest = { id: 'import-one', revision: 0, action: { type: 'MERGE_GUEST' as const,
        guestId: 'guest-one', cart: { ...emptyAccountCart(), lines: [{
          productId: '65a000000000000000000004', variantId: '65a000000000000000000005',
          productSlug: 'herb', title: 'گیاه', sku: 'HERB', priceModel: 'fixed' as const, qty: 2, unitPriceBase: 100,
        }] } } };
      const results = await Promise.all([writeAccountCart(db, owner, guest), writeAccountCart(db, owner, guest)]);
      expect(results.map(r => r.status).sort()).toEqual(['applied', 'duplicate']);
      const competing = await writeAccountCart(db, owner, { id: 'other', revision: 0,
        action: { type: 'CLEAR' } });
      expect(competing.status).toBe('conflict');
      expect(await readAccountCart(db, owner)).toMatchObject({ revision: 1, cart: { lines: [{ qty: 2 }] } });
    } finally { await client.close(); }
  });

  it('clears only the paid checkout revision and preserves later cart edits on retries', async () => {
    const client = await MongoClient.connect(process.env.CART_TEST_MONGO_URI!);
    try {
      const db = client.db(), owner = new ObjectId(), invoice = new ObjectId();
      const first = await writeAccountCart(db, owner, { id: 'one', revision: 0, action: {
        type: 'SET_OFFER_CODE', code: 'FIRST',
      } });
      await db.collection('invoices').insertOne({ _id: invoice, userId: owner, status: 'pending',
        accountCartRevision: first.document.revision, accountCartCleanup: 'pending' });
      await reconcilePaidAccountCart(db, invoice);
      expect((await readAccountCart(db, owner)).cart.offerCode).toBe('FIRST');
      await db.collection('invoices').updateOne({ _id: invoice }, { $set: { status: 'paid' } });
      await reconcilePaidAccountCart(db, invoice);
      const cleared = await readAccountCart(db, owner);
      expect(cleared.cart.offerCode).toBeNull();
      await writeAccountCart(db, owner, { id: 'two', revision: cleared.revision,
        action: { type: 'SET_OFFER_CODE', code: 'NEXT' } });
      await reconcilePaidAccountCart(db, invoice);
      expect((await readAccountCart(db, owner)).cart.offerCode).toBe('NEXT');
      const changed = new ObjectId();
      await db.collection('invoices').insertOne({ _id: changed, userId: owner, status: 'paid',
        accountCartRevision: first.document.revision, accountCartCleanup: 'pending' });
      await reconcilePaidAccountCart(db, changed);
      expect((await readAccountCart(db, owner)).cart.offerCode).toBe('NEXT');
      expect(await db.collection('invoices').findOne({ _id: changed })).toMatchObject({ accountCartCleanup: 'changed' });
    } finally { await client.close(); }
  });
});
