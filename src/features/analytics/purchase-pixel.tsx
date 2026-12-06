'use client';

import * as React from 'react';

import { hasTrackedPurchase, rememberTrackedPurchase, trackPixel } from './meta-pixel';

type Props = { orderNumber: string; value: number; currency?: string };

const RETRY_MS = 250;
const GIVE_UP_MS = 15_000;

/**
 * Sends the Pixel `Purchase` event once per order. Renders nothing.
 *
 * - The base code loads after hydration, so this waits for `window.fbq`.
 * - The order number is remembered in localStorage, so a refresh or a return
 *   visit doesn't fire again; it is also the `eventID`, which lets Meta
 *   drop any duplicate that slips through (e.g. another browser).
 */
export function PurchasePixel({ orderNumber, value, currency = 'BDT' }: Props) {
  React.useEffect(() => {
    if (hasTrackedPurchase(orderNumber)) return;

    const started = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;

    const attempt = () => {
      if (hasTrackedPurchase(orderNumber)) return;
      const sent = trackPixel(
        'Purchase',
        { value, currency, content_type: 'product', order_id: orderNumber },
        { eventID: `purchase-${orderNumber}` },
      );
      if (sent) rememberTrackedPurchase(orderNumber);
      else if (Date.now() - started < GIVE_UP_MS) timer = setTimeout(attempt, RETRY_MS);
    };
    attempt();

    return () => clearTimeout(timer);
  }, [orderNumber, value, currency]);

  return null;
}
