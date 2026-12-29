import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyScenario, newRule } from '@/campaigns/templates';
import { yalda } from '@/campaigns/__fixtures__/yalda';

const mocks = vi.hoisted(() => ({ readVersion: vi.fn() }));
vi.mock('@/campaigns/store', () => ({ readVersion: mocks.readVersion }));

import { executeAssistantReadAction } from './operations';

describe('assistant campaign operations', () => {
  beforeEach(() => vi.resetAllMocks());

  it('returns the exact saved campaign revision so Codex can safely edit it', async () => {
    const data = structuredClone(yalda);
    data.slug = 'winter-campaign';
    mocks.readVersion.mockResolvedValue({
      slug: data.slug, title: data.title, version: 3, operation: 'save',
      live: null, created: new Date('2026-12-29T08:30:00.000Z'), data,
    });

    const result = await executeAssistantReadAction({
      action: 'campaigns.get', slug: data.slug, version: 3,
    });

    expect(result).toMatchObject({ campaign: {
      slug: 'winter-campaign', version: 3, title: data.title, data: { slug: 'winter-campaign' },
    } });
  });

  it('runs full campaign definitions through the real evaluator for Codex simulation', async () => {
    const data = structuredClone(yalda);
    data.slug = 'winter-campaign';
    data.start = '2026-12-01T00:00:00.000Z';
    data.end = '2027-01-01T00:00:00.000Z';
    data.groups = [{
      id: 'g1', title: 'جایزه', policy: 'cumulative', limit: 1, lock: false,
      rules: [{ ...newRule('r1'), title: 'هدیهٔ خرید', action: 'fixed', amount: 100000,
        conditions: [{ field: 'subtotal', math: 'identity', operand: 0, op: 'gte', value: 2500000 }] }],
    }];
    const input = emptyScenario();
    input.at = '2026-12-29T08:30:00.000Z';
    input.values.subtotal = 3000000;
    input.values.budget = 500000;

    const result = await executeAssistantReadAction({
      action: 'campaigns.simulate', definition: data, input,
    });

    expect(result).toMatchObject({ simulation: { active: true, effects: [{ id: 'r1', action: 'fixed' }] } });
  });

  it('reports a missing campaign revision without fabricating a definition', async () => {
    mocks.readVersion.mockResolvedValue(null);
    const result = await executeAssistantReadAction({
      action: 'campaigns.get', slug: 'missing-campaign',
    });
    expect(result).toEqual({ campaign: null });
  });
});
