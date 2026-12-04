'use client';

import * as React from 'react';

import type { BusinessDTO, OrderDTO } from '@/types';
import { Icon } from '@components/icon/icon';
import { Button } from '@components/ui/button';
import { toast } from '@lib/toast';

import { InvoiceDownloadDialog } from './invoice-download-dialog';

export function OrderToolbar({
  order,
  business,
  businesses,
}: {
  order: OrderDTO;
  business?: BusinessDTO | null;
  /** Saved businesses, to fill the invoice details from another one. */
  businesses: BusinessDTO[];
}) {
  const [copied, setCopied] = React.useState(false);
  const [invoiceOpen, setInvoiceOpen] = React.useState(false);

  const copyTrackingLink = async () => {
    const url = `${window.location.origin}/track-order?orderNumber=${encodeURIComponent(
      order.orderNumber,
    )}&phone=${encodeURIComponent(order.customer.phone)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast.success('Tracking link copied');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Could not copy link');
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" variant="secondary" size="sm" onClick={copyTrackingLink}>
        <Icon name={copied ? 'check' : 'link'} size={14} />
        {copied ? 'Copied!' : 'Copy tracking link'}
      </Button>
      <Button type="button" variant="primary" size="sm" onClick={() => setInvoiceOpen(true)}>
        <Icon name="download" size={14} /> Download invoice
      </Button>
      <InvoiceDownloadDialog
        order={order}
        business={business}
        businesses={businesses}
        open={invoiceOpen}
        onOpenChange={setInvoiceOpen}
      />
    </div>
  );
}
