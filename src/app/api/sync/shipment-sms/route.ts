import { timingSafeEqual } from 'node:crypto';
import { processShipmentSms } from '@/orders/services/shipment-sms-worker';

export const runtime = 'nodejs';
export const maxDuration = 120;

export async function POST(request: Request) {
  const secret = (process.env.SYNC_CRON_SECRET || process.env.CRON_SECRET || '').trim();
  const supplied = (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  const a = Buffer.from(secret), b = Buffer.from(supplied);
  if (!secret || a.length !== b.length || !timingSafeEqual(a, b)) return Response.json({ error: 'unauthorized' }, { status: 401 });
  try {
    return Response.json(await processShipmentSms(), { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return Response.json({ error: 'shipment_sms_worker_failed' }, { status: 503 });
  }
}
