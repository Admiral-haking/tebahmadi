import { describe, expect, it } from 'vitest';
import { parseShopDestination } from './shop-quote';

describe('Telegram shipping destination', () => {
  it('accepts a real province and city with Persian or Latin commas', () => {
    expect(parseShopDestination('تهران، تهران')).toEqual({state:'تهران',city:'تهران'});
    expect(parseShopDestination(' تهران , تهران ')).toEqual({state:'تهران',city:'تهران'});
  });
  it('rejects mismatched and incomplete destinations', () => {
    expect(parseShopDestination('تهران، شیراز')).toBeNull();
    expect(parseShopDestination('تهران')).toBeNull();
  });
});
