import Link from "next/link";
import type { ComponentProps } from "react";

export type Bar = {
  label: string;
  count: number;
  href: ComponentProps<typeof Link>["href"];
};

/** A bar for each group of students. Each one links to those students. */
export default function BarList({ bars }: { bars: Bar[] }) {
  const largest = Math.max(1, ...bars.map((bar) => bar.count));
  const total = Math.max(
    1,
    bars.reduce((sum, bar) => sum + bar.count, 0),
  );
  return (
    <ul className="-mx-2">
      {bars.map(({ label, count, href }) => (
        <li key={label}>
          <Link
            href={href}
            title={`${label}: ${count.toLocaleString("en-US")} (${((count / total) * 100).toFixed(1)}%)`}
            className="flex items-center gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-blue-600 dark:hover:bg-zinc-900"
          >
            <span className="w-24 shrink-0 truncate">{label}</span>
            <span aria-hidden="true" className="h-3 min-w-0 flex-1">
              <span
                className="block h-full min-w-0.5 rounded-r bg-blue-600 dark:bg-blue-500"
                style={{ width: `${(count / largest) * 100}%` }}
              />
            </span>
            <span className="w-14 shrink-0 text-right tabular-nums">
              {count.toLocaleString("en-US")}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
