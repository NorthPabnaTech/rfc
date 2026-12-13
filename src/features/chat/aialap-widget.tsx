import Script from 'next/script';

import { SITE } from '@/config/site';
import { AIALAP_WIDGET_KEY, AIALAP_WIDGET_SRC } from '@lib/constants';

/**
 * Aialap AI live chat — the widget script renders its own floating button
 * (bottom-right) and answers visitors from the synced product catalog.
 */
export function AialapWidget() {
  return (
    <Script
      id="aialap-widget"
      src={AIALAP_WIDGET_SRC}
      data-key={AIALAP_WIDGET_KEY}
      data-title={SITE.name}
      strategy="lazyOnload"
    />
  );
}
