export const PAGE_SIZES = [25, 50, 100, 200, 500];
export const USUAL_SIZE = 50;

/** How many rows to show, from a URL. */
export const readSize = (rows: unknown) =>
  PAGE_SIZES.find((size) => String(size) === rows) ?? USUAL_SIZE;

/** What to put in the URL. The usual number is left out. */
export const sizeQuery = (size: number): Record<string, string> =>
  size === USUAL_SIZE ? {} : { rows: String(size) };
