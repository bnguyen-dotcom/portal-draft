import type { Metadata } from "next";
import Link from "next/link";
import ResetForm from "./reset-form";

export const metadata: Metadata = {
  title: "Forgot password | Portal",
};

export default function ForgotPasswordPage() {
  return (
    <main className="flex flex-1 items-center justify-center bg-zinc-100 px-4 py-12 font-sans dark:bg-black">
      <div className="w-full max-w-sm rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
        <h1 className="mb-6 text-2xl font-semibold tracking-tight">
          Forgot password
        </h1>
        <ResetForm />
        <p className="mt-6 text-sm">
          <Link
            href="/"
            className="font-medium text-blue-600 hover:underline dark:text-blue-400"
          >
            Back to sign in
          </Link>
        </p>
      </div>
    </main>
  );
}
