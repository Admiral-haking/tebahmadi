import { escapeHtml, telegramLineVariant, type Order, type MessageOptions } from './order';

const number = new Intl.NumberFormat('fa-IR');
const units:Record<string,string>={g:'گرم',kg:'کیلوگرم',ml:'میلی‌لیتر',l:'لیتر',unit:'عدد',pair:'جفت'};

export function orderItemLines(item: NonNullable<Order['lines']>[number], financial = true) {
  const lines = ['• <b>' + escapeHtml(String(item.title ?? '').slice(0, 160)) + '</b>'];
  const variant = telegramLineVariant(item);
  if (variant) lines.push(escapeHtml(variant.slice(0, 150)));
  if (item.sku) lines.push('شناسه · <code>' + escapeHtml(item.sku.slice(0, 100)) + '</code>');
  if(item.priceModel==='per_unit') {
    const unit=item.requestedUnit??item.unitOfMeasure;
    lines.push('مقدار · '+number.format(item.requestedQty??1)+(unit?' '+escapeHtml(units[unit]??unit):''));
  } else lines.push('تعداد · ' + number.format(item.qty ?? item.requestedQty ?? 1));
  if (typeof item.weightGrams === 'number') {
    const quantity=item.qty??item.requestedQty??1;
    if(item.priceModel==='per_unit')lines.push('وزن ردیف · '+number.format(item.weightGrams)+' گرم');
    else lines.push('وزن هر عدد · '+number.format(item.weightGrams/(item.customGift?1:Math.max(1,quantity)))+' گرم');
  }
  if (financial && typeof item.unitPriceEffective === 'number') {
    const unit=item.priceModel==='per_unit'&&item.unitOfMeasure?units[item.unitOfMeasure]??item.unitOfMeasure:null;
    lines.push('قیمت '+(unit?'هر '+escapeHtml(unit):'واحد')+' · ' + number.format(item.unitPriceEffective) + ' تومان');
  }
  if (financial && typeof item.lineTotal === 'number') lines.push('مجموع · ' + number.format(item.lineTotal) + ' تومان');
  return lines;
}

// Keep complete HTML lines. Telegram counts UTF-16 characters after parsing,
// so the raw HTML length is a conservative upper bound.
export function boundedTelegramLines(lines: string[], max = 3800) {
  const output: string[] = [];
  let length = 0;
  for (const line of lines) {
    if (length + line.length + 1 > max - 80) {
      output.push('… برای دیدن ادامه، جزئیات را باز کنید.');
      break;
    }
    output.push(line);
    length += line.length + 1;
  }
  return output.join('\n');
}

export function orderItemsPage(order: Order, page: number, options?: MessageOptions) {
  const heading='📦 <b>اقلام سفارش <code>' + escapeHtml(order.number) + '</code></b>';
  const pages:string[][]=[[heading]];
  for(const item of order.lines??[]) {
    const block=['',...orderItemLines(item,options?.fields.financial!==false)];
    let current=pages[pages.length-1];
    if(current.length>1&&(current.join('\n').length+block.join('\n').length+2>3700||
      current.filter(line=>line.startsWith('• <b>')).length>=5)) {
      current=[heading];pages.push(current);
    }
    current.push(...block);
  }
  if(!(order.lines??[]).length)pages[0].push('قلمی ثبت نشده است.');
  const index=Math.max(0,Math.min(page,pages.length-1));
  return {text:boundedTelegramLines(pages[index]),hasNext:index+1<pages.length};
}
