"use client";

import { PageBar } from "./page-bar";
import { type SizedList, sizeQuery } from "./page-size";
import { saveSize } from "./saved-size";
import type { TableState } from "./table-state";
import { useListUrl } from "./use-url";

/** The pages of a longer list, which the server loads one at a time. */
export default function Pager({
  list,
  path,
  state,
  keep,
  size,
  isBelow = false,
  ...rest
}: {
  list: SizedList;
  path: string;
  state: TableState;
  /** Anything else that must stay in the URL. */
  keep?: Record<string, string>;
  page: number;
  pageCount: number;
  size: number;
  total: number;
  nouns?: [string, string];
  /** Under the list, where a new page starts at the top again. */
  isBelow?: boolean;
}) {
  const { isPending, show } = useListUrl(path, keep);
  const goTo = (page: number, rows = size) => {
    const extra = { ...sizeQuery(rows), ...(page > 1 && { page }) };
    show(state, { extra, scroll: isBelow });
  };
  return (
    <PageBar
      {...rest}
      size={size}
      goTo={(page) => goTo(page)}
      setSize={(rows, page) => {
        saveSize(list, rows);
        goTo(page, rows);
      }}
      isBelow={isBelow}
      isPending={isPending}
    />
  );
}
