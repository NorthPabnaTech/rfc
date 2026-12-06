'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'nextjs-toploader/app';
import { useWatch } from 'react-hook-form';

import { placeOrderAction } from '@/actions/checkout';
import { LocationFields } from '@/features/address/location-fields';
import { LineOptions } from '@/features/cart/line-options';
import { useCartQuote } from '@/features/cart/use-cart-quote';
import { Taka } from '@/features/products/price';
import { ProductImage } from '@/features/products/product-image';
import { useCart } from '@/stores/cart-store';
import type { AddressDTO } from '@/types';
import { Form, FormCheckbox, FormInput, FormItem, FormTextarea } from '@components/form';
import { Icon } from '@components/icon/icon';
import { Spinner } from '@components/shared';
import { Button } from '@components/ui/button';
import { Input } from '@components/ui/input';
import { useHydrated } from '@hooks/use-hydrated';
import { handleActionResult } from '@lib/action-client';
import {
  DELIVERY_DISCOUNT_TYPES,
  SHIPPING_ZONE_LABELS,
  SHIPPING_ZONES,
  type ShippingZone,
} from '@lib/constants';
import { saveRecentOrder } from '@lib/recent-order';
import { toast } from '@lib/toast';
import { cn } from '@lib/utils';
import { checkLocation } from '@lib/validators/common';
import { checkoutFields, type CheckoutInput } from '@lib/validators/order';

// The cart lines live in the cart store, not in the form; they are attached on
// submit and the server validates the full payload.
const formSchema = checkoutFields.omit({ items: true }).superRefine(checkLocation);
type FormValues = Omit<CheckoutInput, 'items'>;

type Props = {
  user: { name: string; email?: string; phone?: string } | null;
  addresses: AddressDTO[];
  fees: Record<ShippingZone, number>;
  className?: string;
};

function fromAddress(a: AddressDTO) {
  return {
    fullName: a.fullName,
    phone: a.phone,
    addressLine: a.addressLine,
    division: a.division ?? '',
    city: a.city,
    area: a.area ?? '',
    zone: a.zone,
  };
}

export function CheckoutForm({ user, addresses, fees, className }: Props) {
  const router = useRouter();
  const hydrated = useHydrated();
  const items = useCart((s) => s.items);
  const clear = useCart((s) => s.clear);
  const setVariant = useCart((s) => s.setVariant);
  const defaultAddress = addresses.find((a) => a.isDefault) ?? addresses[0];
  const [addressId, setAddressId] = React.useState<string | 'new'>(defaultAddress?.id ?? 'new');
  const [placed, setPlaced] = React.useState(false);
  const [couponInput, setCouponInput] = React.useState('');
  const [appliedCoupon, setAppliedCoupon] = React.useState('');
  const [couponAction, setCouponAction] = React.useState<'apply' | 'remove' | null>(null);

  const form = Form.useForm<FormValues>({
    schema: formSchema,
    defaultValues: {
      ...(defaultAddress
        ? fromAddress(defaultAddress)
        : {
            fullName: user?.name ?? '',
            phone: user?.phone ?? '',
            addressLine: '',
            division: '',
            city: '',
            area: '',
            zone: 'outside_dhaka',
          }),
      email: user?.email ?? '',
      paymentMethod: 'cod',
      customerNote: '',
      saveAddress: !!user && addresses.length === 0,
    },
  });
  const division = useWatch({ control: form.control, name: 'division' });
  const city = useWatch({ control: form.control, name: 'city' });
  const hasLocation = Boolean(division && city);
  const zone = useWatch({ control: form.control, name: 'zone' }) as ShippingZone | undefined;
  const paymentMethod = useWatch({ control: form.control, name: 'paymentMethod' }) ?? 'cod';
  const clearCouponAction = React.useCallback(() => setCouponAction(null), []);
  const { quote, loading } = useCartQuote(
    items,
    hasLocation ? zone : undefined,
    hydrated,
    appliedCoupon,
    clearCouponAction,
  );
  const { isSubmitting } = form.formState;
  const issues = quote?.lines.filter((l) => !l.available) ?? [];

  const pickAddress = (id: string | 'new') => {
    setAddressId(id);
    const a = addresses.find((x) => x.id === id);
    form.reset({
      ...form.getValues(),
      ...(a
        ? fromAddress(a)
        : {
            fullName: user?.name ?? '',
            phone: user?.phone ?? '',
            addressLine: '',
            division: '',
            city: '',
            area: '',
          }),
      saveAddress: !a,
    });
  };

  if (hydrated && items.length === 0 && !placed) {
    return (
      <div
        className={cn(
          'bg-cream flex flex-col items-center rounded-3xl px-6 py-20 text-center',
          className,
        )}
      >
        <h2 className="font-display text-ink text-2xl">Your cart is empty</h2>
        <Button variant="noir" size="xl" asChild className="mt-6">
          <Link href="/products">Browse products</Link>
        </Button>
      </div>
    );
  }

  return (
    <Form
      form={form}
      className={cn('grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_400px]', className)}
      onFinish={async (values) => {
        const res = await placeOrderAction({
          ...values,
          couponCode: appliedCoupon || undefined,
          items: items.map((i) => ({
            productId: i.productId,
            quantity: i.quantity,
            variant: i.variant,
          })),
        });
        if (handleActionResult(res, form, { successToast: false })) {
          saveRecentOrder(res.data.orderNumber, values.phone);
          if (values.paymentMethod === 'paymently') {
            try {
              const payRes = await fetch('/api/payments/paymently/create', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  orderId: res.data.orderId,
                  paymentToken: res.data.paymentToken,
                }),
              });
              const payJson = (await payRes.json()) as {
                ok?: boolean;
                paymentUrl?: string;
                error?: string;
              };
              if (payRes.ok && payJson.ok && payJson.paymentUrl) {
                setPlaced(true);
                clear();
                window.location.assign(payJson.paymentUrl);
                return;
              }
              toast.error('Online payment could not be started', {
                description: payJson.error || 'You can retry payment from your order page.',
              });
            } catch {
              toast.error('Unable to reach payment gateway', {
                description: 'Your order was saved — you can retry payment now.',
              });
            }
            setPlaced(true);
            clear();
            router.push(`/order-success/${res.data.orderNumber}?gateway=paymently&error=1`);
            return;
          }

          setPlaced(true);
          clear();
          router.push(`/order-success/${res.data.orderNumber}`);
        }
      }}
    >
      <div className="space-y-8">
        {!user && (
          <div className="bg-cream flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-4 text-sm">
            <span className="text-ink">
              Have an account? Sign in to track orders and save addresses.
            </span>
            <a
              href="/api/auth/google?next=/checkout"
              className="text-ink font-semibold underline underline-offset-2"
            >
              Sign in
            </a>
          </div>
        )}

        <Step n={1} title="Delivery address">
          {addresses.length > 0 && (
            <div className="mb-5 grid gap-3 sm:grid-cols-2">
              {addresses.map((a) => (
                <AddressChoice
                  key={a.id}
                  active={addressId === a.id}
                  onClick={() => pickAddress(a.id)}
                >
                  <p className="text-ink font-semibold">
                    {a.label}{' '}
                    {a.isDefault && <span className="text-accent text-xs">· Default</span>}
                  </p>
                  <p className="text-muted mt-1 text-[13px] leading-snug">
                    {a.fullName}, {a.phone}
                    <br />
                    {a.addressLine}, {a.area ? `${a.area}, ` : ''}
                    {a.city}
                  </p>
                </AddressChoice>
              ))}
              <AddressChoice active={addressId === 'new'} onClick={() => pickAddress('new')}>
                <p className="text-ink flex items-center gap-2 font-semibold">
                  <Icon name="plus" size={15} /> New address
                </p>
              </AddressChoice>
            </div>
          )}
          <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
            <FormInput
              name="fullName"
              label="Full name"
              placeholder="Receiver's name"
              required
              autoComplete="name"
            />
            <FormInput
              name="phone"
              label="Mobile number"
              required
              placeholder="01XXXXXXXXX"
              inputMode="tel"
              autoComplete="tel"
            />
            <FormInput
              name="email"
              label="Email (optional)"
              type="email"
              placeholder="you@example.com"
              autoComplete="email"
            />
            <LocationFields />
            <FormInput
              name="addressLine"
              label="Address"
              required
              placeholder="House, road, block / village"
              autoComplete="street-address"
              className="sm:col-span-2"
            />
          </div>
          {user && addressId === 'new' && (
            <div className="mt-4">
              <FormCheckbox name="saveAddress" label="Save this address to my account" />
            </div>
          )}
        </Step>

        <Step n={2} title="Delivery area">
          <FormItem name="zone" hint="Selected automatically from your district and area.">
            {(field) => (
              <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-readonly>
                {SHIPPING_ZONES.map((z) => (
                  <AddressChoice
                    key={z}
                    active={field.value === z}
                    disabled={field.value !== z}
                    role="radio"
                  >
                    <div className="flex items-center justify-between">
                      <p className="text-ink font-semibold">{SHIPPING_ZONE_LABELS[z]}</p>
                      <Taka amount={fees[z]} className="text-ink font-bold" />
                    </div>
                    <p className="text-muted mt-1 text-[13px]">
                      {z === 'inside_dhaka' ? 'Usually 1–3 days' : 'Usually 3–5 days'}
                    </p>
                  </AddressChoice>
                ))}
              </div>
            )}
          </FormItem>
        </Step>

        <Step n={3} title="Payment">
          <FormItem name="paymentMethod">
            {(field) => (
              <div className="grid gap-3" role="radiogroup" aria-label="Payment method">
                {/* Pay Online temporarily hidden */}
                <AddressChoice
                  active={field.value === 'cod'}
                  onClick={() => field.onChange('cod')}
                  role="radio"
                >
                  <div className="flex items-center gap-3">
                    <span className="bg-noir text-brand-300 grid size-10 shrink-0 place-items-center rounded-full">
                      <Icon name="money" size={18} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-ink font-semibold">Cash on Delivery</p>
                      <p className="text-muted text-xs">Pay in cash when you receive your order</p>
                    </div>
                  </div>
                </AddressChoice>
              </div>
            )}
          </FormItem>
          <FormTextarea
            name="customerNote"
            label="Order note (optional)"
            placeholder="Anything we should know about your order or delivery?"
            rows={3}
            className="mt-5"
          />
        </Step>
      </div>

      <aside className="bg-cream h-fit rounded-3xl p-6 lg:sticky lg:top-[150px]">
        <h2 className="font-display text-ink text-xl font-medium">Your order</h2>
        <ul className="divide-line mt-4 max-h-80 divide-y overflow-y-auto">
          {(hydrated ? items : []).map((item, idx) => {
            const line = quote?.lines[idx];
            return (
              <li key={item.key} className="flex gap-3 py-3">
                <span className="bg-panel relative size-14 shrink-0 overflow-hidden rounded-xl">
                  <ProductImage src={item.image?.url} alt={item.name} fill sizes="56px" />
                  <span className="bg-noir absolute -top-0 -right-0 grid size-5 place-items-center rounded-bl-lg text-[10px] font-bold text-white">
                    {item.quantity}
                  </span>
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-ink line-clamp-2 text-[13px] font-semibold">{item.name}</p>
                  <p className="text-muted mt-0.5 text-xs">
                    <Taka amount={line?.unitPrice ?? item.price} /> × {item.quantity}
                  </p>
                  {Object.keys(item.variant).length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {Object.entries(item.variant).map(([k, v]) => (
                        <span
                          key={k}
                          className="bg-surface text-muted inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11.5px]"
                        >
                          <span>{k}:</span>
                          <span className="text-ink font-medium">{v}</span>
                        </span>
                      ))}
                    </div>
                  )}
                  {line && (
                    <LineOptions
                      className="mt-1.5"
                      options={line.options}
                      value={item.variant}
                      onChange={(v) => setVariant(item.key, v)}
                    />
                  )}
                  {line && !line.available && (
                    <p className="text-xs text-[var(--status-danger-fg)]">{line.issue}</p>
                  )}
                </div>
                <Taka
                  amount={line?.lineTotal ?? item.price * item.quantity}
                  className="text-ink text-sm font-semibold"
                />
              </li>
            );
          })}
        </ul>
        <div className="border-line mt-3 border-t pt-3">
          <div className="flex items-center gap-2">
            <Input
              value={couponInput}
              onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
              placeholder="Coupon code"
              aria-label="Coupon code"
              className="h-10 bg-white text-xs uppercase"
            />
            {(appliedCoupon && appliedCoupon === couponInput.trim().toUpperCase()) ||
            (couponAction === 'remove' && loading) ? (
              <Button
                type="button"
                variant="danger"
                className="h-10 shrink-0 px-4"
                disabled={loading}
                onClick={() => {
                  setCouponAction('remove');
                  setAppliedCoupon('');
                  setCouponInput('');
                }}
              >
                {couponAction === 'remove' && loading ? (
                  <>
                    <Spinner size="sm" /> Removing…
                  </>
                ) : (
                  'Remove'
                )}
              </Button>
            ) : (
              <Button
                type="button"
                variant="primary"
                className="h-10 shrink-0 px-4"
                disabled={!couponInput.trim() || loading}
                onClick={() => {
                  setCouponAction('apply');
                  setAppliedCoupon(couponInput.trim().toUpperCase());
                }}
              >
                {couponAction === 'apply' && loading ? (
                  <>
                    <Spinner size="sm" /> Applying…
                  </>
                ) : (
                  'Apply'
                )}
              </Button>
            )}
          </div>
          {quote?.couponError && (
            <p className="mt-1.5 text-xs text-[var(--status-danger-fg)]">{quote.couponError}</p>
          )}
          {/* A delivery offer means nothing until the district sets the charge. */}
          {quote?.appliedCampaign &&
            (hasLocation ||
              !DELIVERY_DISCOUNT_TYPES.includes(quote.appliedCampaign.discountType)) && (
              <p className="mt-1.5 flex items-center gap-1 text-xs font-medium text-[var(--status-ok-fg)]">
                <Icon name="coupon" size={13} />
                <span>
                  {quote.appliedCampaign.title}
                  {quote.appliedCampaign.couponCode
                    ? ` (${quote.appliedCampaign.couponCode})`
                    : ''}{' '}
                  applied
                </span>
              </p>
            )}
        </div>
        <dl className="border-line mt-3 space-y-2.5 border-t pt-4 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted">Subtotal</dt>
            <dd className="text-ink font-medium">
              {quote ? <Taka amount={quote.subtotal} /> : '—'}
            </dd>
          </div>
          {quote && quote.discount > 0 && (
            <div className="flex justify-between text-[var(--status-ok-fg)]">
              <dt>
                Discount
                {quote.appliedCampaign?.discountType === 'percentage'
                  ? ` (${quote.appliedCampaign.discountValue}%)`
                  : ''}
              </dt>
              <dd className="font-semibold">
                -<Taka amount={quote.discount} />
              </dd>
            </div>
          )}
          <div className="flex justify-between">
            <dt className="text-muted">Delivery</dt>
            <dd className="text-ink font-medium">
              {(() => {
                if (!quote || !hasLocation) return '-';
                const baseFee = fees[zone ?? 'outside_dhaka'];
                const discounted = quote.shippingFee < baseFee;
                return (
                  <span className="inline-flex items-center gap-1.5">
                    {discounted && (
                      <Taka amount={baseFee} className="text-muted text-xs line-through" />
                    )}
                    {quote.shippingFee === 0 ? (
                      <span className="font-semibold text-[var(--status-ok-fg)]">Free</span>
                    ) : (
                      <Taka
                        amount={quote.shippingFee}
                        className={
                          discounted ? 'font-semibold text-[var(--status-ok-fg)]' : undefined
                        }
                      />
                    )}
                  </span>
                );
              })()}
            </dd>
          </div>
          <div className="border-line flex justify-between border-t pt-3">
            <dt className="text-ink font-semibold">
              {paymentMethod === 'paymently' ? 'Total (pay online)' : 'Total (pay on delivery)'}
            </dt>
            <dd className="text-ink text-xl font-bold">
              {quote ? <Taka amount={quote.total} /> : '—'}
            </dd>
          </div>
        </dl>
        <Button
          type="submit"
          variant={paymentMethod === 'paymently' ? 'primary' : 'noir'}
          size="xl"
          className="mt-6 w-full"
          disabled={isSubmitting || loading || !quote || issues.length > 0}
        >
          {isSubmitting
            ? paymentMethod === 'paymently'
              ? 'Redirecting to payment…'
              : 'Placing order…'
            : paymentMethod === 'paymently'
              ? 'Pay Now'
              : 'Place order'}
        </Button>
        {issues.length > 0 && (
          <p className="mt-3 text-center text-xs text-[var(--status-danger-fg)]">
            Some items are unavailable —{' '}
            <Link href="/cart" className="underline">
              update your cart
            </Link>
            .
          </p>
        )}
        <p className="text-muted mt-4 text-center text-xs">
          By placing your order you agree to our{' '}
          <Link href="/return-policy" className="underline">
            return policy
          </Link>
          .
        </p>
      </aside>
    </Form>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="text-ink mb-4 flex items-center gap-3 text-lg font-semibold">
        <span className="bg-noir grid size-8 place-items-center rounded-full text-sm text-white">
          {n}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

function AddressChoice({
  active,
  onClick,
  disabled,
  children,
  role = 'radio',
}: {
  active: boolean;
  onClick?: () => void;
  /** Display-only choice (e.g. the delivery zone, which follows the address). */
  disabled?: boolean;
  children: React.ReactNode;
  role?: string;
}) {
  return (
    <button
      type="button"
      role={role}
      aria-checked={active}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'rounded-2xl border-2 bg-white px-4 py-3.5 text-left transition',
        active ? 'border-noir shadow-pop' : 'border-line hover:border-line-2',
        disabled && 'pointer-events-none opacity-50',
        !onClick && 'cursor-default',
      )}
    >
      {children}
    </button>
  );
}
