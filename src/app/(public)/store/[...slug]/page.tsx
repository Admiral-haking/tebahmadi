import { notFound } from "next/navigation";
import type { Metadata } from "next";

import StoreView, { type StoreViewSearchParams } from "@/views/store";
import { loadStoreCategoryContext } from "@/views/store/data";
import { generatePageMetadata } from "@/seo/services/metadataGenerator";
import { categoryPageDescription } from "@/views/store/seo";

type RouteParams = Promise<{ slug?: string[] | undefined }>;
type SearchParams = Promise<StoreViewSearchParams>;

function normalizeSegments(slug?: string[] | undefined): string[] {
  if (!slug) return [];
  return slug.map((segment) => segment.trim()).filter((segment) => segment.length > 0);
}

export async function generateMetadata({
  params,
}: {
  params: RouteParams;
}): Promise<Metadata> {
  const resolvedParams = await params;
  const segments = normalizeSegments(resolvedParams.slug);
  const path = segments.join("/");
  try {
    const context = await loadStoreCategoryContext(segments);
    const categoryDescription = categoryPageDescription(context);
    const { metadata } = await generatePageMetadata({
      slug: `/store/${path}`,
      entitySeo: {
        title: context.active.seoTitle,
        description: context.active.seoDescription,
      },
      defaults: {
        title: context.active.seoTitle?.trim() || context.active.name,
        description: categoryDescription,
      },
    });
    return metadata;
  } catch {
    notFound();
  }
}

export default async function Page({
  params,
  searchParams,
}: {
  params: RouteParams;
  searchParams: SearchParams;
}) {
  const [resolvedParams, resolvedSearchParams] = await Promise.all([params, searchParams]);
  const segments = normalizeSegments(resolvedParams.slug);
  if (segments.length === 0) {
    notFound();
  }

  try {
    const context = await loadStoreCategoryContext(segments);
    return <StoreView searchParams={await resolvedSearchParams} context={context} />;
  } catch (error) {
    notFound();
  }
}
