export const PAGE_SIZES = [25, 50, 100, 200, 500];

/** How many rows to show, from a URL. Each list has its usual number. */
export const readSize = (rows: unknown, usual: number) =>
  PAGE_SIZES.find((size) => String(size) === rows) ?? usual;

/** What to put in the URL. The usual number is left out. */
export const sizeQuery = (
  size: number,
  usual: number,
): Record<string, string> => (size === usual ? {} : { rows: String(size) });
