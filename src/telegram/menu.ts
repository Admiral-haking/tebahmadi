export type TelegramRole = "viewer" | "packer" | "operator";
export type MenuPage = "home" | "orders" | "fulfillment" | "reports" | "help" | "shipments" | "find";
export type OrderListFilter = "orders" | "pending" | "paid" | "packing" | "shipped" | "delivered" | "canceled" | "refunded";
type MenuAction = "find" | "shipment" | "order" | "search" | "check" | "prepare" | "pack" | "packed" | "track" | "confirm" | "note" | "issue" | "assign" | "settings";
type MenuButton = {text:string;callback_data?:string;style?:"primary"|"success"|"danger"};
type MenuKeyboard = {inline_keyboard:MenuButton[][]};

export const commandDefinitions:Array<{command:string;description:string;minRole:TelegramRole}>=[
  {command:"start",description:"شروع و نمایش منوی ربات",minRole:"viewer"},
  {command:"shop",description:"خرید از فروشگاه",minRole:"viewer"},
  {command:"cancel",description:"انصراف از ورودی جاری",minRole:"viewer"},
  {command:"neworder",description:"ساخت سبد و لینک سفارش برای مشتری",minRole:"operator"},
  {command:"menu",description:"بازکردن منوی عملیات",minRole:"viewer"},
  {command:"help",description:"راهنمای فرمان‌ها و دسترسی‌ها",minRole:"viewer"},
  {command:"orders",description:"نمایش سفارش‌های اخیر",minRole:"viewer"},
  {command:"pending",description:"سفارش‌های در انتظار پرداخت",minRole:"viewer"},
  {command:"paid",description:"سفارش‌های پرداخت‌شده",minRole:"viewer"},
  {command:"order",description:"جزئیات سفارش؛ نمونه: /order INV-123",minRole:"viewer"},
  {command:"find",description:"جست‌وجوی سفارش، مشتری، کالا یا بارکد",minRole:"viewer"},
  {command:"shipment",description:"مشاهده مرسوله؛ نمونه: /shipment INV-123",minRole:"viewer"},
  {command:"shipments",description:"آخرین مرسوله‌های ثبت‌شده",minRole:"viewer"},
  {command:"search",description:"جست‌وجوی کالا؛ نمونه: /search روغن",minRole:"viewer"},
  {command:"packing",description:"سفارش‌های در حال آماده‌سازی",minRole:"viewer"},
  {command:"shipped",description:"سفارش‌های ارسال‌شده",minRole:"viewer"},
  {command:"delivered",description:"سفارش‌های تحویل‌شده",minRole:"viewer"},
  {command:"canceled",description:"سفارش‌های لغوشده",minRole:"viewer"},
  {command:"refunded",description:"سفارش‌های بازپرداخت‌شده",minRole:"viewer"},
  {command:"check",description:"چک‌لیست بسته‌بندی؛ نمونه: /check INV-123",minRole:"packer"},
  {command:"prepare",description:"شروع آماده‌سازی سفارش؛ نمونه: /prepare INV-123",minRole:"packer"},
  {command:"pack",description:"شروع بسته‌بندی؛ نمونه: /pack INV-123",minRole:"packer"},
  {command:"packed",description:"ثبت پایان بسته‌بندی؛ نمونه: /packed INV-123",minRole:"packer"},
  {command:"track",description:"ثبت کد رهگیری؛ نمونه: /track INV-123 CODE",minRole:"packer"},
  {command:"confirm",description:"تأیید سفارش؛ نمونه: /confirm INV-123",minRole:"operator"},
  {command:"issue",description:"ثبت مشکل سفارش؛ نمونه: /issue INV-123 توضیح",minRole:"operator"},
  {command:"note",description:"یادداشت داخلی؛ نمونه: /note INV-123 متن",minRole:"operator"},
  {command:"assign",description:"واگذاری سفارش؛ نمونه: /assign INV-123 12345",minRole:"operator"},
  {command:"stats",description:"خلاصه عملکرد ۲۴ ساعت اخیر",minRole:"viewer"},
  {command:"report",description:"گزارش عملکرد ۲۴ ساعت اخیر",minRole:"viewer"},
  {command:"status",description:"بررسی وضعیت اتصال ربات",minRole:"viewer"},
  {command:"settings",description:"راهنمای تنظیمات ربات",minRole:"viewer"},
];

const actionLabels:Record<MenuAction,string>={
  find:"جست‌وجوی سریع",shipment:"استعلام مرسوله",order:"جزئیات سفارش",search:"جست‌وجوی کالا",check:"چک‌لیست بسته‌بندی",prepare:"شروع آماده‌سازی",pack:"شروع بسته‌بندی",packed:"تکمیل بسته‌بندی",
  track:"ثبت کد رهگیری",confirm:"تأیید سفارش",note:"یادداشت داخلی",issue:"گزارش مشکل",assign:"واگذاری سفارش",settings:"تنظیمات پنل",
};
const actionsByPage:Record<Exclude<MenuPage,"home">,MenuAction[]>={
  orders:["order","search"],
  fulfillment:["check","prepare","pack","packed","track","confirm"],
  reports:[],
  shipments:[],
  find:[],
  help:["note","issue","assign","settings"],
};
const row=(text:string,callback_data:string):MenuButton=>({
  text,callback_data,
  ...(callback_data==="shop:operator"||callback_data==="shop:customer"?{style:"success" as const}:
    callback_data.startsWith("menu:page:")&&callback_data!=="menu:page:home"?{style:"primary" as const}:{}),
});
const canSee=(role:TelegramRole,minimum:TelegramRole)=>({viewer:0,packer:1,operator:2}[role]>={viewer:0,packer:1,operator:2}[minimum]);

export function menuKeyboard(role:TelegramRole,page:MenuPage,group:boolean):MenuKeyboard {
  if(page==="home")return {inline_keyboard:[
    ...(role==="operator"?[[row("🧾 ساخت لینک سفارش","shop:operator")]]:[]),
    [row("🛒 خرید از فروشگاه","shop:customer")],
    [row("🛍 سفارش‌ها","menu:page:orders"),row("📦 آماده‌سازی","menu:page:fulfillment")],
    [row("🚚 مرسوله‌های تاپین","menu:page:shipments"),row("🔎 جست‌وجوی سریع","menu:page:find")],
    [row("📊 گزارش‌ها","menu:page:reports"),row("❔ راهنما","menu:page:help")],
  ]};

  const rows:MenuButton[][]=[];
  if(page==="shipments")rows.push(
    [row("📦 مرسوله‌های اخیر","menu:cmd:shipments"),row("🔎 استعلام مرسوله","menu:action:shipment")],
    [row("🔍 جست‌وجوی سریع","menu:page:find")],
  );
  if(page==="find")rows.push(
    [row("🔎 سفارش، مشتری یا بارکد","menu:action:find")],
    [row("🛍 جست‌وجوی کالا","menu:action:search"),row("🚚 استعلام مرسوله","menu:action:shipment")],
  );
  if(page==="orders")rows.push(
    [row("🛍 سفارش‌های اخیر","menu:list:orders:0"),row("⏳ در انتظار پرداخت","menu:list:pending:0")],
    [row("✅ پرداخت‌شده","menu:list:paid:0"),row("📦 آماده‌سازی","menu:list:packing:0")],
    [row("🚚 ارسال‌شده","menu:list:shipped:0"),row("📬 تحویل‌شده","menu:list:delivered:0")],
    [row("لغوشده","menu:list:canceled:0"),row("بازپرداخت‌شده","menu:list:refunded:0")],
  );
  if(page==="fulfillment")rows.push(
    [row("صف آماده‌سازی","menu:list:packing:0"),row("سفارش‌های ارسال‌شده","menu:list:shipped:0")],
  );
  if(page==="reports")rows.push(
    [row("خلاصه ۲۴ ساعت","menu:cmd:stats"),row("گزارش","menu:cmd:report")],
    [row("وضعیت اتصال","menu:cmd:status")],
  );
  if(page==="help") {
    rows.push([row("راهنمای فرمان‌ها","menu:help")]);
  }

  for(const action of actionsByPage[page]) {
    const required:TelegramRole=({check:"packer",prepare:"packer",pack:"packer",packed:"packer",track:"packer",confirm:"operator",note:"operator",issue:"operator",assign:"operator"} as Partial<Record<MenuAction,TelegramRole>>)[action]??"viewer";
    if(group||canSee(role,required))rows.push([row(actionLabels[action],"menu:action:"+action)]);
  }
  rows.push([row("بازگشت به منوی اصلی","menu:page:home")]);
  return {inline_keyboard:rows};
}

export function parseMenuCallback(data:string):
  |{page:MenuPage}
  |{list:OrderListFilter;pageNumber:number}
  |{action:MenuAction}
  |{command:string}
  |{action:"help"}
  |null {
  if(data.length===0||Buffer.byteLength(data,"utf8")>64)return null;
  const page=data.match(/^menu:page:(home|orders|fulfillment|reports|help|shipments|find)$/)?.[1] as MenuPage|undefined;
  if(page)return {page};
  const list=data.match(/^menu:list:(orders|pending|paid|packing|shipped|delivered|canceled|refunded):(\d{1,4})$/);
  if(list)return {list:list[1] as OrderListFilter,pageNumber:Number(list[2])};
  const action=data.match(/^menu:action:(find|shipment|order|search|check|prepare|pack|packed|track|confirm|note|issue|assign|settings)$/)?.[1] as MenuAction|undefined;
  if(action)return {action};
  const command=data.match(/^menu:cmd:(shipments|orders|pending|paid|packing|shipped|stats|report|status)$/)?.[1];
  if(command)return {command};
  if(data==="menu:help")return {action:"help"};
  return null;
}
