import { tapinOperationalStatus } from './operational-status';

type Entry = { status: number; changedAt?: Date | string };
const financial = new Set([70, 71, 72]);
const postal = new Set([5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 82, 83, 102]);
const preparation = new Set([-100, -1, 0, 1, 2, 3, 50, 100, 101, 103]);
const rank: Record<number, number> = { 5: 1, 82: 1, 8: 2, 13: 2, 14: 3, 15: 3, 16: 3, 7: 4, 17: 4 };
const returned = new Set([10, 11, 83, 102]);

// A financial event can arrive after a postal event. Compare postal evidence
// separately so a stale preparation response cannot move the parcel back.
export function acceptTapinTransition(current: number, history: readonly Entry[], incoming: number, incomingAt?: Date | null) {
  if (current === incoming) return true;
  const operational = tapinOperationalStatus(current, history);
  if (financial.has(incoming)) {
    const last = [...history].reverse().find(e => financial.has(e.status));
    const lastTime = last?.changedAt ? new Date(last.changedAt).getTime() : NaN;
    return !incomingAt || !Number.isFinite(lastTime) || incomingAt.getTime() >= lastTime;
  }
  if (operational !== null && postal.has(operational) && preparation.has(incoming)) return false;
  const prior = [...history].reverse().find(e => e.status === operational && postal.has(e.status));
  const priorTime = prior?.changedAt ? new Date(prior.changedAt).getTime() : NaN;
  if (postal.has(incoming) && operational !== null && postal.has(operational)) {
    if (incomingAt && Number.isFinite(priorTime) && incomingAt.getTime() < priorTime) return false;
    if (incoming in rank && (rank[incoming] ?? 0) < (rank[operational] ?? 0) && !returned.has(incoming)) return false;
    if ([7,17,11,102].includes(operational) && incoming !== operational && !returned.has(incoming)) return false;
  }
  return true;
}
