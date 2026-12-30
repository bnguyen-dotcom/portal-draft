export default function SchedulesLayout({
  children,
}: LayoutProps<"/dashboard/schedules">) {
  return (
    <main className="flex-1 bg-zinc-100 px-4 py-12 font-sans dark:bg-black">
      <div className="mx-auto w-full max-w-5xl">{children}</div>
    </main>
  );
}
