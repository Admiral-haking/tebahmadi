import type { CartState } from './cart-domain';

type CampaignPart = { pool: string; version: number };
type CampaignSummary = CampaignPart & { components?: CampaignPart[] };

export function campaignSelectionContext(summary?: CampaignSummary | null): string | undefined {
  if (!summary) return undefined;
  return (summary.components ?? [summary]).map(part => `${part.pool}:${part.version}`).join(',');
}

export function matchesCheckoutSelection(
  cart: Pick<CartState, 'campaignSelection'>, selected: string[], summary?: CampaignSummary | null,
): boolean {
  const saved = cart.campaignSelection;
  if (!selected.length) return !saved?.ids.length;
  return !!saved && saved.context === campaignSelectionContext(summary) &&
    selected.length === saved.ids.length && selected.every(id => saved.ids.includes(id)) &&
    new Set(selected).size === selected.length;
}
