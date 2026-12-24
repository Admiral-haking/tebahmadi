import { type Db, type ObjectId } from 'mongodb';

type PendingInvoice = {
  _id: ObjectId; userId: ObjectId; status: string; accountCartRevision: number;
  accountCartCleanup: 'pending' | 'cleared' | 'changed'; createdAt: Date;
};

// Clear only the exact cart revision used for the paid order. Later edits survive.
export async function reconcilePaidAccountCart(db: Db, invoiceId: ObjectId) {
  const invoices = db.collection<PendingInvoice>('invoices');
  const invoice = await invoices.findOne({ _id: invoiceId, status: 'paid', accountCartCleanup: 'pending' });
  if (!invoice || !Number.isSafeInteger(invoice.accountCartRevision)) return;
  const carts = db.collection('account_carts');
  const result = await carts.updateOne({ _id: invoice.userId, revision: invoice.accountCartRevision }, {
    $set: { 'cart.lines': [], 'cart.offerCode': null, 'cart.transportId': null, lastClearedInvoice: invoiceId },
    $unset: { 'cart.attribution': '', 'cart.campaignSelection': '' }, $inc: { revision: 1 },
  });
  const alreadyCleared = result.modifiedCount === 1 || !!await carts.findOne({
    _id: invoice.userId, lastClearedInvoice: invoiceId,
  }, { projection: { _id: 1 } });
  await invoices.updateOne({ _id: invoiceId, status: 'paid', accountCartCleanup: 'pending' },
    { $set: { accountCartCleanup: alreadyCleared ? 'cleared' : 'changed' } });
}

export async function sweepPaidAccountCarts(db: Db) {
  const rows = await db.collection<PendingInvoice>('invoices').find({ status: 'paid', accountCartCleanup: 'pending' },
    { projection: { _id: 1 } }).sort({ createdAt: 1 }).limit(30).toArray();
  for (const row of rows) {
    try { await reconcilePaidAccountCart(db, row._id); }
    catch { console.warn('Paid account cart cleanup pending'); }
  }
}
