const secret = (process.env.SYNC_CRON_SECRET || process.env.CRON_SECRET || '').trim();
if (!secret) throw Error('Sync secret is not configured');
const base = process.env.INTERNAL_STORE_URL || 'http://127.0.0.1:3210';
const response = await fetch(new URL('/api/sync/shipment-sms', base), {
  method: 'POST', headers: { authorization: 'Bearer ' + secret }, signal: AbortSignal.timeout(125000),
});
if (!response.ok) throw Error('Shipment SMS worker failed with HTTP ' + response.status);
console.log(await response.text());
