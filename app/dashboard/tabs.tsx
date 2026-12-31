"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Permission } from "../lib/permissions";

type Tab = {
  label: string;
  href: string;
  sections: string[];
  permission?: Permission;
  adminOnly?: boolean;
  schedulesOnly?: boolean;
  reportsOnly?: boolean;
};

const tabs: Tab[] = [
  { label: "Home", href: "/dashboard", sections: [] },
  {
    label: "Students",
    href: "/dashboard/students",
    permission: "students",
    sections: [
      "/dashboard/students",
      "/dashboard/add/students",
      "/dashboard/add/enrollments",
      "/dashboard/add/guardians",
    ],
  },
  {
    label: "Schools",
    href: "/dashboard/schools",
    permission: "schools",
    sections: ["/dashboard/schools", "/dashboard/add/schools"],
  },
  {
    label: "Attendance",
    href: "/dashboard/attendance",
    permission: "attendance",
    sections: ["/dashboard/attendance"],
  },
  {
    label: "Grades",
    href: "/dashboard/grades",
    permission: "grades",
    sections: ["/dashboard/grades"],
  },
  {
    label: "Schedules",
    href: "/dashboard/schedules",
    schedulesOnly: true,
    sections: ["/dashboard/schedules"],
  },
  {
    label: "Reports",
    href: "/dashboard/reports",
    reportsOnly: true,
    sections: ["/dashboard/reports"],
  },
  {
    label: "Users",
    href: "/dashboard/users",
    adminOnly: true,
    sections: ["/dashboard/users"],
  },
];

/** The pages this person can open. Each page checks again for itself. */
export default function Tabs({
  permissions,
  seesSchedules,
  seesReports,
  isAdmin,
}: {
  permissions: Permission[];
  seesSchedules: boolean;
  seesReports: boolean;
  isAdmin: boolean;
}) {
  const pathname = usePathname();
  const allowed = tabs.filter((tab) => {
    if (tab.adminOnly) return isAdmin;
    if (tab.schedulesOnly) return seesSchedules;
    if (tab.reportsOnly) return seesReports;
    return !tab.permission || permissions.includes(tab.permission);
  });
  return (
    <nav
      aria-label="Main"
      className="main-tabs mx-auto max-w-5xl overflow-x-auto"
    >
      <ul className="flex gap-1">
        {allowed.map(({ label, href, sections }) => {
          const isActive =
            // Families only have Home, so their students are part of it.
            (allowed.length === 1 && pathname !== "/dashboard/settings") ||
            pathname === href ||
            sections.some(
              (section) =>
                pathname === section || pathname.startsWith(`${section}/`),
            );
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={
                  pathname === href ? "page" : isActive ? "true" : undefined
                }
                className={`flex h-11 items-center border-b-2 px-4 text-sm font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-600 banner:focus-visible:outline-white ${
                  isActive
                    ? "border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400 banner:border-white banner:text-white"
                    : "border-transparent text-zinc-600 hover:border-zinc-300 hover:text-zinc-950 dark:text-zinc-400 dark:hover:border-zinc-700 dark:hover:text-zinc-50 banner:text-white/85 banner:hover:border-white/50 banner:hover:text-white"
                }`}
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
