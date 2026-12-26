import { describe, expect, it } from 'vitest';
import { progressErrorMessage } from './progress-error';

describe('order progress errors', () => {
  it('explains the required packing checklist', () => {
    expect(progressErrorMessage('packing_checklist_incomplete')).toContain('چک‌لیست بسته‌بندی');
  });
  it('explains invalid transitions and permissions', () => {
    expect(progressErrorMessage('invalid_progress_transition')).toContain('مرحله فعلی');
    expect(progressErrorMessage('forbidden')).toContain('دسترسی');
  });
});
