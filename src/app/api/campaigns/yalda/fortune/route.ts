import { pickFortune } from "@/campaigns/fortune";
import { allowCampaignRequest } from "@/campaigns/rateLimit";
import { getClientIp } from "@/lib/client-ip";
import { guardPublicWrite } from "@/lib/public-write-guard";
import {connectMongoose,isMongoConfigured} from "@/lib/mongoose";
export async function POST(request:import("next/server").NextRequest) {
  if (process.env.YALDA_PREVIEW !== "1")
    return new Response(null, { status: 404 });
  if(isMongoConfigured()){
    try{
      const mongo=await connectMongoose();
      if(!await allowCampaignRequest(mongo.connection.db!,"yalda-fortune",getClientIp(request),20))
        return Response.json({error:"درخواست‌های فال بیش از حد مجاز است."},{status:429,headers:{"Cache-Control":"no-store"}});
    }catch{
      return Response.json({error:"سرویس فال موقتاً در دسترس نیست."},{status:503,headers:{"Cache-Control":"no-store"}});
    }
  }else{
    const blocked=guardPublicWrite(request,"yalda-fortune",20);
    if(blocked)return blocked;
  }
  const settings=isMongoConfigured()?await (await connectMongoose()).connection.db!
    .collection<{_id:number;enabled:boolean;reflection:string}>("campaign_poems")
    .find({},{projection:{enabled:1,reflection:1}}).limit(495).toArray():[];
  const result=pickFortune(settings);
  if(!result)return Response.json({error:"غزلی برای نمایش فعال نیست."},{status:503});
  return Response.json(result, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
