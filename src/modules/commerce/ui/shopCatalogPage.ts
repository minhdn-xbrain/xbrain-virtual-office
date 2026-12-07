// Match the default page length of the employee directory.
export const SHOP_CATALOG_PAGE_SIZE = 15;

export function getShopCatalogPage<T>(items: readonly T[], requestedPage: number) {
  const pageCount = Math.max(1, Math.ceil(items.length / SHOP_CATALOG_PAGE_SIZE));
  const page = Math.min(pageCount, Math.max(1, requestedPage));
  const offset = (page - 1) * SHOP_CATALOG_PAGE_SIZE;
  return { page, pageCount, items: items.slice(offset, offset + SHOP_CATALOG_PAGE_SIZE) };
}
