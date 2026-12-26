type Style="primary"|"success"|"danger";
type Button=Record<string,unknown>;
/** Telegram controls their own theme. Only use the Bot API's supported styles. */
export function styleTelegramKeyboard(body:Record<string,unknown>):Record<string,unknown> {
  const markup=body.reply_markup;
  if(!markup||typeof markup!=="object"||!("inline_keyboard" in markup)||!Array.isArray(markup.inline_keyboard))return body;
  const keyboard=markup.inline_keyboard.map((row:unknown)=>Array.isArray(row)?row.map((raw:unknown)=>{
    if(!raw||typeof raw!=="object")return raw;
    const b=raw as Button;
    if(b.style||typeof b.text!=="string")return b;
    const label=b.text, callback=String(b.callback_data??"");
    let style:Style|undefined;
    if(/^(?:✅|✓|تأیید سفارش|تکمیل بسته‌بندی)/.test(label))style="success";
    else if(/^(?:🗑|❌|حذف |درخواست لغو)/.test(label))style="danger";
    else if(/^(?:🔎|🔍|🔄|🔗|🧾|✏️|📋|📊)/.test(label)||callback.startsWith("menu:page:")&&callback!=="menu:page:home")style="primary";
    return style?{...b,style}:b;
  }):row);
  return {...body,reply_markup:{...markup,inline_keyboard:keyboard}};
}
