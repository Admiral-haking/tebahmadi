import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/views/store/data', () => ({
  loadRootCategories: async () => [
    { id: 'oils', name: 'روغن‌های طبیعی', slug: 'oils', path: 'oils', depth: 0,
      parentId: null, imageId: '6b269eb1d288fcbb569df15d', mediaId: '6b269eb3d288fcbb569df16a' },
  ],
}));
vi.mock('@/seo/services/metadataGenerator', () => ({ generatePageMetadata: vi.fn() }));

import Page from './page';

describe('store category artwork', () => {
  it('renders the uploaded category image and link', async () => {
    const markup = renderToStaticMarkup(await Page());
    expect(markup).toContain('/api/media/6b269eb1d288fcbb569df15d?type=thumb');
    expect(markup).toContain('href="/store/oils"');
    expect(markup).toContain('روغن‌های طبیعی');
  });
});
