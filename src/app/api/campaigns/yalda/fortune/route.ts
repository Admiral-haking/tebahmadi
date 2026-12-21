import { readFortune } from "@/campaigns/fortune";
export function POST() {
  if (process.env.YALDA_PREVIEW !== "1")
    return new Response(null, { status: 404 });
  return Response.json(readFortune(), {
    headers: { "Cache-Control": "private, no-store" },
  });
}
