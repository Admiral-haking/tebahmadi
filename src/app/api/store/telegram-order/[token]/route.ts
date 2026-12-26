import { NextResponse } from "next/server";
import { connectMongoose } from "@/lib/mongoose";
import { readShopLink } from "@/telegram/shop-links";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(_request:Request,{params}:{params:Promise<{token:string}>}) {
  const {token}=await params;
  try {
    const db=(await connectMongoose()).connection.db!;
    const result=await readShopLink(db,token);
    return NextResponse.json(result,{status:result.status,headers:{"Cache-Control":"no-store"}});
  } catch {
    return NextResponse.json({error:"دریافت سبد ممکن نشد. دوباره تلاش کنید."},{status:503,headers:{"Cache-Control":"no-store"}});
  }
}
