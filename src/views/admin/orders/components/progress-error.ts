export function progressErrorMessage(reason: string) {
  switch (reason) {
    case 'packing_checklist_incomplete':
      return 'چک‌لیست بسته‌بندی کامل نشده است. ابتدا موارد چک‌لیست بسته‌بندی را تأیید کنید.';
    case 'tracking_code_required':
      return 'ثبت شماره پیگیری پستی الزامی است.';
    case 'status_not_paid':
      return 'تنها سفارش‌های پرداخت‌شده قابل به‌روزرسانی هستند.';
    case 'invoice_frozen':
      return 'این سفارش قفل شده و قابل تغییر نیست.';
    case 'invalid_progress_transition':
      return 'این تغییر از مرحله فعلی مجاز نیست. صفحه را تازه‌سازی کنید.';
    case 'forbidden':
      return 'دسترسی لازم برای تغییر مرحله سفارش را ندارید.';
    default:
      return 'تغییر مرحله انجام نشد. صفحه را تازه‌سازی و دوباره تلاش کنید.';
  }
}
