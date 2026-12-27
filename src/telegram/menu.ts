export type TelegramRole = "viewer" | "packer" | "operator" | "admin";
export const telegramRoleRank:Record<TelegramRole,number>={viewer:0,packer:1,operator:2,admin:3};
export type MenuPage = "home" | "orders" | "fulfillment" | "reports" | "help" | "shipments" | "find";
export type OrderListFilter = "orders" | "pending" | "paid" | "packing" | "shipped" | "delivered" | "canceled" | "refunded";
type MenuAction = "find" | "shipment" | "order" | "search" | "check" | "prepare" | "pack" | "packed" | "track" | "confirm" | "note" | "issue" | "assign" | "settings" | "last" | "resume";
type MenuButton = {text:string;callback_data?:string;style?:"primary"|"success"|"danger"};
type MenuKeyboard = {inline_keyboard:MenuButton[][]};

export const commandDefinitions:Array<{command:string;description:string;minRole:TelegramRole}>=[
  {command:"start",description:"شروع و نمایش منوی ربات",minRole:"viewer"},
  {command:"shop",description:"خرید از فروشگاه",minRole:"viewer"},
  {command:"connect",description:"اتصال امن حساب فروشگاه",minRole:"viewer"},
  {command:"myorders",description:"مشاهده سفارش‌های حساب متصل",minRole:"viewer"},
  {command:"trackorder",description:"پیگیری سفارش حساب متصل",minRole:"viewer"},
  {command:"support",description:"ثبت درخواست پشتیبانی",minRole:"viewer"},
  {command:"cancelorder",description:"درخواست لغو سفارش",minRole:"viewer"},
  {command:"returnorder",description:"درخواست مرجوعی سفارش",minRole:"viewer"},
  {command:"notifications",description:"فعال یا غیرفعال‌کردن پیام وضعیت",minRole:"viewer"},
  {command:"cancel",description:"انصراف از ورودی جاری",minRole:"viewer"},
  {command:"neworder",description:"ساخت سبد و لینک سفارش برای مشتری",minRole:"operator"},
  {command:"links",description:"مشاهده پیوندهای سفارش خود",minRole:"operator"},
  {command:"operatororders",description:"سفارش‌های حاصل از پیوندهای اپراتور",minRole:"operator"},
  {command:"revokelink",description:"غیرفعال‌کردن پیوند سفارش",minRole:"operator"},
  {command:"recreatelink",description:"ساخت دوباره پیوند سفارش",minRole:"operator"},
  {command:"labelorder",description:"ثبت نام مشتری با رضایت او برای پیوند سفارش",minRole:"operator"},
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
  {command:"stats",description:"خلاصه عملکرد ۲۴ ساعت اخیر",minRole:"operator"},
  {command:"report",description:"گزارش عملکرد ۲۴ ساعت اخیر",minRole:"operator"},
  {command:"status",description:"بررسی وضعیت اتصال ربات",minRole:"viewer"},
  {command:"settings",description:"راهنمای تنظیمات ربات",minRole:"viewer"},
];

const actionLabels:Record<MenuAction,string>={
  find:"جست‌وجوی سریع",shipment:"استعلام مرسوله",order:"جزئیات سفارش",search:"جست‌وجوی کالا",check:"چک‌لیست بسته‌بندی",prepare:"شروع آماده‌سازی",pack:"شروع بسته‌بندی",packed:"تکمیل بسته‌بندی",
  track:"ثبت کد رهگیری",confirm:"تأیید سفارش",note:"یادداشت داخلی",issue:"گزارش مشکل",assign:"واگذاری سفارش",settings:"تنظیمات پنل",
  last:"آخرین سفارش مشاهده‌شده",resume:"ادامه مسیر قبلی",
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
    callback_data==="menu:page:find"?{style:"primary" as const}:{}),
});
const canSee=(role:TelegramRole,minimum:TelegramRole)=>(telegramRoleRank[role]>=telegramRoleRank[minimum]);

export const homeSections = ["orders","fulfillment","shipments","find","reports","help"] as const;
export const menuPageLabels:Record<MenuPage,string> = {
  home:"منوی اصلی", orders:"سفارش‌ها", fulfillment:"آماده‌سازی", shipments:"مرسوله‌های تاپین",
  find:"جست‌وجو", reports:"گزارش‌ها", help:"راهنما",
};
export const menuGuides:Record<Exclude<MenuPage,"home">,string> = {
  orders:"یک وضعیت یا سفارش را انتخاب کنید. در جزئیات، اقلام، پرداخت و ارسال را جداگانه بررسی کنید.",
  fulfillment:"سفارش را باز کنید، اقلام و وزن را تأیید کنید و سپس بسته‌بندی را به پایان برسانید.",
  shipments:"مرسوله را استعلام کنید. وضعیت مالی و پذیرش پستی جدا هستند. پیش از تغییر مرحله، وضعیت تازه را بررسی کنید.",
  find:"نام، شماره سفارش، شماره همراه یا بارکد را وارد کنید. برای جست‌وجوی کالا گزینه جست‌وجوی کالا را بزنید.",
  reports:"گزارش بازه ۲۴ ساعت اخیر را باز کنید. تنظیم مقصد و زمان گزارش از پنل مدیریت انجام می‌شود.",
  help:"فرمان‌ها و راهنمای نقش خود را در این صفحه ببینید. عملیات حساس را در گفت‌وگوی خصوصی انجام دهید.",
};
export function menuKeyboard(role:TelegramRole,page:MenuPage,_group:boolean,options?:{
  order?:readonly string[]; counts?:Partial<Record<MenuPage,number>>; recent?:boolean; resume?:boolean;
}):MenuKeyboard {
  if(page==="home") {
    const buttons:Record<typeof homeSections[number],string>={orders:"🛍 سفارش‌ها",fulfillment:"📦 آماده‌سازی",shipments:"🚚 مرسوله‌های تاپین",find:"🔎 جست‌وجوی سریع",reports:"📊 گزارش‌ها",help:"❔ راهنما"};
    const sections=[...new Set([...(options?.order??[]),...homeSections])].filter((s):s is typeof homeSections[number]=>s in buttons);
    const visible=sections.filter(s=>telegramRoleRank[role]>=2 || (role==="packer" ? s!=="reports" : !["fulfillment","reports"].includes(s)));
    const entries=visible.map(s=>row(buttons[s]+(options?.counts?.[s] ? " · "+new Intl.NumberFormat("fa-IR").format(options.counts[s]!) : ""), "menu:page:"+s));
    return {inline_keyboard:[
    [row("🛒 خرید از فروشگاه","shop:customer"),...(telegramRoleRank[role]>=2?[row("🧾 ساخت لینک سفارش","shop:operator")]:[])],
    ...Array.from({length:Math.ceil(entries.length/2)},(_,i)=>entries.slice(i*2,i*2+2)),
    ...(role==="admin"?[[row("⚙️ تنظیمات اتصال ربات","menu:action:settings")]]:[]),
    ...((options?.recent||options?.resume)?[[...(options.recent?[row("آخرین سفارش","menu:action:last")]:[]),...(options.resume?[row("ادامه مسیر قبلی","menu:action:resume")]:[])]]:[]),
  ]}; }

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
    if(canSee(role,required))rows.push([row(actionLabels[action],"menu:action:"+action)]);
  }
  rows.push([row("راهنمای این بخش","menu:guide:"+page)]);
  rows.push([row("بازگشت به منوی اصلی","menu:page:home")]);
  return {inline_keyboard:rows};
}

export function parseMenuCallback(data:string):
  |{page:MenuPage}
  |{list:OrderListFilter;pageNumber:number}
  |{action:MenuAction}
  |{command:string}
  |{guide:Exclude<MenuPage,"home">}
  |{action:"help"}
  |null {
  if(data.length===0||Buffer.byteLength(data,"utf8")>64)return null;
  const page=data.match(/^menu:page:(home|orders|fulfillment|reports|help|shipments|find)$/)?.[1] as MenuPage|undefined;
  if(page)return {page};
  const guide=data.match(/^menu:guide:(orders|fulfillment|reports|help|shipments|find)$/)?.[1] as Exclude<MenuPage,"home">|undefined;
  if(guide)return {guide};
  const list=data.match(/^menu:list:(orders|pending|paid|packing|shipped|delivered|canceled|refunded):(\d{1,4})$/);
  if(list)return {list:list[1] as OrderListFilter,pageNumber:Number(list[2])};
  const action=data.match(/^menu:action:(find|shipment|order|search|check|prepare|pack|packed|track|confirm|note|issue|assign|settings|last|resume)$/)?.[1] as MenuAction|undefined;
  if(action)return {action};
  const command=data.match(/^menu:cmd:(shipments|orders|pending|paid|packing|shipped|stats|report|status)$/)?.[1];
  if(command)return {command};
  if(data==="menu:help")return {action:"help"};
  return null;
}
