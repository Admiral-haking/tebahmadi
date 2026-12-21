import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { connectMongoose } from "@/lib/mongoose";
import { sweepReservations } from "@/campaigns/reconcile";
import { sweepZibalRefunds } from "@/payments/zibalRefundService";
import { runScheduledReports } from "@/campaigns/scheduled-reports";
import { runScheduledHealth } from "@/campaigns/health-schedule";

export const runtime="nodejs";
export const maxDuration=60;

function authorized(request:NextRequest) {
  const secret=process.env.CAMPAIGN_CRON_SECRET?.trim();
  const supplied=request.headers.get("authorization")?.replace(/^Bearer\s+/i,"").trim();
  if(!secret || !supplied)return false;
  const expected=Buffer.from(secret), actual=Buffer.from(supplied);
  return expected.length===actual.length && timingSafeEqual(expected,actual);
}

export async function GET(request:NextRequest) {
  if(!authorized(request))return NextResponse.json({error:"unauthorized"},{status:process.env.CAMPAIGN_CRON_SECRET?401:503});
  try {
    const mongo=await connectMongoose();
    await sweepReservations(mongo.connection.getClient());
    const refunds=await sweepZibalRefunds(mongo.connection.getClient());
    let reports;
    try { reports = await runScheduledReports(mongo.connection.db!); }
    catch { reports = { completed: 0, failed: 1 }; }
    let health;
    try { health = await runScheduledHealth(mongo.connection.getClient()); }
    catch { health = { completed: 0, failed: 1 }; }
    return NextResponse.json({status:"succeeded",refunds,reports,health},{headers:{"Cache-Control":"no-store"}});
  } catch {
    return NextResponse.json({error:"اجرای تطبیق رزروها ناموفق بود."},{status:502,headers:{"Cache-Control":"no-store"}});
  }
}
