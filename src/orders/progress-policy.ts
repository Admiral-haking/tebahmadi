import { INVOICE_PROGRESS_STATES, type InvoiceProgressState } from './constants/progress';

const normalTransitions: Record<InvoiceProgressState, InvoiceProgressState[]> = {
  'in-progress': ['packaged-posted'],
  'packaged-posted': ['order-finished'],
  'order-finished': [],
};

export function canTransitionInvoiceProgress(
  current: InvoiceProgressState | undefined,
  next: InvoiceProgressState,
  manualOverride = false,
) {
  if (manualOverride) return true;
  if (current === undefined) return true;
  return current === next || normalTransitions[current].includes(next);
}

export function requiresManualProgressOverride(
  current: InvoiceProgressState | undefined,
  next: InvoiceProgressState,
  options: { frozen: boolean; checklistReady: boolean },
) {
  if (options.frozen) return true;
  const currentIndex = current ? INVOICE_PROGRESS_STATES.indexOf(current) : -1;
  const nextIndex = INVOICE_PROGRESS_STATES.indexOf(next);
  if (current !== next && nextIndex !== currentIndex + 1) return true;
  return current === 'in-progress' && next === 'packaged-posted' && !options.checklistReady;
}

export function isManualProgressOverrideValid(input: {
  requested: boolean;
  source?: 'tapin';
  actor?: unknown;
  reason?: unknown;
}) {
  return input.requested && input.source !== 'tapin' &&
    typeof input.actor === 'string' && input.actor.trim().length > 0 &&
    typeof input.reason === 'string' && input.reason.trim().length >= 5 && input.reason.trim().length <= 250;
}
