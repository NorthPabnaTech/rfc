import Script from 'next/script';

import { SITE } from '@/config/site';
import { AIALAP_WIDGET_KEY, AIALAP_WIDGET_PATH } from '@lib/constants';
import { serverEnv } from '@lib/env';

/**
 * Aialap AI live chat — the widget script renders its own floating button
 * (bottom-right) and answers visitors from the synced product catalog.
 */
export function AialapWidget() {
  if (!serverEnv.AI_ALAP_URL) return null;
  return (
    <Script
      id="aialap-widget"
      src={`${serverEnv.AI_ALAP_URL}${AIALAP_WIDGET_PATH}`}
      data-key={AIALAP_WIDGET_KEY}
      data-title={SITE.name}
      strategy="lazyOnload"
    />
  );
}
