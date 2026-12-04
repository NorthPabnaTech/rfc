'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';

import { archiveOrderAction } from '@/actions/admin';
import { Icon } from '@components/icon/icon';
import { ConfirmDialog } from '@components/shared';
import { Button } from '@components/ui/button';
import { handleActionResult } from '@lib/action-client';

/** Archives a test order: works like a cancel, but kept apart and final. */
export function ArchiveOrderButton({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [pending, startTransition] = React.useTransition();

  const confirm = () =>
    startTransition(async () => {
      const result = await archiveOrderAction({ orderId });
      if (handleActionResult(result)) {
        setOpen(false);
        router.refresh();
      }
    });

  return (
    <>
      <Button type="button" variant="secondary" size="sm" onClick={() => setOpen(true)}>
        <Icon name="archive" size={14} /> Archive
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        tone="warning"
        icon="archive"
        title="Archive this test order?"
        description="Archiving works like cancelling, but marks the order as a test order. This can't be undone."
        bullets={[
          { icon: 'refresh', text: 'Stock for its items goes back to inventory.' },
          { icon: 'trend', text: 'Its amount is removed from sales, dashboard and analytics.' },
          { icon: 'lock', text: 'Its status can never be changed again.' },
        ]}
        confirmLabel="Archive order"
        loading={pending}
        autoClose={false}
        onConfirm={confirm}
      />
    </>
  );
}
