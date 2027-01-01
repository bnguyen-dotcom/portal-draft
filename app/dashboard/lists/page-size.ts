export const PAGE_SIZES = [25, 50, 100, 200, 500];

/** Lists that remember how many rows someone chose, and their usual number. */
export const usualSizes = { activity: 50, students: 25 };
export type SizedList = keyof typeof usualSizes;

/** Where the browser keeps the choice. */
export const sizeCookie = (list: SizedList) => `portal-rows-${list}`;

/** What to put in the URL. */
export const sizeQuery = (size: number) => ({ rows: String(size) });
