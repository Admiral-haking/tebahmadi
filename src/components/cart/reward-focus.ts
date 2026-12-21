// Navigation hints never authorize a reward or affect the price.
export function campaignFocus(value: unknown): string | undefined {
  return typeof value === "string" && /^[a-z][a-z0-9_-]{0,47}$/.test(value) ? value : undefined;
}

export function shouldOpenRewardPicker(target: string | undefined, slug: string | undefined, count: number) {
  return Boolean(target && target === slug && count > 0);
}
