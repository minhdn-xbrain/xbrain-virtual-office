import { useLayoutEffect, useRef, useState } from 'react';

// Paired with the shop-split responsive variant in index.css.
const splitQuery = '(min-width: 64rem) and (min-height: 42rem)';

export function useCatalogDetail() {
  const [detailOpen, setDetailOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const detailRef = useRef<HTMLElement>(null);
  const returnTo = useRef<{ item: HTMLElement; scrollTop: number } | null>(null);

  useLayoutEffect(() => {
    if (!returnTo.current || !containerRef.current) return;
    if (detailOpen) {
      containerRef.current.scrollTop = 0;
      detailRef.current?.focus({ preventScroll: true });
    } else {
      const { item, scrollTop } = returnTo.current;
      returnTo.current = null;
      containerRef.current.scrollTop = scrollTop;
      if (item.isConnected) item.focus({ preventScroll: true });
      else containerRef.current.querySelector<HTMLInputElement>('input[type="search"]')?.focus({ preventScroll: true });
    }
  }, [detailOpen]);

  function openDetail(item: HTMLElement) {
    if (window.matchMedia(splitQuery).matches) return;
    returnTo.current = { item, scrollTop: containerRef.current?.scrollTop ?? 0 };
    setDetailOpen(true);
  }

  return { containerRef, detailRef, detailOpen, openDetail, closeDetail: () => setDetailOpen(false) };
}
