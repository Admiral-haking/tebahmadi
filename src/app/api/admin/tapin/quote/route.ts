import { NextRequest, NextResponse } from 'next/server';
import { Types } from 'mongoose';
import { ZodError } from 'zod';
import { requirePermission } from '@/lib/auth';
import { connectMongoose } from '@/lib/mongoose';
import { InvoiceModel } from '@/orders/models/Invoice';
import { checkTapinPrice } from '@/services/tapin/orders';
import { invoiceToTapin } from '@/services/tapin/invoice';
import { TapinError } from '@/services/tapin/client';
import {
  tapinShipmentQuoteRequestSchema,
  tapinShipmentSchema,
} from '@/services/tapin/validation';
import { resolveTapinPayType } from '@/services/tapin/payment';
import { assertTapinLocation } from '@/services/tapin/location';

export async function POST(request: NextRequest) {
  await requirePermission(request, 'orders:read');
  try {
    const input = tapinShipmentQuoteRequestSchema.parse(await request.json());
    if (!Types.ObjectId.isValid(input.invoiceId)) {
      return NextResponse.json({ error: 'شناسه سفارش معتبر نیست.' }, { status: 400 });
    }
    await connectMongoose();
    const invoice = await InvoiceModel.findById(input.invoiceId).lean();
    if (!invoice) return NextResponse.json({ error: 'سفارش یافت نشد.' }, { status: 404 });
    await assertTapinLocation(input.provinceCode, input.cityCode, input.shopId);
    const payload = invoiceToTapin(invoice, {
      provinceCode: input.provinceCode,
      cityCode: input.cityCode,
      boxId: input.boxId,
      packageWeight: input.packageWeight,
      orderType: input.orderType,
      registerType: input.registerType,
      contentType: input.contentType,
      hasInsurance: input.hasInsurance,
      itemWeights: input.itemWeights,
      recipient: input.recipient,
    });
    const payType = resolveTapinPayType(invoice, input.payType);
    const quotePayload = tapinShipmentSchema.parse({
      shop_id: input.shopId || payload.shop_id,
      address: payload.address,
      city_code: payload.city_code,
      province_code: payload.province_code,
      description: payload.description,
      email: payload.email,
      employee_code: input.employeeCode ?? payload.employee_code,
      first_name: payload.first_name,
      last_name: payload.last_name,
      mobile: payload.mobile,
      phone: payload.phone,
      postal_code: payload.postal_code,
      pay_type: payType,
      order_type: payload.order_type,
      box_id: payload.box_id,
      package_weight: payload.package_weight,
      kiosk_id: input.kioskId || undefined,
      products: payload.products,
    });
    return NextResponse.json({
      data: await checkTapinPrice(quotePayload),
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json({ error: error.flatten() }, { status: 400 });
    }
    if (error instanceof TapinError) {
      return NextResponse.json(
        { error: error.message, details: error.data },
        { status: error.status },
      );
    }
    const message = error instanceof Error ? error.message : 'استعلام تاپین ناموفق بود.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
