"use client";
import { useId } from "react";
import { chartLayout } from "@/campaigns/chart-layout";

export default function ReportChart({ title, points }: { title: string; points: { label: string; value: number }[] }) {
  const id = useId();
  if (!points.length) return null;
  const layout = chartLayout(points.map(p => p.value));
  return <figure style={{ margin: "16px 0", border: "1px solid #d5e0d9", borderRadius: 12, padding: 12 }}>
    <figcaption style={{ fontWeight: 700 }}>{title}</figcaption>
    <svg viewBox="0 0 760 194" role="img" aria-labelledby={id} style={{ width: "100%", display: "block" }}>
      <title id={id}>{title}</title>
      <line x1="20" x2="740" y1={layout.zero} y2={layout.zero} stroke="#718278" />
      {layout.bars.map((bar, i) => <rect key={i} x={bar.x} y={bar.y} width={bar.width} height={bar.height}
        rx={Math.min(3, bar.width / 2)} fill={bar.negative ? "#a04a37" : "#23684d"}>
        <title>{points[i].label} · {points[i].value.toLocaleString("fa-IR")}</title>
      </rect>)}
      <text x="20" y="188" textAnchor="end" direction="rtl" fontSize="12" fill="currentColor">{points[0].label}</text>
      {points.length > 1 && <text x="740" y="188" textAnchor="start" direction="rtl" fontSize="12" fill="currentColor">{points.at(-1)?.label}</text>}
    </svg>
    <small>مقادیر دقیق در جدول گزارش آمده‌اند.</small>
  </figure>;
}
