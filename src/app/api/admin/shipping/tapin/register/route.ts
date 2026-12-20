import { NextRequest, NextResponse } from 'next/server';
import { requirePermission, HttpError } from '@/lib/auth';

export const runtime = 'nodejs';

/** @deprecated Direct registration bypassed invoice persistence and retry
 * reconciliation. Shipment creation must go through the invoice-aware route. */
export async function POST(request: NextRequest) {
  try {
    await requirePermission(request, 'orders:write');
    return NextResponse.json(
      {
        error: 'مسیر ثبت مستقیم مرسوله غیرفعال است؛ از فرم مرسوله در جزئیات سفارش استفاده کنید.',
        use: '/api/admin/tapin/shipments',
      },
      { status: 410, headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    if (error instanceof HttpError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: 'ثبت مرسوله ناموفق بود.' }, { status: 500 });
  }
}
