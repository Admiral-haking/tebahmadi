import { DateTime } from 'luxon';
import type { EventKind } from './order';

type Policy = {
  digestEvents?: EventKind[];
  digestMinutes?: number;
  quietHours?: { enabled: boolean; start: number; end: number };
};
const urgent = new Set<EventKind>(['payment_failed', 'payment_partial', 'stock_issue', 'processing_error', 'shipment_exception']);
export const isUrgentNotification=(kind:EventKind)=>urgent.has(kind);
export function canCoalesceNotification(a:{kind:EventKind;eventAt:Date;manual?:boolean;digest?:boolean},
  b:{kind:EventKind;eventAt:Date;manual?:boolean;digest?:boolean}) {
  return a.kind!=='created'&&b.kind!=='created'&&!a.manual&&!b.manual&&!a.digest&&!b.digest&&!urgent.has(a.kind)&&!urgent.has(b.kind)&&
    Math.abs(new Date(a.eventAt).getTime()-new Date(b.eventAt).getTime())<=15_000;
}

export function notificationSchedule(kind: EventKind, at: Date, policy: Policy) {
  if (urgent.has(kind)) return { nextAt: at, digest: false };
  const digest = policy.digestEvents?.includes(kind) === true;
  let time = DateTime.fromJSDate(at, { zone: 'Asia/Tehran' });
  if (digest) {
    const interval = Math.max(15, Math.min(1440, policy.digestMinutes ?? 60));
    const midnight = time.startOf('day');
    const elapsed = Math.floor(time.diff(midnight, 'minutes').minutes);
    time = midnight.plus({ minutes: (Math.floor(elapsed / interval) + 1) * interval });
  }
  const quiet = policy.quietHours;
  if (quiet?.enabled && quiet.start !== quiet.end) {
    const hour = time.hour;
    const overnight = quiet.start > quiet.end;
    const inside = overnight ? hour >= quiet.start || hour < quiet.end : hour >= quiet.start && hour < quiet.end;
    if (inside) {
      const nextDay = overnight && hour >= quiet.start;
      time = time.plus({ days: nextDay ? 1 : 0 }).startOf('day').plus({ hours: quiet.end });
    }
  }
  return { nextAt: time.toJSDate(), digest };
}

export function uniqueDestinations<T extends { chatId: string; topicId?: number }>(destinations: T[], indices: number[]) {
  const seen = new Set<string>();
  return indices.filter(index => {
    const dest = destinations[index];
    if (!dest) return false;
    const key = dest.chatId + ':' + (dest.topicId ?? '');
    if (seen.has(key)) return false;
    seen.add(key); return true;
  });
}
