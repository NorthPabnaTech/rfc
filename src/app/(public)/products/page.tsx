import type { Metadata } from 'next';
import Link from 'next/link';

import { loadProductsPageAction } from '@/actions/catalog';
import { InfiniteProductGrid } from '@/features/products/infinite-product-grid';
import { getCategoryTree, listTags } from '@/services/catalog';
import { searchProducts } from '@/services/products';
import { Icon } from '@components/icon/icon';
import { parseProductFilters, type SearchParams } from '@lib/search-params';

import { ProductFilters } from './components/product-filters';
import { SortSelect } from './components/sort-select';

type Props = { searchParams: Promise<SearchParams> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const f = parseProductFilters(await searchParams);
  if (f.q) return { title: `Search: ${f.q}`, robots: { index: false } };
  if (f.category) {
    const tree = await getCategoryTree();
    const cat = tree.flatMap((c) => [c, ...c.children]).find((c) => c.slug === f.category);
    if (cat)
      return {
        title: cat.name,
        description: cat.description,
        alternates: { canonical: `/products?category=${cat.slug}` },
      };
  }
  return {
    title: f.onSale ? 'Deals' : 'Shop all products',
    alternates: { canonical: '/products' },
  };
}

export default async function ProductsPage({ searchParams }: Props) {
  const sp = await searchParams;
  // Infinite scroll always starts at page 1 (old `?page=` links are ignored);
  // the grid loads later pages with the same filters through a server action.
  const { page: _ignoredPage, ...listParams } = sp;
  const listKey = new URLSearchParams(
    Object.entries(listParams).flatMap(([k, v]) =>
      v == null ? [] : (Array.isArray(v) ? v : [v]).map((x) => [k, x]),
    ),
  ).toString();
  const filters = { ...parseProductFilters(listParams), page: 1 };
  const [result, categories, tags] = await Promise.all([
    searchProducts(filters),
    getCategoryTree(),
    listTags(),
  ]);

  const flat = categories.flatMap((c) => [
    c,
    ...c.children.map((s) => ({ ...s, parentName: c.name })),
  ]);
  const current = flat.find((c) => c.slug === filters.category);
  const title = filters.q
    ? `Results for “${filters.q}”`
    : (current?.name ?? (filters.onSale ? 'Deals' : 'All products'));

  return (
    <div className="container-page py-10">
      <nav aria-label="Breadcrumb" className="text-muted mb-4 flex items-center gap-1.5 text-xs">
        <Link href="/" className="hover:text-ink">
          Home
        </Link>
        <Icon name="chevRight" size={11} />
        <Link href="/products" className="hover:text-ink">
          Shop
        </Link>
        {current && (
          <>
            <Icon name="chevRight" size={11} />
            <span className="text-ink">{current.name}</span>
          </>
        )}
      </nav>

      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="type-display text-ink">{title}</h1>
          <p className="text-muted mt-1.5 text-sm">
            {result.total} {result.total === 1 ? 'product' : 'products'}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <div className="lg:hidden">
            <ProductFilters variant="sheet" categories={categories} tags={tags} />
          </div>
          <SortSelect />
        </div>
      </header>

      <div className="grid grid-cols-1 gap-10 lg:grid-cols-[240px_minmax(0,1fr)]">
        <div className="hidden lg:block">
          <ProductFilters variant="sidebar" categories={categories} tags={tags} />
        </div>
        <div>
          {result.items.length > 0 ? (
            <InfiniteProductGrid
              key={listKey}
              initial={result}
              loadPage={loadProductsPageAction.bind(null, listParams)}
              className="lg:grid-cols-3 xl:grid-cols-4"
              skeletonCount={4}
            />
          ) : (
            <div className="bg-cream flex flex-col items-center rounded-3xl px-6 py-20 text-center">
              <span className="bg-panel text-accent grid size-16 place-items-center rounded-full">
                <Icon name="search" size={26} />
              </span>
              <h2 className="font-display text-ink mt-5 text-2xl">No products found</h2>
              <p className="text-muted mt-2 max-w-sm text-sm">
                Try a different search or remove some filters to see more products.
              </p>
              <Link
                href="/products"
                className="bg-noir mt-6 rounded-full px-6 py-3 text-sm font-semibold text-white"
              >
                View all products
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
