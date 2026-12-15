import { describe, expect, it } from 'vitest';

import {
  isLoginPromptRouteEligible,
  isProductDetailPath,
  remainingLoginPromptDelay,
  shouldShowLoginPrompt,
} from './login-prompt-policy';

describe('optional login prompt policy', () => {
  it('does not interrupt the login page or admin routes', () => {
    expect(isLoginPromptRouteEligible('/auth')).toBe(false);
    expect(isLoginPromptRouteEligible('/auth/recovery')).toBe(false);
    expect(isLoginPromptRouteEligible('/admin/orders')).toBe(false);
  });

  it('keeps checkout uninterrupted while allowing the prompt on browsing pages', () => {
    expect(isLoginPromptRouteEligible('/')).toBe(true);
    expect(isLoginPromptRouteEligible('/cart')).toBe(false);
    expect(isLoginPromptRouteEligible('/checkout/payment')).toBe(false);
    expect(isLoginPromptRouteEligible('/orders')).toBe(true);
  });

  it('counts only product detail routes as product views', () => {
    expect(isProductDetailPath('/product/herbal-oil')).toBe(true);
    expect(isProductDetailPath('/product/herbal-oil/')).toBe(true);
    expect(isProductDetailPath('/store/herbal-oil')).toBe(false);
    expect(isProductDetailPath('/product')).toBe(false);
  });

  it('shows after a minute or three distinct product pages, whichever comes first', () => {
    expect(shouldShowLoginPrompt(59_999, ['/product/a', '/product/b'])).toBe(false);
    expect(shouldShowLoginPrompt(60_000, [])).toBe(true);
    expect(shouldShowLoginPrompt(0, ['/product/a', '/product/b'])).toBe(false);
    expect(shouldShowLoginPrompt(0, ['/product/a', '/product/b', '/product/c'])).toBe(true);
    expect(shouldShowLoginPrompt(0, ['/product/a', '/product/a', '/product/b'])).toBe(false);
  });

  it('keeps the one-minute countdown across route changes', () => {
    expect(remainingLoginPromptDelay(0)).toBe(60_000);
    expect(remainingLoginPromptDelay(25_000)).toBe(35_000);
    expect(remainingLoginPromptDelay(60_000)).toBe(0);
    expect(remainingLoginPromptDelay(75_000)).toBe(0);
  });
});
