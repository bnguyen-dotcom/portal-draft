"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Permission } from "../lib/permissions";
import UnreadCount from "./messages/unread-count";

type Tab = {
  label: string;
  href: string;
  sections: string[];
  permission?: Permission;
  adminOnly?: boolean;
  schedulesOnly?: boolean;
  reportsOnly?: boolean;
  messagesOnly?: boolean;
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
    label: "Messages",
    href: "/dashboard/messages",
    messagesOnly: true,
    sections: ["/dashboard/messages"],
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
  hasMessages,
  isAdmin,
}: {
  permissions: Permission[];
  seesSchedules: boolean;
  seesReports: boolean;
  hasMessages: boolean;
  isAdmin: boolean;
}) {
  const pathname = usePathname();
  const allowed = tabs.filter((tab) => {
    if (tab.adminOnly) return isAdmin;
    if (tab.schedulesOnly) return seesSchedules;
    if (tab.reportsOnly) return seesReports;
    if (tab.messagesOnly) return hasMessages;
    return !tab.permission || permissions.includes(tab.permission);
  });
  // Families have Home and maybe Messages, so their students are part of Home.
  const isFamily = allowed.every(
    ({ href, messagesOnly }) => href === "/dashboard" || messagesOnly,
  );
  const isElsewhere = ["/dashboard/settings", "/dashboard/messages"].some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );
  return (
    <nav
      aria-label="Main"
      className="main-tabs mx-auto max-w-page overflow-x-auto"
    >
      <ul className="flex gap-1">
        {allowed.map(({ label, href, sections, messagesOnly }) => {
          const isActive =
            (isFamily && href === "/dashboard" && !isElsewhere) ||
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
                {messagesOnly && <UnreadCount />}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
