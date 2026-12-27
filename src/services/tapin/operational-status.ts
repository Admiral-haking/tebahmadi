type StatusEntry = { status: number };

import { TAPIN_STATUS_LABELS } from './statuses';

const FINANCIAL_STATUSES = new Set([70, 71, 72]);
const POSTAL_STATUSES = new Set([5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 82, 83, 102]);

const PREPARATION_OR_PENDING = new Set([-100, -1, 0, 1, 2, 3, 100, 101, 103]);

// Financial and pending events do not establish the parcel's location. Keep
// a previously confirmed postal event visible if a later report is pending.
export function tapinOperationalStatus(status: number, history: readonly StatusEntry[] = []): number | null {
  // An unknown provider code is evidence for review, never a parcel location.
  if (status === 74 || !Object.hasOwn(TAPIN_STATUS_LABELS, status)) {
    for (let index = history.length - 1; index >= 0; index--) {
      if (POSTAL_STATUSES.has(history[index].status)) return history[index].status;
    }
    for (let index = history.length - 1; index >= 0; index--) {
      const prior = history[index].status;
      if (prior !== 74 && Object.hasOwn(TAPIN_STATUS_LABELS, prior) && !FINANCIAL_STATUSES.has(prior)) return prior;
    }
    return null;
  }
  if (!FINANCIAL_STATUSES.has(status) && !PREPARATION_OR_PENDING.has(status)) return status;
  for (let index = history.length - 1; index >= 0; index--) {
    if (POSTAL_STATUSES.has(history[index].status)) return history[index].status;
  }
  if (!FINANCIAL_STATUSES.has(status)) return status;
  for (let index = history.length - 1; index >= 0; index--) {
    if (!FINANCIAL_STATUSES.has(history[index].status) && history[index].status !== 74 &&
        Object.hasOwn(TAPIN_STATUS_LABELS, history[index].status)) return history[index].status;
  }
  return null;
}

export function tapinNextAdminStatus(status: number, history: readonly StatusEntry[] = []):
  { status: 1 | 2; title: string } | null {
  // A financial event alone cannot establish a preparation stage. A recorded
  // preparation event can still identify the next allowed operator action.
  if (history.some(entry => POSTAL_STATUSES.has(entry.status))) return null;
  const operational=FINANCIAL_STATUSES.has(status)?tapinOperationalStatus(status,history):status;
  if (operational === 0 || operational === 3) return { status: 1, title: 'آمادهٔ چاپ برچسب' };
  if (operational === 1) return { status: 2, title: 'آمادهٔ تحویل به پست' };
  return null;
}

export function canChangeTapinAdminStatus(current: number, history: readonly StatusEntry[], next: number) {
  if (POSTAL_STATUSES.has(current) ||
      history.some(entry => POSTAL_STATUSES.has(entry.status))) return false;
  if(FINANCIAL_STATUSES.has(current))
    return (next===1||next===2)&&tapinNextAdminStatus(current,history)?.status===next;
  if (next === 80) return [0, 1, 3].includes(current);
  if (next === 3) return [0, 1, 3].includes(current);
  return tapinNextAdminStatus(current, history)?.status === next;
}
