import Link from "next/link";

const pages = [
  { label: "People", href: "/dashboard/users" },
  { label: "What groups can see", href: "/dashboard/users/groups" },
  { label: "Activity", href: "/dashboard/users/activity" },
];

export default function UserTabs() {
  return (
    <nav aria-label="Users" className="mb-8 flex flex-wrap gap-2">
      {pages.map(({ label, href }) => (
        <Link
          key={href}
          href={href}
          className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-medium hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-zinc-700 dark:bg-zinc-950 dark:hover:bg-zinc-900"
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
