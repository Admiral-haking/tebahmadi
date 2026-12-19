"use client";

import { useState, type ReactNode } from "react";
import type { StoreCategorySummary } from "@/views/store/data";

type CategoryArtworkProps = {
  category: Pick<StoreCategorySummary, "imageId" | "mediaId">;
  fallback: ReactNode;
};

// Both media records and legacy GridFS files are served by the same endpoint.
export function getCategoryArtworkSources(category: CategoryArtworkProps["category"]): string[] {
  return [...new Set([category.imageId, category.mediaId]
    .map((id) => id?.trim())
    .filter((id): id is string => Boolean(id && /^[a-f\d]{24}$/i.test(id))))]
    .map((id) => `/api/media/${id}?type=thumb`);
}

export default function CategoryArtwork({ category, fallback }: CategoryArtworkProps) {
  const [failedSources, setFailedSources] = useState<string[]>([]);
  const source = getCategoryArtworkSources(category).find((url) => !failedSources.includes(url));

  return (
    <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", overflow: "hidden" }}>
      {source ? (
        // GridFS already serves a resized WebP thumbnail.
        <img
          key={source}
          src={source}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailedSources((previous) => [...previous, source])}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      ) : fallback}
    </div>
  );
}
