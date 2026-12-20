import { NextRequest, NextResponse } from 'next/server';
import { requirePermission, HttpError } from '@/lib/auth';

export const runtime = 'nodejs';

/** @deprecated The old endpoint did not send the destination/contact/box fields
 * required by Tapin v2. Keep a clear response for stale clients instead of
 * issuing incomplete quotes. */
export async function POST(request: NextRequest) {
  try {
    await requirePermission(request, 'orders:read');
    return NextResponse.json(
      {
        error: 'مسیر قدیمی استعلام تاپین غیرفعال است؛ از فرم مرسوله در جزئیات سفارش استفاده کنید.',
        use: '/api/admin/tapin/quote',
      },
      { status: 410, headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    if (error instanceof HttpError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: 'استعلام تاپین ناموفق بود.' }, { status: 500 });
  }
}
