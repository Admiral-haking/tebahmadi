import { getTapinStates } from './orders';

type State = { code: number; cities: Array<{ code: number }> };

export function isTapinCityInProvince(states: readonly State[], province: number, city: number) {
  return states.some(state => state.code === province && state.cities.some(item => item.code === city));
}

export async function assertTapinLocation(province: number, city: number, shopId?: string) {
  const states = await getTapinStates(true, shopId);
  if (!isTapinCityInProvince(states, province, city)) {
    throw new Error('شهر انتخاب‌شده با استان مرسوله مطابقت ندارد.');
  }
}
