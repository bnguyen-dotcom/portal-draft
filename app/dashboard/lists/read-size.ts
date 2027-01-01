import { cookies } from "next/headers";
import {
  PAGE_SIZES,
  sizeCookie,
  type SizedList,
  usualSizes,
} from "./page-size";

/** How many rows to show: from the URL, or else what they chose last time. */
export async function readSize(list: SizedList, rows: unknown) {
  const saved = (await cookies()).get(sizeCookie(list))?.value;
  const find = (wanted: unknown) =>
    PAGE_SIZES.find((size) => String(size) === wanted);
  return find(rows) ?? find(saved) ?? usualSizes[list];
}
