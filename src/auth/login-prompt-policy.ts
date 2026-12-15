export const LOGIN_PROMPT_DELAY_MS = 60_000;
export const LOGIN_PROMPT_PRODUCT_VIEW_LIMIT = 3;

export function remainingLoginPromptDelay(elapsedMs: number): number {
  if (!Number.isFinite(elapsedMs)) return LOGIN_PROMPT_DELAY_MS;
  return Math.max(0, LOGIN_PROMPT_DELAY_MS - Math.max(0, elapsedMs));
}

function normalizedPathname(pathname: string): string {
  const withoutQuery = pathname.split(/[?#]/, 1)[0] ?? '/';
  const normalized = withoutQuery.replace(/\/+$/, '');
  return normalized || '/';
}

export function isLoginPromptRouteEligible(pathname: string): boolean {
  const path = normalizedPathname(pathname);
  return !['/auth', '/admin', '/cart', '/checkout', '/payment'].some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  );
}

export function isProductDetailPath(pathname: string): boolean {
  return /^\/product\/[^/]+$/.test(normalizedPathname(pathname));
}

export function shouldShowLoginPrompt(elapsedMs: number, productPaths: readonly string[]): boolean {
  const distinctProductPaths = new Set(productPaths.filter(isProductDetailPath));
  return elapsedMs >= LOGIN_PROMPT_DELAY_MS || distinctProductPaths.size >= LOGIN_PROMPT_PRODUCT_VIEW_LIMIT;
}
