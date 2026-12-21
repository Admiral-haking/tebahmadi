import { timingSafeEqual } from "node:crypto";
import { connectMongoose } from "@/lib/mongoose";
import { runTelegram } from "@/telegram/queue";
export const runtime="nodejs";
export const maxDuration=120;
export async function POST(req:Request) {
  const secret=process.env.TELEGRAM_WORKER_SECRET??"";
  const supplied=req.headers.get("authorization")?.replace(/^Bearer /,"")??"";
  const a=Buffer.from(secret),b=Buffer.from(supplied);
  if(!secret||a.length!==b.length||!timingSafeEqual(a,b))return Response.json({error:"unauthorized"},{status:401});
  try {return Response.json(await runTelegram((await connectMongoose()).connection.db!),{headers:{"Cache-Control":"no-store"}});}
  catch{return Response.json({error:"worker failed"},{status:503});}
}
