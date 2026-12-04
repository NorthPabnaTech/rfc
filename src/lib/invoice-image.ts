import type { BusinessDTO, OrderDTO } from '@/types';
import {
  DEFAULT_BUSINESS_SLUG,
  ORDER_PLATFORM_LABELS,
  PAYMENT_METHOD_LABELS,
} from '@lib/constants';
import { formatNumber, formatStoreDate } from '@lib/utils';

/** The store printed in an invoice header. */
export type StoreIdentity = Pick<BusinessDTO, 'name' | 'address' | 'phone'> & {
  logoUrl?: string;
};

const DEFAULT_STORE: StoreIdentity = {
  name: 'RFC Gadget',
  address: 'Hazipara, Uttor Badda, Dhaka',
  phone: '01330363517',
  // The header band is dark, so use the light RFC mark.
  logoUrl: '/brand/rfc-mark-light.png',
};

/**
 * The store an invoice is issued by: the order's own business (RFC Gadget,
 * Gadget Guardian…), with its name, logo, address and phone. RFC Gadget falls
 * back to its built-in details and mark for anything not filled in.
 */
export function storeFor(business?: BusinessDTO | null): StoreIdentity {
  if (!business) return DEFAULT_STORE;
  const isRfc = business.slug === DEFAULT_BUSINESS_SLUG;
  return {
    name: business.name.trim() || DEFAULT_STORE.name,
    address: business.address?.trim() || (isRfc ? DEFAULT_STORE.address : undefined),
    phone: business.phone?.trim() || (isRfc ? DEFAULT_STORE.phone : undefined),
    logoUrl: business.logo?.url || (isRfc ? DEFAULT_STORE.logoUrl : undefined),
  };
}

/* ─── Layout ────────────────────────────────────────────────────────────────
 * Measured in A4 points (595 × 842); the canvas is drawn at SCALE× for a
 * sharp image. Longer orders make the image taller instead of adding pages.
 * ──────────────────────────────────────────────────────────────────────── */

const PAGE_W = 595;
const MIN_PAGE_H = 842;
const SCALE = 3;
const MARGIN = 42;
const RIGHT_X = PAGE_W - MARGIN;
// System fonts first; the Bangla fonts cover names and addresses in Bangla.
const FONT_FAMILY =
  'Arial, Helvetica, "Noto Sans Bengali", "Hind Siliguri", "Kalpurush", sans-serif';

type Rgb = [number, number, number];
const INK: Rgb = [17, 24, 39];
const MUTED: Rgb = [107, 114, 128];
const WHITE: Rgb = [255, 255, 255];

type TextOpts = {
  size: number;
  weight?: 'normal' | 'bold';
  color?: Rgb;
  align?: 'left' | 'right' | 'center';
};

const tk = (n: number) => `Tk ${formatNumber(n)}`;
const rgb = ([r, g, b]: Rgb) => `rgb(${r}, ${g}, ${b})`;

/** Loads the logo as a bitmap (blob fetch keeps the canvas exportable). */
async function loadLogo(url: string): Promise<ImageBitmap | null> {
  try {
    const res = await fetch(url, { mode: 'cors' });
    if (!res.ok) return null;
    return await createImageBitmap(await res.blob());
  } catch {
    return null;
  }
}

function setFont(ctx: CanvasRenderingContext2D, size: number, weight: 'normal' | 'bold') {
  ctx.font = `${weight === 'bold' ? '700' : '400'} ${size}px ${FONT_FAMILY}`;
}

/** Draws one line of text with its baseline at y (like the old PDF layout). */
function text(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, o: TextOpts) {
  setFont(ctx, o.size, o.weight ?? 'normal');
  ctx.fillStyle = rgb(o.color ?? INK);
  ctx.textAlign = o.align ?? 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(value, x, y);
}

function wrap(
  ctx: CanvasRenderingContext2D,
  value: string,
  maxWidth: number,
  size: number,
  weight: 'normal' | 'bold' = 'normal',
): string[] {
  setFont(ctx, size, weight);
  const words = value.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth || !current) current = candidate;
    else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [value];
}

function line(ctx: CanvasRenderingContext2D, x1: number, y: number, x2: number, color: Rgb) {
  ctx.strokeStyle = rgb(color);
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(x2, y);
  ctx.stroke();
}

/**
 * Draws the whole invoice and returns where the content ends, so the caller
 * can size the canvas: it is run once to measure, then again to draw.
 */
function drawInvoice(
  ctx: CanvasRenderingContext2D,
  order: OrderDTO,
  biz: StoreIdentity,
  logo: ImageBitmap | null,
  pageH: number,
): number {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, PAGE_W, pageH);

  // Header band
  ctx.fillStyle = rgb(INK);
  ctx.fillRect(0, 0, PAGE_W, 88);

  let brandX = MARGIN;
  if (logo) {
    const maxBox = 44;
    const ratio = Math.min(maxBox / logo.width, maxBox / logo.height);
    const w = logo.width * ratio;
    const h = logo.height * ratio;
    ctx.drawImage(logo, MARGIN, 22 + (maxBox - h) / 2, w, h);
    brandX = MARGIN + w + 12;
  }

  text(ctx, biz.name.toUpperCase(), brandX, 40, { size: 20, weight: 'bold', color: WHITE });
  const subParts = [biz.address, biz.phone ? `Phone: ${biz.phone}` : ''].filter(Boolean);
  if (subParts.length) {
    text(ctx, subParts.join('  |  '), brandX, 58, { size: 9.5, color: WHITE });
  }
  text(ctx, 'INVOICE', RIGHT_X, 40, { size: 18, weight: 'bold', color: WHITE, align: 'right' });
  text(ctx, order.invoiceNumber || `INV-${order.orderNumber}`, RIGHT_X, 58, {
    size: 9.5,
    color: WHITE,
    align: 'right',
  });

  // Customer & order details
  let y = 114;
  const colMid = PAGE_W / 2 + 10;
  text(ctx, 'BILLED TO', MARGIN, y, { size: 9, weight: 'bold', color: MUTED });
  text(ctx, 'ORDER DETAILS', colMid, y, { size: 9, weight: 'bold', color: MUTED });

  y += 16;
  text(ctx, order.customer.name, MARGIN, y, { size: 11, weight: 'bold' });
  text(ctx, `Order No: ${order.orderNumber}`, colMid, y, { size: 9.5 });

  y += 15;
  text(ctx, `Phone: ${order.customer.phone}`, MARGIN, y, { size: 9.5 });
  text(ctx, `Date: ${formatStoreDate(order.createdAt, 'DD MMM YYYY')}`, colMid, y, { size: 9.5 });

  y += 15;
  if (order.customer.email) {
    text(ctx, `Email: ${order.customer.email}`, MARGIN, y, { size: 9.5 });
  }
  text(ctx, `Source: ${ORDER_PLATFORM_LABELS[order.platform]}`, colMid, y, { size: 9.5 });

  y += 15;
  const fullAddress = [
    order.shippingAddress.addressLine,
    order.shippingAddress.area,
    order.shippingAddress.city,
  ]
    .filter(Boolean)
    .join(', ');
  const addrLines = wrap(ctx, fullAddress, colMid - MARGIN - 24, 9.5);
  addrLines.forEach((l, i) => text(ctx, l, MARGIN, y + i * 13, { size: 9.5 }));
  text(
    ctx,
    `Payment: ${PAYMENT_METHOD_LABELS[order.paymentMethod]} (${order.paymentStatus.toUpperCase()})`,
    colMid,
    y,
    { size: 9.5 },
  );

  y += Math.max(addrLines.length * 13, 18) + 22;

  // Items table header
  ctx.fillStyle = 'rgb(243, 244, 246)';
  ctx.fillRect(MARGIN, y, PAGE_W - MARGIN * 2, 24);
  const head: TextOpts = { size: 9, weight: 'bold', color: [55, 65, 81] };
  text(ctx, 'ITEM', MARGIN + 8, y + 15, head);
  text(ctx, 'QTY', RIGHT_X - 170, y + 15, { ...head, align: 'right' });
  text(ctx, 'UNIT PRICE', RIGHT_X - 90, y + 15, { ...head, align: 'right' });
  text(ctx, 'TOTAL', RIGHT_X - 8, y + 15, { ...head, align: 'right' });

  y += 40;
  for (const item of order.items) {
    const variantStr = Object.entries(item.variant ?? {})
      .map(([k, v]) => `${k}: ${v}`)
      .join(', ');
    const titleLines = wrap(
      ctx,
      item.sku ? `${item.name} (${item.sku})` : item.name,
      RIGHT_X - MARGIN - 210,
      9.5,
    );
    titleLines.forEach((l, i) => text(ctx, l, MARGIN + 8, y + i * 13, { size: 9.5 }));
    text(ctx, String(item.quantity), RIGHT_X - 170, y, { size: 9.5, align: 'right' });
    text(ctx, tk(item.unitPrice), RIGHT_X - 90, y, { size: 9.5, align: 'right' });
    text(ctx, tk(item.lineTotal), RIGHT_X - 8, y, { size: 9.5, align: 'right' });

    let rowH = titleLines.length * 13;
    if (variantStr) {
      text(ctx, variantStr, MARGIN + 8, y + rowH, { size: 8.5, color: MUTED });
      rowH += 13;
    }
    y += rowH + 8;
    line(ctx, MARGIN, y - 4, RIGHT_X, [229, 231, 235]);
    y += 10;
  }

  // Totals
  y += 10;
  const totalsX = RIGHT_X - 200;
  const totalRow = (label: string, val: string, bold = false, color: Rgb = INK) => {
    const o: TextOpts = { size: bold ? 11 : 9.5, weight: bold ? 'bold' : 'normal', color };
    text(ctx, label, totalsX, y, o);
    text(ctx, val, RIGHT_X - 8, y, { ...o, align: 'right' });
    y += bold ? 22 : 16;
  };
  totalRow('Subtotal', tk(order.subtotal));
  totalRow('Delivery Charge', tk(order.shippingFee));
  if (order.discount > 0) totalRow('Discount', `-${tk(order.discount)}`);
  y += 4;
  line(ctx, totalsX, y, RIGHT_X, INK);
  y += 18;
  totalRow('Total Payable', tk(order.total), true);
  if (order.refundedAmount && order.refundedAmount > 0) {
    totalRow('Refunded', `-${tk(order.refundedAmount)}`, false, [185, 28, 28]);
  }

  // Footer, pinned near the bottom edge
  text(ctx, `Thank you for shopping with ${biz.name}!`, PAGE_W / 2, pageH - 42, {
    size: 8.5,
    color: MUTED,
    align: 'center',
  });
  return y;
}

/**
 * Generates the invoice for an order and downloads it as a PNG image.
 * Used on the admin Order Details page and the customer's order page.
 */
export async function downloadOrderInvoice(
  order: OrderDTO,
  /** The order's business, or explicit store details edited before download. */
  store?: BusinessDTO | StoreIdentity | null,
): Promise<void> {
  const biz: StoreIdentity =
    store && 'slug' in store ? storeFor(store) : { ...DEFAULT_STORE, ...(store ?? {}) };
  const logo = biz.logoUrl ? await loadLogo(biz.logoUrl) : null;
  // Make sure web fonts (e.g. a Bangla font) are ready before measuring text.
  await document.fonts?.ready;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not create the invoice image.');

  // Pass 1: measure on a tall scratch canvas; pass 2: draw at the final size.
  canvas.width = PAGE_W;
  canvas.height = MIN_PAGE_H * 4;
  const contentEnd = drawInvoice(ctx, order, biz, logo, canvas.height);
  const pageH = Math.max(MIN_PAGE_H, Math.ceil(contentEnd + 80));

  canvas.width = PAGE_W * SCALE;
  canvas.height = pageH * SCALE;
  ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
  drawInvoice(ctx, order, biz, logo, pageH);
  logo?.close();

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Could not create the invoice image.');
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${order.invoiceNumber || `INV-${order.orderNumber}`}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
