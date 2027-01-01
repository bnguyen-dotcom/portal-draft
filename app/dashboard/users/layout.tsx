import UserTabs from "./user-tabs";

export default function UsersLayout({
  children,
}: LayoutProps<"/dashboard/users">) {
  return (
    <main className="flex-1 bg-zinc-100 px-4 py-12 font-sans dark:bg-black">
      <div className="mx-auto w-full max-w-page">
        <h1 className="mb-4 text-3xl font-semibold tracking-tight">Users</h1>
        <UserTabs />
        {children}
      </div>
    </main>
  );
}
