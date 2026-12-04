'use client';

import type { BusinessDTO, OrderDTO } from '@/types';
import { Icon } from '@components/icon/icon';
import { Button } from '@components/ui/button';
import { downloadOrderInvoice } from '@lib/invoice-image';

export function DownloadInvoiceButton({
  order,
  business,
}: {
  order: OrderDTO;
  business?: BusinessDTO;
}) {
  return (
    <Button
      type="button"
      variant="primary"
      size="sm"
      onClick={() => {
        void downloadOrderInvoice(order, business);
      }}
    >
      <Icon name="download" size={14} /> Download invoice
    </Button>
  );
}
