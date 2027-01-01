import Form from "next/form";
import type { ReactNode } from "react";
import { inputClass, secondaryClass } from "../grades/styles";
import { type TableState, toQuery } from "./table-state";

/** Searches every column of a list whose filters are in the URL. */
export default function UrlSearch({
  state,
  path,
  label,
  keep = {},
  children,
}: {
  state: TableState;
  path: string;
  label: string;
  /** Anything else that must stay in the URL. */
  keep?: Record<string, string>;
  /** More buttons, next to Search. */
  children?: ReactNode;
}) {
  const others = { ...keep, ...toQuery({ ...state, search: "" }) };
  return (
    <Form action={path} className="mb-4 flex flex-wrap gap-2">
      <input
        type="search"
        name="q"
        defaultValue={state.search}
        maxLength={100}
        aria-label={label}
        placeholder={label}
        className={`w-72 ${inputClass}`}
      />
      {Object.entries(others).flatMap(([name, value]) =>
        [value]
          .flat()
          .map((item, index) => (
            <input
              key={`${name} ${index}`}
              type="hidden"
              name={name}
              value={item}
            />
          )),
      )}
      <button type="submit" className={secondaryClass}>
        Search
      </button>
      {children}
    </Form>
  );
}
