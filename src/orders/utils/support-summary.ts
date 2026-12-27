type SummaryOrder={number:string;status:string;progress?:{current?:string;packagedPostedTrackingNumber?:string|null}|null;
  tapinShipment?:{status:number;barcode?:string|null}|null;grandTotal:number;shippingTotal:number;
  addressSnapshot?:{fname?:string;lname?:string;phone?:string;state?:string;city?:string;address?:string;postalCode?:string}|null};

export function buildSupportOrderSummary(order:SummaryOrder) {
  const statuses:Record<string,string>={paid:'پرداخت‌شده',pending:'در انتظار پرداخت',draft:'پیش‌نویس',canceled:'لغوشده',refunded:'بازپرداخت‌شده'};
  const stages:Record<string,string>={'in-progress':'آماده‌سازی','packaged-posted':'ارسال‌شده','order-finished':'تحویل‌شده'};
  const a=order.addressSnapshot;
  const code=order.tapinShipment?.barcode||order.progress?.packagedPostedTrackingNumber;
  return ['سفارش '+order.number,'پرداخت · '+(statuses[order.status]??'نامشخص'),
    'مرحله · '+(stages[order.progress?.current??'']??'در انتظار آماده‌سازی'),
    'گیرنده · '+([a?.fname,a?.lname].filter(Boolean).join(' ')||'ثبت نشده'),
    'همراه · '+(a?.phone||'ثبت نشده'),'نشانی · '+[a?.state,a?.city,a?.address].filter(Boolean).join('، '),
    'کدپستی · '+(a?.postalCode||'ثبت نشده'),'رهگیری · '+(code||'ثبت نشده'),
    'ارسال · '+order.shippingTotal.toLocaleString('fa-IR')+' تومان',
    'مبلغ نهایی · '+order.grandTotal.toLocaleString('fa-IR')+' تومان'].join('\n');
}
