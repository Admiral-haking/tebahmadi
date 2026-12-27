import type { Db } from 'mongodb';
import { labelOperatorLink, listAllOperatorLinks, listOperatorLinks, recreateOperatorLink, revokeOperatorLink } from './shop-links';
import { publicShopOrigin } from './shop-domain';
import { telegram } from './api';
import { escapeHtml } from './order';
import { InvoiceModel } from '@/orders/models/Invoice';

export async function handleOperatorLinks(db: Db, token: string, chat: string, actor: string, text: string, admin=false) {
  const [command, reference = '', ...rest] = text.trim().split(/\s+/);
  if (!['/links', '/revokelink', '/recreatelink', '/labelorder', '/operatororders'].includes(command)) return false;
  const send = (text: string, extra = {}) => telegram(token, 'sendMessage', { chat_id: chat, text, parse_mode: 'HTML', ...extra });
  if(command==='/operatororders') {
    const owner=reference||actor;
    if(!/^\d{1,20}$/.test(owner)||(owner!==actor&&!admin)) {
      await send('مشاهده سفارش‌های اپراتور دیگر به دسترسی مدیر نیاز دارد.');return true;
    }
    const page=rest[0]&&/^\d{1,4}$/.test(rest[0])?Number(rest[0]):0;
    const orders=await InvoiceModel.aggregate([
      {$match:{'attribution.source':'telegram','attribution.medium':'shop_link'}},
      {$lookup:{from:'telegram_shop_link_attribution',localField:'attribution.campaign',foreignField:'reference',as:'link'}},
      {$lookup:{from:'telegram_shop_links',localField:'attribution.campaign',foreignField:'reference',as:'legacyLink'}},
      {$match:{$or:[{'link.createdBy':owner},{'legacyLink.createdBy':owner,'legacyLink.mode':'operator'}]}},
      {$sort:{createdAt:-1,_id:-1}},{$skip:page*10},{$limit:11},
      {$project:{number:1,status:1,createdAt:1}},
    ]);
    const labels:Record<string,string>={paid:'پرداخت‌شده',pending:'در انتظار پرداخت',canceled:'لغوشده',refunded:'بازپرداخت‌شده',draft:'پیش‌نویس'};
    await send('🛍 <b>سفارش‌های پیوندهای اپراتور</b> · صفحه '+(page+1).toLocaleString('fa-IR')+'\n'+
      (orders.slice(0,10).map(o=>'• <code>'+escapeHtml(o.number)+'</code> · '+escapeHtml(labels[o.status]??'نامشخص')).join('\n')||'سفارشی یافت نشد.')+
      '\nبرای صفحه بعد <code>/operatororders '+owner+' '+(page+1)+'</code> را بفرستید.');
    return true;
  }
  if (command === '/links') {
    if(reference==="all"&&!admin){await send('مشاهده پیوندهای همه اپراتورها به دسترسی مدیر نیاز دارد.');return true;}
    const links = reference==="all"?await listAllOperatorLinks(db):await listOperatorLinks(db, actor);
    const lines = ['🔗 <b>پیوندهای سفارش شما</b>'];
    for (const link of links) {
      const state = link.revokedAt ? 'غیرفعال' : new Date(link.expiresAt) < new Date() ? 'منقضی' : 'فعال';
      lines.push('<code>' + escapeHtml(link.reference) + '</code> · ' + state + ' · بازدید ' + Number(link.views ?? 0).toLocaleString('fa-IR') +
        (reference==="all"?' · اپراتور '+escapeHtml(link.createdBy):'')+(link.customerLabel?' · '+escapeHtml(link.customerLabel):''));
    }
    if (!links.length) lines.push('پیوندی ثبت نشده است.');
    lines.push('برای غیرفعال‌کردن <code>/revokelink شناسه</code> و برای ساخت دوباره <code>/recreatelink شناسه</code> را بفرستید.');
    await send(lines.join('\n')); return true;
  }
  if (command === '/revokelink') {
    await send(await revokeOperatorLink(db, actor, reference) ? 'پیوند غیرفعال شد.' : 'پیوند فعال متعلق به شما یافت نشد.');
    return true;
  }
  if(command==='/labelorder') {
    if(rest[0]!=='consent') {
      await send('فقط با رضایت مشتری نام را ثبت کنید. قالب <code>/labelorder شناسه consent نام مشتری</code>');return true;
    }
    const ok=await labelOperatorLink(db,actor,reference,rest.slice(1).join(' '));
    await send(ok?'نام با ثبت رضایت ذخیره شد.':'شناسه یا نام معتبر نیست، یا پیوند فعال متعلق به شما نیست.');
    return true;
  }
  const origin = publicShopOrigin(process.env.STORE_PUBLIC_URL);
  const url = origin ? await recreateOperatorLink(db, actor, reference, origin) : null;
  await send(url ? 'پیوند تازه با قیمت و موجودی فعلی ساخته شد. <code>' + escapeHtml(url) + '</code>' : 'ساخت پیوند ممکن نشد. شناسه، موجودی و تنظیمات سایت را بررسی کنید.',
    url ? { reply_markup: { inline_keyboard: [[{ text: 'بازکردن سبد', url }]] } } : {});
  return true;
}
