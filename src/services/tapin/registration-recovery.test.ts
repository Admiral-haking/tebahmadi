import { describe, expect, it } from 'vitest';
import { matchesTapinRegistration } from './registration-recovery';
const expected = { manualId:'INV-1', first_name:'علی', last_name:'احمدی', mobile:'09121234567',
  postal_code:'1234567890', address:'تهران خیابان یک' };
describe('registration recovery', () => {
  it('requires the original manual id and matching recipient data', () => {
    expect(matchesTapinRegistration({ ...expected, manual_id:'INV-1' }, expected)).toBe(true);
    expect(matchesTapinRegistration({ ...expected, manual_id:undefined }, expected)).toBe(false);
    expect(matchesTapinRegistration({ ...expected, manual_id:'INV-1', mobile:'09120000000' }, expected)).toBe(false);
    expect(matchesTapinRegistration({ ...expected, manual_id:'INV-2' }, expected)).toBe(false);
    expect(matchesTapinRegistration({ ...expected, manual_id:'INV-1', address:undefined }, expected)).toBe(false);
  });
});
