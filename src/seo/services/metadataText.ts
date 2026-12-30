import { normalizePersianText } from "@/lib/format";

function truncateText(value: string, maximum: number) {
  const characters = Array.from(value);
  if (characters.length <= maximum) return value;
  const available = characters.slice(0, Math.max(1, maximum - 1)).join("");
  const boundary = available.lastIndexOf(" ");
  const usefulBoundary = Math.floor(maximum * 0.55);
  return (boundary >= usefulBoundary ? available.slice(0, boundary) : available).trimEnd() + "…";
}

export function normalizeMetadataText(value: string, maximum: number) {
  const plain = normalizePersianText(value)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
  return truncateText(plain, maximum);
}
