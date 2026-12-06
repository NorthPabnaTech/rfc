'use server';

import { z } from 'zod';

import { listNewArrivals, listProductCardsByIds, searchProducts } from '@/services/products';
import type { Paginated, ProductCardDTO } from '@/types';
import { type ActionResult, runAction } from '@lib/errors';
import { parseProductFilters, type SearchParams } from '@lib/search-params';
import { objectId } from '@lib/validators/common';

/** Fresh card data for wishlist items (prices/stock change after saving). */
export async function productCardsAction(ids: unknown): Promise<ActionResult<ProductCardDTO[]>> {
  return runAction(async () => listProductCardsByIds(z.array(objectId).max(100).parse(ids)));
}

const pageInput = z.coerce.number().int().min(1).max(10_000);
const searchParamsInput = z.record(
  z.string(),
  z.union([z.string().max(500), z.array(z.string().max(500)).max(20)]).optional(),
);

/** Next page of the `/products` listing (infinite scroll), same filters as the URL. */
export async function loadProductsPageAction(
  params: unknown,
  page: unknown,
): Promise<ActionResult<Paginated<ProductCardDTO>>> {
  return runAction(async () => {
    const sp: SearchParams = searchParamsInput.parse(params);
    return searchProducts({ ...parseProductFilters(sp), page: pageInput.parse(page) });
  });
}

/** Next page of the homepage "New arrivals" list (infinite scroll). */
export async function loadNewArrivalsPageAction(
  page: unknown,
): Promise<ActionResult<Paginated<ProductCardDTO>>> {
  return runAction(async () => listNewArrivals(pageInput.parse(page)));
}
