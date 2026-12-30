import {timed} from "@/observability/store-timing";
import type { Metadata } from 'next';
import type { Types } from 'mongoose';

import { loadSiteInfo } from '@/lib/cache';
import { resolveSeoForRoute, type Seo } from './metaResolve';
import { buildMediaUrl, resolveSiteBaseUrl } from '@/seo/utils/url';
import { BRAND } from '@/config/brand';
import { normalizePersianText } from '@/lib/format';
import { normalizeMetadataText } from './metadataText';
export { normalizeMetadataText } from './metadataText';

type MediaLike = {
  id?: Types.ObjectId | string | null;
  url?: string | null;
  alt?: string | null;
};

type GenerateMetadataInput = {
  slug: string;
  entitySeo?: Seo;
  categorySeo?: Seo;
  defaults?: {
    title?: string | null;
    description?: string | null;
    canonical?: string | null;
    noindex?: boolean | null;
    image?: MediaLike | null;
  };
  openGraphType?: "website" | "article" | "book" | "profile";
  other?: Record<string, string | undefined | null>;
};

type GenerateMetadataResult = {
  metadata: Metadata;
  jsonLd?: unknown;
};

function toStringId(value: Types.ObjectId | string | null | undefined): string | undefined {
  if (!value) return undefined;
  return typeof value === 'string' ? value : value.toString();
}

function coalesce<T>(...values: Array<T | null | undefined>): T | undefined {
  for (const value of values) {
    if (value !== undefined && value !== null) {
      return value;
    }
  }
  return undefined;
}

function coalesceText(...values: Array<string | null | undefined>) {
  return values.find((value) => typeof value === "string" && value.trim().length > 0);
}

function normalizeCanonical(canonical: string | undefined, base?: URL): string | undefined {
  if (!canonical?.trim()) return undefined;
  try {
    const raw=canonical.trim();
    const input=/^https?:\/\//i.test(raw)?raw:raw.startsWith("//")?`${base?.protocol??"https:"}${raw}`:`/${raw.replace(/^\/+/,"")}`;
    const url=new URL(input,base);
    if(url.protocol!=="https:"&&url.protocol!=="http:")return undefined;
    url.search="";
    url.hash="";
    if(url.pathname!=="/")url.pathname=url.pathname.replace(/\/+$/,"");
    return url.toString();
  } catch {
    return undefined;
  }
}

function normalizeOtherMeta(other?: Record<string, string | undefined | null>) {
  if (!other) return undefined;
  const entries = Object.entries(other).filter(
    ([key, value]) => Boolean(key) && typeof value === 'string' && value.trim().length > 0,
  ) as Array<[string, string]>;
  if (!entries.length) return undefined;
  return Object.fromEntries(entries.map(([key, value]) => [key, normalizePersianText(value).trim()]));
}

export async function generatePageMetadata({
  slug,
  entitySeo,
  categorySeo,
  defaults,
  openGraphType,
  other,
}: GenerateMetadataInput): Promise<GenerateMetadataResult> {
  const siteInfoPromise = loadSiteInfo();
  const seoPromise = resolveSeoForRoute({
    slug,
    entitySeo,
    categorySeo,
  });

  const baseUrl = resolveSiteBaseUrl();
  const [siteInfo, resolvedSeo] = await timed("metadata",()=>Promise.all([siteInfoPromise, seoPromise]));

  const rawTitle = normalizeMetadataText(coalesceText(resolvedSeo.title, defaults?.title, BRAND.title) ?? BRAND.title, 180);
  const titleSuffix = ` | ${BRAND.name}`;
  const title = rawTitle.includes(BRAND.name)
    ? normalizeMetadataText(rawTitle, 70)
    : `${normalizeMetadataText(rawTitle, 70-titleSuffix.length)}${titleSuffix}`;
  const description = normalizeMetadataText(coalesceText(resolvedSeo.description, defaults?.description, BRAND.description) ?? BRAND.description, 160);
  // Every route gets its own canonical by default. Without this fallback,
  // child pages inherit the root layout canonical and look like duplicates of
  // the homepage to search engines.
  const canonical = normalizeCanonical(
    coalesce(resolvedSeo.canonical, defaults?.canonical, slug),
    baseUrl,
  );
  const noindex = defaults?.noindex === true ? true : coalesce(resolvedSeo.noindex, defaults?.noindex);

  const resolvedImageId = coalesce(toStringId(resolvedSeo.ogImageId), toStringId(defaults?.image?.id));
  const resolvedImageUrl = coalesce(
    defaults?.image?.url ?? undefined,
    resolvedImageId ? buildMediaUrl(resolvedImageId, baseUrl ?? undefined) : undefined,
  );
  const imageAlt = coalesce(defaults?.image?.alt, title, siteInfo?.appName);

  const metadata: Metadata = {};

  if (title) {
    metadata.title = title;
  }

  if (description) {
    metadata.description = description;
  }

  if (canonical) {
    metadata.alternates = { canonical };
  }

  if (typeof noindex === 'boolean') {
    metadata.robots = {
      index: !noindex,
      follow: !noindex,
    };
  }

  metadata.openGraph = {
    type: openGraphType ?? "website",
    locale: "fa_IR",
    title: title ?? undefined,
    description: description ?? undefined,
    url: canonical ?? baseUrl?.toString(),
    siteName: normalizeMetadataText(siteInfo?.appName ?? BRAND.name, 80),
    images: resolvedImageUrl
      ? [
        {
          url: resolvedImageUrl,
          alt: imageAlt ?? undefined,
        },
      ]
      : undefined,
  };

  metadata.twitter = {
    card: resolvedImageUrl ? 'summary_large_image' : 'summary',
    title: title ?? undefined,
    description: description ?? undefined,
    images: resolvedImageUrl ? [resolvedImageUrl] : undefined,
  };

  if (baseUrl) {
    metadata.metadataBase = baseUrl;
  }

  const normalizedOther = normalizeOtherMeta(other);
  if (normalizedOther) {
    metadata.other = normalizedOther;
  }

  return {
    metadata,
    jsonLd: resolvedSeo.jsonLd,
  };
}
