import { cookies } from "next/headers";
import { sizeCookie, type SizedList, toSize, usualSizes } from "./page-size";

/** How many rows to show: from the URL, or else what they chose last time. */
export async function readSize(list: SizedList, rows: unknown) {
  const saved = (await cookies()).get(sizeCookie(list))?.value;
  return toSize(rows) ?? toSize(saved) ?? usualSizes[list];
}
