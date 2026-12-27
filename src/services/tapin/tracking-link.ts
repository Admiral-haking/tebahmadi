// Only known Iranian postal barcodes get a link to the public postal portal.
export function postalTrackingUrl(value?: string | null) {
  const code = value?.trim().replace(/[۰-۹٠-٩]/g, c => String(c.charCodeAt(0) - (c >= '۰' ? 0x6f0 : 0x660)));
  return code && /^\d{20,24}$/.test(code) ? 'https://tracking.post.ir/' : null;
}
