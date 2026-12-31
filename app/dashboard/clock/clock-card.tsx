import { Suspense } from "react";
import type { User } from "../../lib/session";
import BellClock from "./bell-clock";
import { loadClock } from "./data";

type Props = { user: User; studentId?: string };

async function Loaded({ user, studentId }: Props) {
  const data = await loadClock(user, studentId).catch((error: Error) => {
    console.error("Loading the clock failed:", error.message);
    return null;
  });
  if (!data) {
    return (
      <p role="alert" className="mt-6 text-red-600 dark:text-red-400">
        Couldn&apos;t load the clock. Please try again later.
      </p>
    );
  }
  // Someone without classes yet has nothing to count down to.
  return data.tracks.length > 0 && <BellClock data={data} />;
}

/** A clock that counts down to the next bell. Check the session first. */
export default function ClockCard(props: Props) {
  return (
    <Suspense fallback={<p className="mt-6">Loading clock…</p>}>
      <Loaded {...props} />
    </Suspense>
  );
}
