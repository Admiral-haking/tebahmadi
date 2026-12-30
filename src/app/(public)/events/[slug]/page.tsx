import { notFound } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { NextRequest } from "next/server";
import { HttpError, requirePermission } from "@/lib/auth";
import { publicCampaignBySlug } from "@/campaigns/public-entries";
import { liveVersion, readVersion } from "@/campaigns/store";
import type { Definition } from "@/campaigns/definition";
import { supportsMongoTransactions } from "@/lib/mongo";
import { generatePageMetadata } from "@/seo/services/metadataGenerator";
export const dynamic = "force-dynamic";
export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ version?: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const { version } = await searchParams;
  if (!/^[a-z][a-z0-9_-]{0,47}$/.test(slug)) notFound();
  if (version !== undefined) {
    const { metadata } = await generatePageMetadata({
      slug: `/events/${slug}`,
      defaults: { title: "پیش‌نمایش رویداد", noindex: true },
    });
    return metadata;
  }
  if (process.env.CAMPAIGN_EVENTS !== "1") notFound();
  const data = await publicCampaignBySlug(slug) ?? await liveVersion(slug);
  if (!data) notFound();
  const start = Date.parse(data.start ?? ""), end = Date.parse(data.end ?? "");
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > Date.now() || Date.now() >= end) notFound();
  const { metadata } = await generatePageMetadata({
    slug: `/events/${slug}`,
    defaults: { title: data.title, description: data.headline },
  });
  return metadata;
}
export default async function EventPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ version?: string }>;
}) {
  const { slug } = await params;
  const { version: rawVersion } = await searchParams;
  if (!/^[a-z][a-z0-9_-]{0,47}$/.test(slug)) notFound();
  const isPreview = rawVersion !== undefined;
  let activeCampaign: Awaited<ReturnType<typeof publicCampaignBySlug>> = null;
  let data: Pick<Definition, "slug" | "title" | "headline" | "start" | "end" | "information"> | null;
  if (isPreview) {
    const version = Number(rawVersion);
    if (!/^[1-9]\d*$/.test(rawVersion) || !Number.isSafeInteger(version)) notFound();
    try {
      const request = new NextRequest("http://localhost/", {
        headers: { cookie: (await cookies()).toString() },
      });
      const user = await requirePermission(request, "promotions:write");
      if (!user.roles.includes("admin")) notFound();
    } catch (error) {
      if (error instanceof HttpError) notFound();
      throw error;
    }
    const revision = await readVersion(slug, version);
    if (!revision || revision.slug !== slug) notFound();
    data = revision.data;
  } else {
    if (process.env.CAMPAIGN_EVENTS !== "1") notFound();
    // Checkout campaigns live in campaign_pools; informational events live in
    // published revisions. Resolve the active financial campaign first so the
    // storefront banner cannot point at a missing informational-only revision.
    activeCampaign = await publicCampaignBySlug(slug);
    data = activeCampaign ?? await liveVersion(slug);
    if (!data) notFound();
    const start = Date.parse(data.start ?? ""), end = Date.parse(data.end ?? "");
    if (!Number.isFinite(start) || !Number.isFinite(end) || start > Date.now() || Date.now() >= end) notFound();
  }
  return (
    <article
      dir="rtl"
      aria-labelledby="campaign-title"
      style={{ maxWidth: 860, margin: "clamp(1rem, 5vw, 4rem) auto", padding: "clamp(1rem, 4vw, 2rem)", lineHeight: 2 }}
    >
      <header style={{ borderRadius: 20, padding: "clamp(1.25rem, 5vw, 3rem)", background: "linear-gradient(135deg, #f3f8f4, #fff)", border: "1px solid #dfe9e1" }}>
        {isPreview ? <p role="status">پیش‌نمایش خصوصی نسخه ذخیره‌شده</p> : null}
        <h1 id="campaign-title" style={{ marginTop: 0 }}>{data.title}</h1>
        <p style={{ fontSize: "1.1rem" }}>{data.headline}</p>
        <p>هدایا و مزایای قابل‌استفاده با توجه به کالاهای سبد، شرایط جشنواره و موجودی هنگام خرید بررسی می‌شوند.</p>
        {activeCampaign && process.env.CAMPAIGN_CHECKOUT === "1" && supportsMongoTransactions() ?
          <Link href={`/cart?campaign=${encodeURIComponent(slug)}`} style={{ display: "inline-block", padding: "0.7rem 1.2rem", borderRadius: 24, background: "#176b50", color: "white", fontWeight: 700, textDecoration: "none" }}>
            رفتن به سبد و بررسی هدایا
          </Link> : <p role="status">هدایا و مزایای خرید در حال حاضر برای این رویداد فعال نیستند.</p>}
      </header>
      {data.information?.terms?.length ? <section aria-labelledby="campaign-terms">
        <h2 id="campaign-terms">شرایط رویداد</h2>
        <ul>{data.information.terms.map((term, index) => <li key={`${index}-${term}`}>{term}</li>)}</ul>
      </section> : null}
      {data.information?.faq?.length ? <section aria-labelledby="campaign-faq">
        <h2 id="campaign-faq">پرسش‌های متداول</h2>
        {data.information.faq.map((item, index) => <details key={`${index}-${item.question}`}>
          <summary>{item.question}</summary><p>{item.answer}</p>
        </details>)}
      </section> : null}
    </article>
  );
}
