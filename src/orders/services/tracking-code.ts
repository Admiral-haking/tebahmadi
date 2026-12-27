// Carriers may use numeric or alphanumeric identifiers. Postal links use a
// stricter check separately and are never constructed from arbitrary input.
export function normalizeTrackingCode(value?: string | null): string | undefined {
  if (typeof value !== 'string') return undefined;
  const code = value.trim().replace(/[۰-۹٠-٩]/g, c =>
    String(c.charCodeAt(0) - (c >= '۰' ? 0x6f0 : 0x660)));
  return /^[a-zA-Z0-9-]{4,80}$/.test(code) ? code : undefined;
}
