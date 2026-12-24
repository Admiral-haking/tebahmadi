"use client";
import { useState } from "react";
import type { Appearance } from "@/campaigns/appearance";
import s from "./night.module.css";

function sources(state: "closed" | "open", id?: string) {
  const fallback = "/images/yalda-gift-" + state;
  return id
    ? { src: `/api/media/${id}?type=mobile`,
        srcSet: `/api/media/${id}?type=mobile 480w, /api/media/${id}?type=original 900w` }
    : { src: fallback + "-480.webp", srcSet: fallback + "-480.webp 480w, " + fallback + "-900.webp 900w" };
}

// Decorative frames have independent fallbacks so a failed gallery image never
// blocks the actual reward navigation.
export default function GiftArtwork({ open, appearance }: { open: boolean; appearance: Appearance }) {
  const [closedFailed, failClosed] = useState(false);
  const [openFailed, failOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const closedId = closedFailed ? undefined : appearance.giftClosedArtworkId;
  const openId = openFailed ? undefined : appearance.giftOpenArtworkId;
  const sizes = "(max-width: 480px) 90vw, 440px";
  if (unavailable) return <div className={s.giftBox} data-open={open} aria-hidden="true">
    <span className={s.giftBody} /><span className={s.giftLid} />
  </div>;
  return <div className={s.giftArtwork} data-ready={open && ready} aria-hidden="true">
    <img {...sources("closed", closedId)} sizes={sizes} width={900} height={600} alt=""
      loading="lazy" onError={() => closedId ? failClosed(true) : setUnavailable(true)} />
    {open && <img {...sources("open", openId)} sizes={sizes} width={900} height={600} alt=""
      onLoad={() => setReady(true)}
      onError={() => openId ? failOpen(true) : setUnavailable(true)} />}
  </div>;
}
