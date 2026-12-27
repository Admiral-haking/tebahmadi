import { describe, expect, it, vi } from 'vitest';
import { assertTapinLocation, isTapinCityInProvince } from './location';
import { getTapinStates } from './orders';

vi.mock('./orders', () => ({ getTapinStates: vi.fn() }));
const states = [
  { code: 1, title: 'استان اول', cities: [{ code: 10, title: 'شهر اول' }] },
  { code: 2, title: 'استان دوم', cities: [{ code: 20, title: 'شهر دوم' }] },
];
describe('Tapin destination validation', () => {
  it('rejects a city from another province', () => {
    expect(isTapinCityInProvince(states, 1, 10)).toBe(true);
    expect(isTapinCityInProvince(states, 1, 20)).toBe(false);
  });
  it('checks the selected shop before allowing a shipment', async () => {
    vi.mocked(getTapinStates).mockResolvedValue(states);
    await expect(assertTapinLocation(1, 10, 'shop')).resolves.toBeUndefined();
    expect(getTapinStates).toHaveBeenCalledWith(true, 'shop');
    await expect(assertTapinLocation(1, 20, 'shop')).rejects.toThrow('مطابقت ندارد');
  });
});
