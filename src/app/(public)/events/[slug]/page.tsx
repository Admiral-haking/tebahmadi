import { notFound } from "next/navigation";
import { liveVersion } from "@/campaigns/store";
import { evaluate } from "@/campaigns/evaluate";
import { emptyScenario } from "@/campaigns/templates";
export const dynamic = "force-dynamic";
export default async function EventPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  if (
    process.env.CAMPAIGN_EVENTS !== "1" ||
    !/^[a-z][a-z0-9_-]{0,47}$/.test(slug)
  )
    notFound();
  const data = await liveVersion(slug);
  if (!data) notFound();
  const result = evaluate(data, emptyScenario());
  if (!result.active) notFound();
  return (
    <article
      dir="rtl"
      style={{ maxWidth: 760, margin: "4rem auto", padding: 24, lineHeight: 2 }}
    >
      <h1>{data.title}</h1>
      <p>{data.headline}</p>
      {result.effects.map((effect) => (
        <p key={effect.id}>{effect.title}</p>
      ))}
    </article>
  );
}
