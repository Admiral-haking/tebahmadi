import { describe, expect, it } from 'vitest';
import { slideCreateSchema, slideUpdateSchema } from './slideSchema';
import { getSlidePresentation } from '../slide-presentation';

const base = { mediaDesktopId: '0123456789abcdef01234567', href: '/store' };

describe('slide presentation', () => {
  it('keeps old slides in the hero by default', () => {
    expect(getSlidePresentation({})).toMatchObject({ placement: 'hero', ratio: '16:6', fit: 'contain', enabled: true, priority: 0 });
    expect(slideCreateSchema.parse(base)).toMatchObject({ placement: 'hero' });
  });

  it('accepts a vertical banner and rejects unsupported settings', () => {
    expect(slideCreateSchema.parse({ ...base, placement: 'right', ratio: '3:4', fit: 'cover', priority: 3, enabled: false }))
      .toMatchObject({ placement: 'right', ratio: '3:4', fit: 'cover', priority: 3, enabled: false });
    expect(slideUpdateSchema.safeParse({ ...base, placement: 'floating' }).success).toBe(false);
    expect(slideUpdateSchema.safeParse({ ...base, ratio: '100:1' }).success).toBe(false);
  });
});
