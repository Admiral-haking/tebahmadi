import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { NextRequest } from "next/server";
import { requirePermission, HttpError } from "@/lib/auth";
import { readVersion } from "@/campaigns/store";
import Divan from "./Divan";
import { publicYaldaLanding } from "@/campaigns/yalda-publication";
import FeaturedProducts from "./FeaturedProducts";
import type { Definition } from "@/campaigns/definition";
import { generatePageMetadata } from "@/seo/services/metadataGenerator";
type LandingData = Pick<Definition, "slug" | "title" | "headline" | "copy" | "appearance" | "featuredSkus" | "information">;
export async function generateMetadata({ searchParams }: {
  searchParams: Promise<{ campaign?: string; version?: string }>;
}): Promise<Metadata> {
  const { campaign, version } = await searchParams;
  const live = await publicYaldaLanding();
  const publicPage = Boolean(live && !campaign && !version);
  const { metadata } = await generatePageMetadata({
    slug: "/yalda",
    defaults: {
      title: publicPage ? live!.title : "جشنواره یلدا",
      description: publicPage ? live!.headline : "",
      noindex: !publicPage,
    },
  });
  return metadata;
}
export default async function Yalda({
  searchParams,
}: {
  searchParams: Promise<{ campaign?: string; version?: string }>;
}) {
  const { campaign, version } = await searchParams;
  const live = await publicYaldaLanding();
  let data: LandingData;
  let preview = false;
  let requireFortune = false;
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
  } else if (live) {
    data = live;
    requireFortune = live.requireFortune;
  } else notFound();
  if (!data.copy) notFound();
  return <Divan slug={data.slug} title={data.title} headline={data.headline} copy={data.copy} appearance={data.appearance} information={data.information} preview={preview} requireFortune={requireFortune}>
    {data.featuredSkus?.length ? <FeaturedProducts skus={data.featuredSkus} /> : null}
  </Divan>;
}
