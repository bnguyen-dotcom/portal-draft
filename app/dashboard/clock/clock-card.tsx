import { type ReactNode, Suspense } from "react";
import type { User } from "../../lib/session";
import { boxClass } from "../grades/styles";
import BellClock from "./bell-clock";
import { loadClock } from "./data";

type Props = { user: User; studentId?: string };

function Box({ children }: { children: ReactNode }) {
  return (
    // The wide layout looks for data-clock, to know if it needs the column.
    <section
      aria-label="School clock"
      data-clock
      className={`@container mt-6 p-5 ${boxClass}`}
    >
      {children}
    </section>
  );
}

async function Loaded({ user, studentId }: Props) {
  const data = await loadClock(user, studentId).catch((error: Error) => {
    console.error("Loading the clock failed:", error.message);
    return null;
  });
  if (!data) {
    return (
      <Box>
        <p role="alert" className="text-red-600 dark:text-red-400">
          Couldn&apos;t load the clock. Please try again later.
        </p>
      </Box>
    );
  }
  // Someone without classes yet has nothing to count down to.
  if (data.tracks.length === 0) return null;
  return (
    <Box>
      <BellClock data={data} savedLook={user.clock} />
    </Box>
  );
}

/**
 * Puts a clock that counts down to the next bell on the left of the page's
 * content, or above it on small screens. Check the session first.
 */
export default function WithClock({
  user,
  studentId,
  children,
}: Props & { children: ReactNode }) {
  return (
    <div className="lg:has-data-clock:grid lg:has-data-clock:grid-cols-[17rem_minmax(0,1fr)] lg:has-data-clock:gap-x-6">
      <div>
        <Suspense
          fallback={
            <Box>
              <p className="lg:min-h-96">Loading clock…</p>
            </Box>
          }
        >
          <Loaded user={user} studentId={studentId} />
        </Suspense>
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
