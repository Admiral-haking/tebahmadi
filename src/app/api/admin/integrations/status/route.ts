import { NextRequest, NextResponse } from 'next/server';
import { requirePermission, HttpError } from '@/lib/auth';
import { getTapinConfig, TapinError } from '@/services/tapin/client';
import { getTapinShop } from '@/services/tapin/orders';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  try {
    await requirePermission(request, 'orders:read');
    const smsProvider = (process.env.SMS_PROVIDER || (process.env.NODE_ENV === 'production' ? 'sms_ir' : 'mock')).toLowerCase();
    let tapinConfigured = false;
    let shipping: Record<string, unknown> = {
      provider: 'tapin',
      configured: false,
      connected: false,
    };
    try {
      const tapinConfig = getTapinConfig();
      tapinConfigured = true;
      const shop = await getTapinShop(tapinConfig.shopId, true);
      shipping = {
        provider: 'tapin',
        configured: true,
        connected: true,
        shopTitle: shop.title,
        shopStatus: shop.status,
        shopStatusDisplay: shop.status_display,
        shopActive: shop.status === 1,
      };
    } catch (error) {
      shipping = {
        provider: 'tapin',
        configured: tapinConfigured,
        connected: false,
        error: error instanceof TapinError ? error.message : 'بررسی اتصال تاپین ناموفق بود.',
        ...(error instanceof TapinError && error.tapinCode !== undefined
          ? { code: error.tapinCode }
          : {}),
      };
    }
    return NextResponse.json({
      payment: {
        provider: 'zibal',
        configured: Boolean(process.env.ZIBAL_MERCHANT?.trim() || process.env.ZIBAL_MERCHANT_ID?.trim()),
      },
      shipping,
      sms: { provider: smsProvider === 'mock' ? 'mock' : 'sms_ir', configured: smsProvider === 'mock' || Boolean(process.env.SMS_IR_API_KEY && (process.env.SMS_IR_OTP_TEMPLATE_ID || process.env.SMS_IR_TEMPLATE_ID)) },
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof HttpError) return NextResponse.json({ error: error.message }, { status: error.status });
    return NextResponse.json({ error: 'خواندن وضعیت اتصال‌ها ناموفق بود' }, { status: 500 });
  }
}
