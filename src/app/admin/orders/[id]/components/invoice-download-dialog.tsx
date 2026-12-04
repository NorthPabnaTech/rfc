'use client';

import { ImageUploader } from '@/features/uploads/image-uploader';
import type { BusinessDTO, ImageDTO, OrderDTO } from '@/types';
import { Form, FormInput, FormItem } from '@components/form';
import { Icon } from '@components/icon/icon';
import { Button } from '@components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@components/ui/dialog';
import { Select } from '@components/ui/select';
import { downloadOrderInvoicePdf, storeFor } from '@lib/invoice-pdf';
import { type InvoiceStoreInput, invoiceStoreSchema } from '@lib/validators/management';

/** Form values for one business: its saved invoice details (with RFC fallbacks). */
function valuesFor(business: BusinessDTO | null | undefined): InvoiceStoreInput {
  const store = storeFor(business);
  return {
    business: business?.slug ?? '',
    name: store.name,
    address: store.address ?? '',
    phone: store.phone ?? '',
    // The built-in RFC mark is a plain URL, not an uploaded Cloudinary image.
    logo: store.logoUrl ? (business?.logo ?? { type: 'external', url: store.logoUrl }) : null,
  };
}

/**
 * Download the invoice after reviewing — and, for this one download, changing —
 * the business name, logo, address and phone printed on it. Nothing is saved.
 */
export function InvoiceDownloadDialog({
  order,
  business,
  businesses,
  open,
  onOpenChange,
}: {
  order: OrderDTO;
  business?: BusinessDTO | null;
  businesses: BusinessDTO[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const form = Form.useForm<InvoiceStoreInput>({
    schema: invoiceStoreSchema,
    defaultValues: valuesFor(business),
  });
  const { isSubmitting } = form.formState;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // Every time it opens, start from the order's own business again.
        if (next) form.reset(valuesFor(business));
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-xl">
        <Form
          form={form}
          onFinish={async (values) => {
            await downloadOrderInvoicePdf(order, {
              name: values.name,
              address: values.address || undefined,
              phone: values.phone || undefined,
              logoUrl: values.logo?.url || undefined,
            });
            onOpenChange(false);
          }}
        >
          <DialogHeader>
            <DialogTitle>Download invoice</DialogTitle>
            <DialogDescription>
              Check the business details for {order.invoiceNumber}. Changes apply to this download
              only.
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
            {businesses.length > 1 && (
              <FormItem
                name="business"
                label="Use details from"
                hint="Fills in the fields below from a saved business."
                className="sm:col-span-2"
              >
                {(field) => (
                  <Select
                    aria-label="Use details from"
                    value={field.value as string}
                    onValueChange={(slug) => {
                      const picked = businesses.find((b) => b.slug === slug);
                      form.reset(valuesFor(picked));
                    }}
                    items={businesses.map((b) => ({ value: b.slug, label: b.name }))}
                  />
                )}
              </FormItem>
            )}
            <FormInput name="name" label="Business name" required className="sm:col-span-2" />
            <FormInput name="phone" label="Phone" placeholder="01XXXXXXXXX" />
            <FormInput name="address" label="Address" />
            <FormItem
              name="logo"
              label="Logo"
              hint="The invoice header is dark, so a white or light logo shows best."
              className="sm:col-span-2"
            >
              {(field) => (
                <ImageUploader
                  purpose="categories"
                  nameHint={form.watch('name')}
                  max={1}
                  value={field.value ? [field.value as ImageDTO] : []}
                  onChange={(imgs) => field.onChange(imgs[0] ?? null)}
                />
              )}
            </FormItem>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={isSubmitting}>
              <Icon name="download" size={14} /> Download invoice
            </Button>
          </DialogFooter>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
