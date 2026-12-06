'use client';

import * as React from 'react';

import type { Paginated, ProductCardDTO } from '@/types';
import { Button } from '@components/ui/button';
import type { ActionResult } from '@lib/errors';

import { ProductGrid, ProductGridSkeleton } from './product-card';

type LoadPage = (page: number) => Promise<ActionResult<Paginated<ProductCardDTO>>>;

/**
 * Product grid that loads the next page when the user scrolls near its end
 * (IntersectionObserver), with a "Load more" button as a fallback after an
 * error. `loadPage` is a server action (bind any filters before passing it).
 * Give it a `key` that changes with the filters so it resets on a new query.
 */
export function InfiniteProductGrid({
  initial,
  loadPage,
  className,
  priorityCount,
  skeletonCount = 4,
}: {
  initial: Paginated<ProductCardDTO>;
  loadPage: LoadPage;
  className?: string;
  priorityCount?: number;
  skeletonCount?: number;
}) {
  const [items, setItems] = React.useState(initial.items);
  const [page, setPage] = React.useState(initial.page);
  const [pageCount, setPageCount] = React.useState(initial.pageCount);
  const [loading, setLoading] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const loadingRef = React.useRef(false);
  const sentinelRef = React.useRef<HTMLDivElement>(null);

  const hasMore = page < pageCount;

  const loadMore = React.useCallback(async () => {
    if (loadingRef.current || !hasMore) return;
    loadingRef.current = true;
    setLoading(true);
    setFailed(false);
    try {
      const res = await loadPage(page + 1);
      if (!res.ok) throw new Error(res.error);
      setItems((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...res.data.items.filter((p) => !seen.has(p.id))];
      });
      setPage(res.data.page);
      setPageCount(res.data.pageCount);
    } catch {
      setFailed(true);
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, [hasMore, loadPage, page]);

  React.useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore || failed) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) void loadMore();
      },
      { rootMargin: '600px 0px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, failed, loadMore]);

  return (
    <div>
      <ProductGrid products={items} className={className} priorityCount={priorityCount} />

      {hasMore && (
        <div ref={sentinelRef} className="mt-4 sm:mt-6">
          {failed ? (
            <div className="flex flex-col items-center gap-2 py-4 text-center">
              <p className="type-helper text-muted">Couldn’t load more products.</p>
              <Button type="button" variant="secondary" size="sm" onClick={() => void loadMore()}>
                Try again
              </Button>
            </div>
          ) : (
            loading && (
              <ProductGridSkeleton count={skeletonCount} className={className} />
            )
          )}
        </div>
      )}
    </div>
  );
}
