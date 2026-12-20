import { NextRequest, NextResponse } from 'next/server';
import { requirePermission } from '@/lib/auth';
import { getTapinPackingBoxes, getTapinShop, getTapinStates, listTapinShops } from '@/services/tapin/orders';
import { getTapinConfig, TapinError } from '@/services/tapin/client';

export async function GET(request: NextRequest) {
  await requirePermission(request, 'orders:read');
  try {
    const shopId = new URL(request.url).searchParams.get('shopId')?.trim() || undefined;
    const warnings: string[] = [];
    let defaultShopId: string | undefined;
    try {
      defaultShopId = getTapinConfig().shopId;
    } catch {
      defaultShopId = undefined;
    }
    const optional = async <T>(label: string, promise: Promise<T>, fallback: T) => {
      try {
        return await promise;
      } catch {
        warnings.push(label);
        return fallback;
      }
    };
    const [states, boxes, shops] = await Promise.all([
      optional('استان‌ها و شهرها', getTapinStates(true), []),
      optional('بسته‌بندی‌ها', getTapinPackingBoxes(shopId, true), { list: [], total_count: 0 }),
      optional('فروشگاه‌ها', listTapinShops(true), { list: [], total_count: 0 }),
    ]);
    const shopList = [...(shops.list ?? [])];
    const hasConfiguredShop = Boolean(defaultShopId && shopList.some((item) => item.id === defaultShopId));
    if (defaultShopId && !hasConfiguredShop) {
      const configuredShop = await optional('فروشگاه پیش‌فرض', getTapinShop(defaultShopId, true), null);
      if (configuredShop?.title) {
        shopList.push({ id: defaultShopId, title: configuredShop.title });
      }
    }
    return NextResponse.json({
      data: {
        states,
        boxes: boxes.list ?? [],
        shops: shopList,
        defaultShopId: defaultShopId && shopList.some((item) => item.id === defaultShopId)
          ? defaultShopId
          : undefined,
        warnings,
      },
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof TapinError) {
      return NextResponse.json(
        { error: error.message, details: error.data },
        { status: error.status },
      );
    }
    return NextResponse.json({ error: 'دریافت تنظیمات تاپین ناموفق بود.' }, { status: 502 });
  }
}
