import { randomInt } from "node:crypto";
import poems from "./hafez.json";

const themes = [
  [
    /صبر|شکیب/,
    "صبر در این غزل به معنای دست کشیدن از آرزو نیست. امشب یک قدم کوچک برایش بردار و به نتیجه فرصت بده.",
  ],
  [
    /سحر|صبح/,
    "تصویر روشنایی صبح را با خودت نگه دار. اگر امشب راهی پیدا نیست، فردا با ذهنی آرام‌تر دوباره به مسئله نگاه کن.",
  ],
  [
    /دوست|یار/,
    "به کسی فکر کن که حضورش به تو دلگرمی می‌دهد. شاید وقت آن باشد که همین امشب سر صحبت را با او باز کنی.",
  ],
  [
    /گل|باغ/,
    "زیبایی باغ به فصلش وابسته است. از خودت بپرس کدام شادی کوچک امروز را برای روزی دور کنار گذاشته‌ای.",
  ],
] as const;

export function readFortune() {
  return pickFortune([])!;
}
export function pickFortune(settings: { _id:number;enabled:boolean;reflection:string }[]) {
  const config=new Map(settings.map(row=>[row._id,row]));
  const available=poems.map((_,i)=>i).filter(i=>config.get(i+1)?.enabled!==false);
  if(!available.length)return null;
  const index=available[randomInt(available.length)];
  const lines = poems[index];
  const reflection =
    themes.find(([pattern]) => pattern.test(lines.join(" ")))?.[1] ??
    "این غزل را یک بار دیگر آهسته بخوان. آن بیتی که در ذهنت می‌ماند شاید راهی برای روشن‌تر دیدن آرزویت باشد.";
  return { number: index + 1, lines, reflection:config.get(index+1)?.reflection || reflection };
}
