import { createHmac } from 'node:crypto';
import type { AssistantMcpAction, AssistantOperation } from './contracts';
import type { AssistantScope } from './security';
import type { Permission } from '@/types';
import { tapinRecipientSchema } from '@/services/tapin/validation';

export function assistantOperationScopes(operation: AssistantOperation): AssistantScope[] {
  if (operation.type.startsWith('campaign.')) return ['campaigns:write'];
  if (operation.type.startsWith('product.')) return ['products:write'];
  return ['orders:write'];
}

export function assistantOperationPermissions(operation: AssistantOperation): Permission[] {
  if (operation.type.startsWith('campaign.')) return ['promotions:write'];
  if (operation.type === 'product.update' && operation.payload.status === 'active') return ['products:write', 'catalog:publish'];
  if (operation.type.startsWith('product.')) return ['products:write'];
  return ['orders:write'];
}

export function assistantActionScopes(action: AssistantMcpAction): AssistantScope[] {
  switch (action.action) {
    case 'campaigns.list': return ['campaigns:read'];
    case 'campaigns.get': return ['campaigns:read'];
    case 'campaigns.preview': return ['campaigns:read'];
    case 'campaigns.simulate': return ['campaigns:read'];
    case 'products.search': return ['products:read'];
    case 'orders.search':
    case 'tapin.refresh':
    case 'tapin.label': return ['orders:read'];
    case 'plans.create': return assistantOperationScopes(action.operation);
    case 'plans.status': return [];
  }
}

export function assistantActionPermissions(action: AssistantMcpAction): Permission[] {
  switch (action.action) {
    case 'campaigns.list':
    case 'campaigns.get':
    case 'campaigns.preview': return ['promotions:write'];
    case 'campaigns.simulate': return ['promotions:write'];
    case 'products.search': return ['products:read'];
    case 'orders.search':
    case 'tapin.refresh':
    case 'tapin.label': return ['orders:read'];
    case 'plans.create': return assistantOperationPermissions(action.operation);
    case 'plans.status': return [];
  }
}

type PublicOrderInput = {
  [key: string]: unknown;
  _id?: unknown;
  number?: unknown;
  status?: unknown;
  grandTotal?: unknown;
  progress?: { current?: unknown; packagedPostedTrackingNumber?: unknown } | null;
  tapinShipment?: { orderId?: unknown; barcode?: unknown; status?: unknown } | null;
  lines?: Array<{ title?: unknown; variantSummary?: unknown; qty?: unknown; lineTotal?: unknown }>;
};

function safeText(value: unknown, limit = 120): string | undefined {
  if (typeof value !== 'string') return undefined;
  const clean = value.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return clean ? clean.slice(0, limit) : undefined;
}

function safeId(value: unknown): string | undefined {
  if (typeof value === 'string') return safeText(value, 40);
  if (!value || typeof value !== 'object') return undefined;
  const toHexString = (value as { toHexString?: unknown }).toHexString;
  if (typeof toHexString !== 'function') return undefined;
  try { return safeText((toHexString as () => string).call(value), 40); }
  catch { return undefined; }
}

export function publicCampaignSummary(row: Record<string, unknown>) {
  const nestedData = row.data && typeof row.data === 'object' ? row.data as Record<string, unknown> : undefined;
  const slug = safeText(row.slug ?? row._id, 48);
  const title = safeText(row.title ?? nestedData?.title, 120);
  const created = row.created instanceof Date ? row.created : row.createdAt instanceof Date ? row.createdAt : undefined;
  const operation = row.operation === 'save' || row.operation === 'publish' || row.operation === 'pause'
    ? row.operation : undefined;
  return {
    ...(slug ? { slug } : {}),
    ...(typeof row.version === 'number' && Number.isInteger(row.version) ? { version: row.version } : {}),
    ...(title ? { title } : {}),
    ...(operation ? { operation } : {}),
    ...(typeof row.live === 'number' || row.live === null ? { live: row.live } : {}),
    ...(created && Number.isFinite(created.getTime()) ? { createdAt: created.toISOString() } : {}),
  };
}

export function tapinRecipientFromAddressSnapshot(addressSnapshot: unknown) {
  if (!addressSnapshot || typeof addressSnapshot !== 'object') return null;
  const address = addressSnapshot as Record<string, unknown>;
  const parsed = tapinRecipientSchema.safeParse({
    fname: address.fname, lname: address.lname, phone: address.phone,
    state: address.state, city: address.city, address: address.address, postalCode: address.postalCode,
  });
  return parsed.success ? parsed.data : null;
}

export function tapinRecipientSnapshotFingerprint(addressSnapshot: unknown): string {
  const recipient = tapinRecipientFromAddressSnapshot(addressSnapshot);
  const secret = process.env.JWT_SECRET;
  if (!recipient) throw new Error('tapin_recipient_invalid');
  if (!secret) throw new Error('tapin_snapshot_secret_missing');
  return createHmac('sha256', secret).update('tapin-recipient-v1\0').update(JSON.stringify(recipient)).digest('hex');
}

export function publicOrderSummary(order: PublicOrderInput) {
  return {
    ...(safeId(order._id) ? { id: safeId(order._id) } : {}),
    ...(safeText(order.number, 64) ? { number: safeText(order.number, 64) } : {}),
    ...(safeText(order.status, 32) ? { status: safeText(order.status, 32) } : {}),
    ...(typeof order.grandTotal === 'number' && Number.isFinite(order.grandTotal) ? { total: order.grandTotal } : {}),
    ...(safeText(order.progress?.current, 40) ? { progress: safeText(order.progress?.current, 40) } : {}),
    ...(safeText(order.progress?.packagedPostedTrackingNumber, 64)
      ? { siteTrackingCode: safeText(order.progress?.packagedPostedTrackingNumber, 64) }
      : {}),
    ...(typeof order.tapinShipment?.orderId === 'number' ? { tapinOrderId: order.tapinShipment.orderId } : {}),
    ...(safeText(order.tapinShipment?.barcode, 64) ? { tapinBarcode: safeText(order.tapinShipment?.barcode, 64) } : {}),
    ...(typeof order.tapinShipment?.status === 'number' ? { tapinStatus: order.tapinShipment.status } : {}),
    items: (order.lines ?? []).slice(0, 40).map((line) => ({
      ...(safeText(line.title, 120) ? { title: safeText(line.title, 120) } : {}),
      ...(safeText(line.variantSummary, 100) ? { variant: safeText(line.variantSummary, 100) } : {}),
      ...(typeof line.qty === 'number' ? { quantity: line.qty } : {}),
      ...(typeof line.lineTotal === 'number' ? { total: line.lineTotal } : {}),
    })),
  };
}
