import { describe, expect, it } from 'vitest';
import {
  canTransitionInvoiceProgress,
  isManualProgressOverrideValid,
  requiresManualProgressOverride,
} from './progress-policy';

describe('invoice progress admin policy', () => {
  it('keeps ordinary progress moving one step forward', () => {
    expect(canTransitionInvoiceProgress(undefined, 'in-progress')).toBe(true);
    expect(canTransitionInvoiceProgress('in-progress', 'packaged-posted')).toBe(true);
    expect(canTransitionInvoiceProgress('packaged-posted', 'order-finished')).toBe(true);
    expect(canTransitionInvoiceProgress('order-finished', 'packaged-posted')).toBe(false);
    expect(canTransitionInvoiceProgress('in-progress', 'order-finished')).toBe(false);
  });

  it('allows a requested manual override to correct a stage in either direction', () => {
    expect(canTransitionInvoiceProgress('order-finished', 'in-progress', true)).toBe(true);
    expect(canTransitionInvoiceProgress('in-progress', 'order-finished', true)).toBe(true);
  });

  it('requires an override for a frozen order or an incomplete packing checklist', () => {
    expect(requiresManualProgressOverride('packaged-posted', 'order-finished', { frozen: true, checklistReady: true })).toBe(true);
    expect(requiresManualProgressOverride('in-progress', 'packaged-posted', { frozen: false, checklistReady: false })).toBe(true);
    expect(requiresManualProgressOverride('in-progress', 'packaged-posted', { frozen: false, checklistReady: true })).toBe(false);
  });

  it('requires an override when starting directly at a later stage', () => {
    expect(requiresManualProgressOverride(undefined, 'packaged-posted', { frozen: false, checklistReady: true })).toBe(true);
  });

  it('requires an override when correcting a previous stage or skipping a stage', () => {
    expect(requiresManualProgressOverride('order-finished', 'packaged-posted', { frozen: false, checklistReady: true })).toBe(true);
    expect(requiresManualProgressOverride('in-progress', 'order-finished', { frozen: false, checklistReady: true })).toBe(true);
    expect(requiresManualProgressOverride('packaged-posted', 'order-finished', { frozen: false, checklistReady: true })).toBe(false);
  });

  it('accepts a manual override only with an operator, a reason, and no carrier source', () => {
    expect(isManualProgressOverrideValid({ requested: true, actor: 'admin-1', reason: 'اصلاح وضعیت' })).toBe(true);
    expect(isManualProgressOverrideValid({ requested: true, actor: '', reason: 'اصلاح وضعیت' })).toBe(false);
    expect(isManualProgressOverrideValid({ requested: true, actor: 'admin-1', reason: 'نه' })).toBe(false);
    expect(isManualProgressOverrideValid({ requested: true, source: 'tapin', actor: 'admin-1', reason: 'اصلاح وضعیت' })).toBe(false);
  });
});
