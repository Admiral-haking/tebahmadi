import { describe, expect, it } from 'vitest';
import { sameStoreOrigin, validCustomerLink, createCustomerLink, consumeCustomerLink, confirmCustomerLink } from './customer-link';

describe('customer account linking', () => {
  it('requires an exact configured HTTPS origin', () => {
    expect(sameStoreOrigin('https://tebahmadi.ir', 'https://tebahmadi.ir')).toBe(true);
    expect(sameStoreOrigin('https://tebahmadi.ir.evil.test', 'https://tebahmadi.ir')).toBe(false);
    expect(sameStoreOrigin(null, 'https://tebahmadi.ir')).toBe(false);
  });
  it('requires a separate website confirmation and the original Telegram identity', async () => {
    const records: Record<string, unknown>[] = [];
    const match = (row: Record<string, unknown>, q: Record<string, unknown>) => Object.entries(q).every(([k,v]) =>
      typeof v === 'object' && v !== null ? ('$gt' in v ? Number(row[k] instanceof Date ? row[k].getTime() : 0) > Date.now() : '$exists' in v ? !(k in row) : typeof row[k] === 'string') : row[k] === v);
    const db = { collection(name: string) { return {
      async insertOne(row: Record<string, unknown>) { records.push({ ...row, collection: name }); },
      async findOneAndUpdate(q: Record<string, unknown>, update: { $set: object }) {
        const row = records.find(r => r.collection === name && match(r,q));
        if (!row) return null;
        Object.assign(row,update.$set); return row;
      },
      async findOneAndDelete(q: Record<string, unknown>) {
        const i=records.findIndex(r=>r.collection===name&&match(r,q));
        return i<0?null:records.splice(i,1)[0];
      },
      async createIndex() {},
      async findOne(q: Record<string, unknown>) { return records.find(r=>r.collection===name&&match(r,q))??null; },
    }; } } as unknown as Parameters<typeof createCustomerLink>[0];
    const token=await createCustomerLink(db,'42');
    expect(validCustomerLink(token)).toBe(true);
    const confirmation=await consumeCustomerLink(db,token,'65f000000000000000000001');
    expect(confirmation).toBeTruthy();
    expect(await consumeCustomerLink(db,token,'65f000000000000000000002')).toBeNull();
    expect(await confirmCustomerLink(db,'77',confirmation!)).toBe(false);
    expect(await confirmCustomerLink(db,'42',confirmation!)).toBe(true);
    expect(await confirmCustomerLink(db,'42',confirmation!)).toBe(false);
  });
});
