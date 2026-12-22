import { z } from "zod";
import { paidMerchandiseLineAmounts } from "@/campaigns/weighted-refund";

const variant = z.unknown().optional().transform(value => {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && "toHexString" in value &&
      typeof value.toHexString === "function") return String(value.toHexString());
  return undefined;
});
const amount = z.int().nonnegative();
const pricing = z.object({
  grandTotal: amount, shippingTotal: amount,
  lines: z.array(z.object({ lineTotal: amount, giftRule: z.string().optional(),
    sku: z.string().optional(), variantId: variant })),
  campaignSnapshot: z.object({ pool: z.string(), items: z.array(z.object({
    original: amount, saving: amount, variant: z.string().optional(), sku: z.string().optional(),
  })).optional() }),
});

// Undefined means no campaign, null means the historical snapshot needs review.
export function invoiceCampaignAmounts(invoice: unknown): number[] | null | undefined {
  if (!invoice || typeof invoice !== "object" || !("campaignSnapshot" in invoice) ||
      invoice.campaignSnapshot == null) return undefined;
  const parsed = pricing.safeParse(invoice);
  if (!parsed.success) return null;
  try { return paidMerchandiseLineAmounts(parsed.data); }
  catch { return null; }
}
