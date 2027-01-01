"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { type TableState, toQuery } from "./table-state";

/** Shows a list another way, by putting its sort and filters in the URL. */
export function useListUrl(path: string, keep: Record<string, string> = {}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  return {
    isPending,
    show: (
      state: TableState,
      { extra = {}, scroll = false }: { extra?: object; scroll?: boolean } = {},
    ) => {
      const params = new URLSearchParams(keep);
      for (const [name, value] of Object.entries(extra)) {
        params.set(name, String(value));
      }
      for (const [name, value] of Object.entries(toQuery(state))) {
        for (const item of [value].flat()) params.append(name, item);
      }
      startTransition(() =>
        router.push(params.size > 0 ? `${path}?${params}` : path, { scroll }),
      );
    },
  };
}
