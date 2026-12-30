import { describe, expect, it } from 'vitest';

import { SitePromptManager, validateSitePromptValue } from './site-prompt-state';

describe('site prompt input', () => {
  it('validates required and bounded input before resolving', () => {
    expect(validateSitePromptValue('', { required: true })).toBe('این فیلد الزامی است.');
    expect(validateSitePromptValue('abc', { minLength: 5 })).toBe('حداقل ۵ نویسه وارد کنید.');
    expect(validateSitePromptValue('abcdef', { maxLength: 5 })).toBe('حداکثر ۵ نویسه وارد کنید.');
    expect(validateSitePromptValue('', {})).toBeNull();
    expect(validateSitePromptValue('کد معتبر', { required: true, minLength: 5, maxLength: 20 })).toBeNull();
  });

  it('resolves queued input dialogs in order and preserves cancellation', async () => {
    const active: Array<string | null> = [];
    const manager = new SitePromptManager((request) => active.push(request?.options.message ?? null));

    const first = manager.request({ message: 'اول' });
    const second = manager.request({ message: 'دوم' });

    expect(manager.current?.options.message).toBe('اول');
    manager.resolve('مقدار اول');
    expect(await first).toBe('مقدار اول');
    expect(manager.current?.options.message).toBe('دوم');
    manager.resolve(null);
    expect(await second).toBeNull();
    expect(active).toEqual(['اول', 'دوم', null]);
  });
});
