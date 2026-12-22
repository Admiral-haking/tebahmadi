"use client";
import dynamic from "next/dynamic";
import { useState } from "react";
import { appearanceReadable, defaultAppearance, type Appearance } from "@/campaigns/appearance";

const MediaGalleryPicker = dynamic(() => import("@/components/media-gallery-picker"), { ssr: false });
const colors = {
  accent: "رنگ طلایی و دکمه", background: "پس‌زمینه", surface: "رنگ اصلی",
  text: "رنگ متن", onAccent: "متن روی دکمه",
} as const;

export default function AppearanceEditor({ value, onChange }: {
  value?: Appearance; onChange: (value: Appearance | undefined) => void;
}) {
  const [picker, setPicker] = useState<"artworkId" | "giftClosedArtworkId" | "giftOpenArtworkId" | null>(null);
  const a = value ?? defaultAppearance;
  const change = (patch: Partial<Appearance>) => onChange({ ...a, ...patch });
  return <details>
    <summary>ظاهر، تصویر و صدای یلدا</summary>
    <p>رنگ‌ها و تصویر در پیش‌نمایش و بنر استفاده می‌شوند. صدا تنها با انتخاب بازدیدکننده پخش می‌شود.</p>
    <div>{(Object.keys(colors) as (keyof typeof colors)[]).map(key => <label key={key}>
      {colors[key]} <input type="color" value={a[key]} onChange={event => change({ [key]: event.target.value })} />
    </label>)}</div>
    {!appearanceReadable(a) && <p role="alert">کنتراست متن و پس‌زمینه کافی نیست. رنگ‌ها را پیش از انتشار اصلاح کنید.</p>}
    {([
      ["artworkId", "میز یلدا"], ["giftClosedArtworkId", "جعبه هدیه بسته"],
      ["giftOpenArtworkId", "جعبه هدیه باز"],
    ] as const).map(([key, label]) => <div key={key}>
      <button type="button" onClick={() => setPicker(key)}>انتخاب تصویر {label} از گالری</button>
      {a[key] && <><img src={`/api/media/${a[key]}?type=thumb`} width={96} height={48} alt={label} />
        <button type="button" onClick={() => change({ [key]: undefined })}>بازگشت به تصویر اصلی</button></>}
    </div>)}
    {picker && <MediaGalleryPicker open scope="gallery" onClose={() => setPicker(null)}
      onSelect={ids => { if (ids[0]) change({ [picker]: ids[0] }); setPicker(null); }} />}
    <label><input type="checkbox" checked={a.motion} onChange={event => change({ motion: event.target.checked })} /> پویانمایی</label>
    <label><input type="checkbox" checked={a.audioEnabled} onChange={event => change({ audioEnabled: event.target.checked })} /> نمایش کنترل صدای محیط</label>
    {a.audioEnabled && <label>بلندی صدا
      <input type="range" min={0} max={100} value={a.volume} onChange={event => change({ volume: Number(event.target.value) })} />
      {a.volume.toLocaleString("fa-IR")}٪
    </label>}
    <button type="button" onClick={() => onChange(undefined)}>بازنشانی ظاهر پیش‌فرض</button>
  </details>;
}
