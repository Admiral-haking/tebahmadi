import { normalizeDigits } from '@/lib/format';

const aliases: Record<string, string> = {
  'شروع': 'start', 'منو': 'menu', 'راهنما': 'help', 'خرید': 'shop',
  'سفارش‌ها': 'orders', 'سفارشها': 'orders', 'سفارش': 'order',
  'جستجو': 'find', 'جست‌وجو': 'find', 'مرسوله': 'shipment', 'مرسوله‌ها': 'shipments',
  'آماده‌سازی': 'prepare', 'بسته‌بندی': 'pack', 'رهگیری': 'track',
  'گزارش': 'report', 'وضعیت': 'status', 'لغو': 'cancel',
};

export function parseTelegramCommand(text: string) {
  const [head = '', ...args] = text.trim().split(/\s+/);
  if (!head.startsWith('/')) return null;
  const [raw, mention] = head.slice(1).split('@');
  if (!raw || (mention !== undefined && !/^[a-zA-Z0-9_]{5,32}$/.test(mention))) return null;
  const normalized = normalizeDigits(raw).replace(/ي/g, 'ی').replace(/ك/g, 'ک').toLowerCase();
  return { command: '/' + (aliases[normalized] ?? normalized), mention: mention?.toLowerCase(), args };
}
