import { yalda } from "@/campaigns/templates";
import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { NextRequest } from "next/server";
import { requirePermission, HttpError } from "@/lib/auth";
import { readVersion } from "@/campaigns/store";
import Divan from "./Divan";
import { publicYaldaLanding } from "@/campaigns/yalda-publication";
import FeaturedProducts from "./FeaturedProducts";
export async function generateMetadata({ searchParams }: {
  searchParams: Promise<{ campaign?: string; version?: string }>;
}) {
  const { campaign, version } = await searchParams;
  const live = await publicYaldaLanding();
  const publicPage = Boolean(live && !campaign && !version);
  return {
    title: publicPage ? live!.title : yalda.title,
    description: publicPage ? live!.headline : undefined,
    robots: { index: publicPage, follow: publicPage },
    alternates: { canonical: "/yalda" },
  };
}
export default async function Yalda({
  searchParams,
}: {
  searchParams: Promise<{ campaign?: string; version?: string }>;
}) {
  const { campaign, version } = await searchParams;
  const live = await publicYaldaLanding();
  let data: Pick<typeof yalda, "slug" | "title" | "headline" | "copy" | "appearance" | "featuredSkus" | "information"> = live ?? yalda;
  let preview = !live;
  if (campaign || version) {
    if (process.env.YALDA_PREVIEW !== "1") notFound();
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
      const user = await requirePermission(req, "promotions:write");
      if (!user.roles.includes("admin")) notFound();
    } catch (e) {
      if (e instanceof HttpError) notFound();
      throw e;
    }
    const row = await readVersion(campaign, Number(version));
    if (!row) notFound();
    data = row.data;
    preview = true;
  } else if (!live) {
    if (process.env.YALDA_PREVIEW !== "1") notFound();
    try {
      const req = new NextRequest("http://localhost/", { headers: { cookie: (await cookies()).toString() } });
      const user = await requirePermission(req, "promotions:write");
      if (!user.roles.includes("admin")) notFound();
    } catch (error) {
      if (error instanceof HttpError) notFound();
      throw error;
    }
  }
  if (!data.copy) notFound();
  return <Divan slug={data.slug} title={data.title} headline={data.headline} copy={data.copy} appearance={data.appearance} information={data.information} preview={preview} requireFortune={!preview && live?.requireFortune === true}>
    {data.featuredSkus?.length ? <FeaturedProducts skus={data.featuredSkus} /> : null}
  </Divan>;
}
