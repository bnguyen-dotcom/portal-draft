import Link from "next/link";
import type { User } from "../../../lib/session";
import { boxClass, linkClass } from "../../grades/styles";
import { countWaiting } from "./data";

/** Tells the office how many absences from families they need to check. */
export default async function WaitingNotice({
  user,
  isAlways = false,
}: {
  user: User;
  /** Shows the link even when nothing is waiting. */
  isAlways?: boolean;
}) {
  const count = await countWaiting(user).catch((error: Error) => {
    console.error("Counting absence reports failed:", error.message);
    return null;
  });
  if (count === null || (count === 0 && !isAlways)) return null;
  return (
    <p className={`my-6 px-5 py-3 ${boxClass}`}>
      {count === 0
        ? "No absences from families to check. "
        : `${count.toLocaleString("en-US")} ${count === 1 ? "absence" : "absences"} from families to check. `}
      <Link href="/dashboard/attendance/absences" className={linkClass}>
        {count === 0 ? "See earlier ones" : "Check now"}
      </Link>
    </p>
  );
}
