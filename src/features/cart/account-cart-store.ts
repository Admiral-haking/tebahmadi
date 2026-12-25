import { recoverPersistentCart } from './cart-recovery';
import { MongoServerError, type Db, type ObjectId } from 'mongodb';
import { applyAccountCartOperation, emptyAccountCartDocument,
  type AccountCartDocument, type AccountCartOperation } from './account-cart';

type StoredCart = AccountCartDocument & { _id: ObjectId };

export async function readAccountCart(db: Db, owner: ObjectId): Promise<AccountCartDocument> {
  const row = await db.collection<StoredCart>('account_carts').findOne({ _id: owner });
  if (!row) return emptyAccountCartDocument();
  const { cart, revision, receipts, guestImports } = row;
  return { cart: recoverPersistentCart(cart).cart, revision, receipts, guestImports };
}

// The revision, receipt and cart are committed in one document, including on standalone MongoDB.
export async function writeAccountCart(db: Db, owner: ObjectId, operation: AccountCartOperation) {
  const carts = db.collection<StoredCart>('account_carts');
  let current = await readAccountCart(db, owner);
  if (current.revision === 0) {
    try { await carts.insertOne({ _id: owner, ...emptyAccountCartDocument() }); }
    catch (error) { if (!(error instanceof MongoServerError) || error.code !== 11000) throw error; }
    current = await readAccountCart(db, owner);
  }
  const next = applyAccountCartOperation(current, operation);
  if (next.status !== 'applied') return next;
  const result = await carts.updateOne({ _id: owner, revision: current.revision }, { $set: next.document });
  if (result.modifiedCount === 1) return next;
  const latest = await readAccountCart(db, owner);
  const checked = applyAccountCartOperation(latest, operation);
  return checked.status === 'duplicate' ? checked : { status: 'conflict' as const, document: latest };
}
