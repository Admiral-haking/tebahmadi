import { yalda } from "@/campaigns/templates";
import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { NextRequest } from "next/server";
import { requirePermission, HttpError } from "@/lib/auth";
import { readVersion } from "@/campaigns/store";
import Divan from "./Divan";
export const metadata = {
  title: yalda.title,
  robots: { index: false, follow: false },
  alternates: { canonical: "/yalda" },
};
export default async function Yalda({
  searchParams,
}: {
  searchParams: Promise<{ campaign?: string; version?: string }>;
}) {
  if (process.env.YALDA_PREVIEW !== "1") notFound();
  const { campaign, version } = await searchParams;
  let data = yalda;
  if (campaign || version) {
    if (
      typeof campaign !== "string" ||
      !/^[a-z][a-z0-9_-]{0,47}$/.test(campaign) ||
      !Number.isSafeInteger(Number(version)) ||
      Number(version) < 1
    )
      notFound();
    try {
      const req = new NextRequest("http://localhost/", {
        headers: { cookie: (await cookies()).toString() },
      });
      await requirePermission(req, "promotions:write");
    } catch (e) {
      if (e instanceof HttpError) notFound();
      throw e;
    }
    const row = await readVersion(campaign, Number(version));
    if (!row) notFound();
    data = row.data;
  }
  if (!data.copy) notFound();
  return <Divan slug={data.slug} title={data.title} headline={data.headline} copy={data.copy} />;
}
