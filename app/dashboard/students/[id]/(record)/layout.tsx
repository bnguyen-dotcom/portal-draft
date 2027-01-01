import { type ReactNode, Suspense } from "react";
import StudentHeader from "../student-header";

export default function StudentLayout({
  params,
  children,
}: {
  params: Promise<{ id: string }>;
  children: ReactNode;
}) {
  return (
    <main className="flex-1 bg-zinc-100 px-4 py-12 font-sans dark:bg-black">
      <div className="mx-auto w-full max-w-page">
        <Suspense fallback={<div className="h-40" />}>
          <StudentHeader params={params} />
        </Suspense>
        {children}
      </div>
    </main>
  );
}
