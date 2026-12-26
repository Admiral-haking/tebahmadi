type StatusEntry = { status: number };

const FINANCIAL_STATUSES = new Set([70, 71, 72]);
const POSTAL_STATUSES = new Set([5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 82, 83, 102]);

// Financial events can arrive after delivery and do not describe the parcel's location.
export function tapinOperationalStatus(status: number, history: readonly StatusEntry[] = []): number | null {
  if (!FINANCIAL_STATUSES.has(status)) return status;
  for (let index = history.length - 1; index >= 0; index--) {
    if (!FINANCIAL_STATUSES.has(history[index].status)) return history[index].status;
  }
  return null;
}

export function tapinNextAdminStatus(status: number, history: readonly StatusEntry[] = []):
  { status: 1 | 2; title: string } | null {
  // Do not write a preparation state over a financial or postal event.
  if (FINANCIAL_STATUSES.has(status)) return null;
  if (history.some(entry => POSTAL_STATUSES.has(entry.status))) return null;
  if (status === 0 || status === 3) return { status: 1, title: 'آمادهٔ چاپ برچسب' };
  if (status === 1) return { status: 2, title: 'آمادهٔ تحویل به پست' };
  return null;
}

export function canChangeTapinAdminStatus(current: number, history: readonly StatusEntry[], next: number) {
  if (FINANCIAL_STATUSES.has(current) || POSTAL_STATUSES.has(current) ||
      history.some(entry => POSTAL_STATUSES.has(entry.status))) return false;
  if (next === 80) return [0, 1, 3].includes(current);
  if (next === 3) return [0, 1, 3].includes(current);
  return tapinNextAdminStatus(current, history)?.status === next;
}
