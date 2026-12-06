/**
 * Meta (Facebook) Pixel helpers. The base code is injected by `<MetaPixel />`
 * in the root layout; these helpers are safe to call during SSR (no-ops) and
 * before the base code has run (they report `false`).
 */

/** Pixel id. Override per environment with NEXT_PUBLIC_META_PIXEL_ID; empty disables it. */
export const META_PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID ?? '2065137340772546';

type Fbq = ((...args: unknown[]) => void) & { callMethod?: unknown; queue?: unknown[] };

declare global {
  interface Window {
    fbq?: Fbq;
    _fbq?: Fbq;
  }
}

/** Send a standard Pixel event. Returns false when the Pixel isn't available yet. */
export function trackPixel(
  event: string,
  params?: Record<string, unknown>,
  options?: { eventID?: string },
): boolean {
  if (typeof window === 'undefined' || typeof window.fbq !== 'function') return false;
  if (options) window.fbq('track', event, params ?? {}, options);
  else if (params) window.fbq('track', event, params);
  else window.fbq('track', event);
  return true;
}

const PURCHASE_STORAGE_KEY = 'rfc_pixel_purchases';
const MAX_REMEMBERED_PURCHASES = 50;

function readTrackedPurchases(): string[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(PURCHASE_STORAGE_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

export function hasTrackedPurchase(orderNumber: string): boolean {
  return readTrackedPurchases().includes(orderNumber);
}

export function rememberTrackedPurchase(orderNumber: string): void {
  try {
    const next = [...readTrackedPurchases().filter((n) => n !== orderNumber), orderNumber];
    window.localStorage.setItem(
      PURCHASE_STORAGE_KEY,
      JSON.stringify(next.slice(-MAX_REMEMBERED_PURCHASES)),
    );
  } catch {
    // Storage blocked (private mode etc.): the eventID still lets Meta dedupe.
  }
}
