import { DateTime } from 'luxon';

// Tapin may return a local timestamp without an offset. Interpret it in Tehran.
export function parseTapinStatusTime(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value : null;
  const text = value.trim();
  const parsed = DateTime.fromISO(text, { zone: 'Asia/Tehran', setZone: true });
  return parsed.isValid ? parsed.toJSDate() : null;
}
