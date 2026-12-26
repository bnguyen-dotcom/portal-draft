import LoginForm from "./login-form";

export default function Home() {
  return (
    <main className="flex flex-1 items-center justify-center bg-zinc-100 px-4 py-12 font-sans dark:bg-black">
      <div className="w-full max-w-sm rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
        <h1 className="mb-6 text-2xl font-semibold tracking-tight">
          Sign in to Portal
        </h1>
        <LoginForm />
      </div>
    </main>
  );
}
