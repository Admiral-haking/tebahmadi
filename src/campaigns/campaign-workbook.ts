import writeXlsxFile, { type Row, type Sheet } from "write-excel-file/node";
import type { DayReport, PaidDayReport, ProductReport, RewardReport } from "./report";
import type { CustomerCohorts } from "./customer-cohorts";
import type { OrderReport } from "./order-report";

type WorkbookData = {
  slug: string; start: string; end: string; truncated: boolean;
  days: DayReport[]; paymentDays: PaidDayReport[]; products: ProductReport[]; rewards: RewardReport[];
  cohorts: CustomerCohorts; orders: OrderReport;
};
type Value = string | number | boolean | null;
function sheet(name: string, headings: string[], rows: Value[][]): Sheet<Buffer>[] {
  const header: Row = headings.map(value => ({ value, type: String, fontWeight: "bold", textColor: "#FFFFFF", backgroundColor: "#104E3B" }));
  // Values are always literal cells. Never create Excel formulas from catalog text.
  const body: Row[] = rows.map(row => row.map(value => typeof value === "string"
    ? { value, type: String } : typeof value === "number" && !Number.isFinite(value) ? null : value));
  return [{ sheet: name, data: [header, ...body], rightToLeft: true, stickyRowsCount: 1 }];
}

export async function writeCampaignWorkbook(data: WorkbookData) {
  const { days, paymentDays, products, rewards, cohorts, orders } = data;
  const sheets: Sheet<Buffer>[] = [
    ...sheet("راهنما", ["مورد", "مقدار"], [
      ["جشنواره", data.slug], ["از میلادی", data.start], ["تا میلادی", data.end],
      ["محدوده", "زمان رزرو به وقت تهران"], ["واحد پول", "تومان"],
      ["نسخه‌های محدودشده", data.truncated ? "فقط ۲۰ نسخه اخیر" : "خیر"],
      ["برگشت کالا", "فقط مبالغ دارای تفکیک ثبت‌شده؛ سفارش بدون تفکیک ممکن است در چند ردیف شمرده شود."],
      ["پرداخت‌شده", "مبلغ کالا پس از تخفیف اختصاصی و سهم تخفیف سفارش."],
      ["خالص پس از برگشت", "پرداخت‌شده منهای برگشت تفکیکی. در نبود تفکیک معتبر، نامشخص است."],
      ["نامشخص", "در نبود بهای واقعی ثبت‌شده، هزینه هدیه نامشخص است."],
    ]),
    ...sheet("روزانه", ["روز تهران", "بازدید روزانه", "فال", "رزرو", "آزاد", "تسویه", "مشتری", "پرداختی",
      "فروش ناخالص کالا", "فروش پس از تخفیف کالا", "تخفیف کمپین", "یارانه ارسال", "ارزش هدیه", "بهای واقعی هدیه",
      "برگشت کل", "برگشت کالا", "برگشت ارسال", "برگشت بدون تفکیک", "مصرف بودجه", "بازگشت بودجه", "میانگین پرداختی"],
      days.map(d => [d._id, d.uniqueVisitors, d.fortuneReadings, d.reserved, d.released, d.paid, d.customers,
        d.payable, d.grossMerchandise, d.netMerchandise, d.campaignDiscount, d.shippingSubsidy, d.giftRetail,
        d.giftCost ?? "نامشخص", d.refunded, d.productRefund, d.shippingRefund, d.unallocatedRefund,
        d.cost, d.restored, d.averageOrderValue])),
    ...sheet("روز پرداخت", ["روز پرداخت به وقت تهران", "سفارش پرداخت‌شده", "مشتری یکتا", "پرداختی",
      "فروش ناخالص کالا", "فروش پس از تخفیف", "کل تخفیف", "ارسال", "میانگین سفارش", "سفارش نیازمند بررسی"],
      paymentDays.map(d => [d._id, d.orders, d.customers, d.payable ?? "نامشخص", d.grossMerchandise ?? "نامشخص",
        d.netMerchandise ?? "نامشخص", d.discount ?? "نامشخص", d.shipping ?? "نامشخص",
        d.averageOrderValue ?? "نامشخص", d.reviewOrders])),
    ...sheet("محصولات", ["شناسه", "عنوان", "نوع", "قانون هدیه", "مقدار", "مبلغ خطوط", "پرداخت‌شده", "برگشت تفکیکی",
      "خالص پس از برگشت", "سفارش بدون تفکیک", "بررسی قیمت", "بررسی برگشت"],
      products.map(p => [p.sku, p.title, p.gift ? "هدیه" : "فروشی", p.giftRule, p.units, p.lineAmount,
        p.paidAmount ?? "نامشخص", p.allocatedRefund, p.netAfterRefund ?? "نامشخص",
        p.unallocatedOrders, p.pricingReviewOrders, p.allocationReviewOrders])),
    ...sheet("پاداش‌ها", ["شناسه", "عنوان", "نوع", "تخصیص", "مصرف", "آزاد", "مبلغ"],
      rewards.map(r => [r._id, r.title, r.action, r.assigned, r.redeemed, r.released, r.value])),
    ...sheet("مشتریان", ["گروه", "مشتری یکتا", "سفارش"], [
      ["جدید", cohorts.new.customers, cohorts.new.orders], ["بازگشتی", cohorts.returning.customers, cohorts.returning.orders],
      ["نامشخص", cohorts.unknown.customers, cohorts.unknown.orders], ["سفارش ناسازگار", null, cohorts.unmatchedOrders],
    ]),
    ...sheet("سفارش‌ها", ["روز تهران", "سفارش", "ناخالص", "پرداختی", "برگشت", "تخفیف محصول", "تخفیف کمپین", "کوپن", "یارانه ارسال"],
      [["مجموع", orders.totals.orders, orders.totals.gross, orders.totals.payable, orders.totals.refunded,
        orders.totals.productDiscount, orders.totals.campaignDiscount, orders.totals.coupon, orders.totals.shippingSubsidy],
      ...orders.days.map(d => [d.day, d.orders, d.gross, d.payable, d.refunded, d.productDiscount, d.campaignDiscount, d.coupon, d.shippingSubsidy])]),
  ];
  return writeXlsxFile(sheets).toBuffer();
}
