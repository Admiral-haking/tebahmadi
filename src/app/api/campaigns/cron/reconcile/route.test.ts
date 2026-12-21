import {afterEach,expect,it,vi} from "vitest";
import {NextRequest} from "next/server";
import {GET} from "./route";
afterEach(()=>{vi.unstubAllEnvs()});
it("rejects requests without the campaign cron credential",async()=>{
 vi.stubEnv("CAMPAIGN_CRON_SECRET","fixture-secret");
 const response=await GET(new NextRequest("https://store.test/api/campaigns/cron/reconcile"));
 expect(response.status).toBe(401);
});
it("fails closed when the cron credential is not configured",async()=>{
 vi.stubEnv("CAMPAIGN_CRON_SECRET","");
 const response=await GET(new NextRequest("https://store.test/api/campaigns/cron/reconcile"));
 expect(response.status).toBe(503);
});
