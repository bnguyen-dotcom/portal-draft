"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

const root = "/dashboard/schedules";
const sections = [
  { label: "Classes", href: `${root}/classes` },
  { label: "Calendar", href: `${root}/calendar` },
  { label: "Class times", href: `${root}/times` },
];
const nextYear = { label: "Next year", href: `${root}/next-year` };

/** The parts of the Schedules tab. The chosen school stays chosen. */
export default function SectionNav({ canPlan }: { canPlan: boolean }) {
  const pathname = usePathname();
  const school = useSearchParams().get("school");
  const query = school ? `?${new URLSearchParams({ school })}` : "";
  const shown = canPlan ? [...sections, nextYear] : sections;
  const current = shown.find(({ href }) => pathname === href)?.href ?? root;
  return (
    <nav
      aria-label="Schedules"
      className="mb-8 flex flex-wrap gap-x-6 gap-y-1 border-b border-zinc-300 dark:border-zinc-700"
    >
      {[{ label: "Schedules", href: root }, ...shown].map(({ label, href }) => (
        <Link
          key={href}
          href={href + query}
          aria-current={href === current ? "page" : undefined}
          className={`-mb-px border-b-2 px-1 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-blue-600 ${
            href === current
              ? "border-blue-600 text-blue-600 dark:text-blue-400"
              : "border-transparent hover:border-zinc-400"
          }`}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
