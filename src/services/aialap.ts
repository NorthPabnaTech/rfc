import 'server-only';

import { after } from 'next/server';

import { SITE } from '@/config/site';
import { connectDB, ProductModel } from '@/database';
import { AIALAP_BATCH_LIMIT, AIALAP_SYNC_PATH, DEFAULT_BUSINESS_SLUG } from '@lib/constants';
import { serverEnv } from '@lib/env';

/**
 * Pushes the storefront catalog to Aialap (the AI chat on the website and
 * social inboxes) so the bot can answer price / stock / product questions.
 *
 * Every product is upserted by `externalId` (our product id). Products that
 * are not publicly sellable (draft, private, non-storefront business, or
 * deleted) are sent with `isActive: false` so the bot stops offering them.
 * All helpers log and swallow errors — a sync failure never breaks a save.
 */

type AialapProduct = {
  externalId: string;
  title: string;
  price: number;
  stock?: number;
  category?: string;
  description?: string;
  variants?: string;
  imageUrls?: string[];
  isActive: boolean;
};

const LEAN_FIELDS =
  'name slug shortDescription description price effectivePrice stockStatus stockQuantity trackInventory images variations category status visibility business';

type LeanProduct = {
  _id: unknown;
  name: string;
  slug: string;
  shortDescription?: string;
  description?: string;
  effectivePrice: number;
  stockStatus: string;
  stockQuantity: number;
  trackInventory: boolean;
  images: { url: string }[];
  variations: { name: string; values: string[]; disabledValues?: string[] }[];
  category?: { name?: string } | null;
  status: string;
  visibility: string;
  business: string;
};

function stripHtml(html: string): string {
  return html
    .replace(/<(br|\/p|\/li|\/h\d)\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

/** Product links are only sent for a public domain — never localhost. */
function publicBase(siteUrl: string): string | null {
  const base = siteUrl.replace(/\/$/, '');
  return /localhost|127\.0\.0\.1/.test(base) ? null : base;
}

function toAialap(p: LeanProduct, base: string | null): AialapProduct {
  const url = base ? `${base}/products/${p.slug}` : null;
  const body = [p.shortDescription, p.description ? stripHtml(p.description) : '']
    .filter(Boolean)
    .join('\n')
    .slice(0, 3000);
  const variants = p.variations
    .map((v) => {
      const values = v.values.filter((x) => !v.disabledValues?.includes(x));
      return values.length ? `${v.name}: ${values.join(', ')}` : '';
    })
    .filter(Boolean)
    .join(' | ');

  let stock: number | undefined;
  if (p.stockStatus === 'out_of_stock') stock = 0;
  else if (p.trackInventory) stock = Math.max(0, Math.trunc(p.stockQuantity));

  const isActive =
    p.status === 'published' &&
    p.visibility !== 'private' &&
    (p.business || DEFAULT_BUSINESS_SLUG) === DEFAULT_BUSINESS_SLUG;

  return {
    externalId: String(p._id),
    title: p.name,
    price: Math.round(p.effectivePrice),
    ...(stock !== undefined && { stock }),
    ...(p.category?.name && { category: p.category.name }),
    description: [
      body,
      url ? `Product link: ${url}` : '',
      p.stockStatus === 'pre_order' ? 'Pre-order item.' : '',
    ]
      .filter(Boolean)
      .join('\n'),
    ...(variants && { variants }),
    imageUrls: p.images
      .map((i) => i.url)
      .filter((u) => /^https?:\/\//.test(u))
      .slice(0, 10),
    isActive,
  };
}

async function post(products: AialapProduct[]): Promise<number> {
  const key = serverEnv.AI_ALAP;
  const baseUrl = serverEnv.AI_ALAP_URL;
  if (!key || !baseUrl) return 0;
  let sent = 0;
  for (let i = 0; i < products.length; i += AIALAP_BATCH_LIMIT) {
    const chunk = products.slice(i, i + AIALAP_BATCH_LIMIT);
    const res = await fetch(`${baseUrl}${AIALAP_SYNC_PATH}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({ products: chunk }),
      cache: 'no-store',
    });
    if (!res.ok) {
      throw new Error(`Aialap sync failed (${res.status}): ${(await res.text()).slice(0, 300)}`);
    }
    sent += chunk.length;
  }
  return sent;
}

async function loadProducts(filter: Record<string, unknown>): Promise<LeanProduct[]> {
  await connectDB();
  return (await ProductModel.find(filter, LEAN_FIELDS)
    .populate('category', 'name')
    .lean()) as unknown as LeanProduct[];
}

/** Upserts the given products (by id) on Aialap. Throws on HTTP errors. */
export async function syncProductsToAialap(ids: string[]): Promise<number> {
  if (!serverEnv.AI_ALAP || !ids.length) return 0;
  const products = await loadProducts({ _id: { $in: ids } });
  const base = publicBase(SITE.url);
  return post(products.map((p) => toAialap(p, base)));
}

/**
 * Pushes the whole catalog — used by `npm run sync:aialap [-- https://domain]`.
 * `siteUrl` overrides NEXT_PUBLIC_SITE_URL for the product links.
 */
export async function syncAllProductsToAialap(siteUrl = SITE.url): Promise<number> {
  if (!serverEnv.AI_ALAP || !serverEnv.AI_ALAP_URL) {
    throw new Error('AI_ALAP and AI_ALAP_URL must both be set.');
  }
  const base = publicBase(siteUrl);
  if (!base) {
    throw new Error(
      'Site URL is localhost — product links would be broken. Run: npm run sync:aialap -- https://your-domain.com',
    );
  }
  const products = await loadProducts({});
  return post(products.map((p) => toAialap(p, base)));
}

/**
 * Schedules a background sync after the response is sent (`after()`), so
 * saving a product never waits on Aialap. Outside a request (scripts) it
 * just runs detached. Never throws.
 */
export function queueAialapSync(ids: string[], deleted?: { id: string; name: string }[]): void {
  if (!serverEnv.AI_ALAP || (!ids.length && !deleted?.length)) return;
  const task = async () => {
    try {
      await syncProductsToAialap(ids);
      if (deleted?.length) {
        await post(
          deleted.map((d) => ({ externalId: d.id, title: d.name, price: 0, isActive: false })),
        );
      }
    } catch (err) {
      console.error('[aialap]', err);
    }
  };
  try {
    after(task);
  } catch {
    void task();
  }
}
