import Link from "next/link";
import { today } from "../../../lib/school-calendar";
import type { User } from "../../../lib/session";
import { formatDay } from "../../calendar/days";
import { boxClass, linkClass } from "../../grades/styles";
import { loadClassDays } from "./data";

/** Says how many classes haven't taken attendance on the latest school day. */
export default async function MissingNotice({
  user,
  isAlways = false,
}: {
  user: User;
  /** Shows the link even when every class has taken it. */
  isAlways?: boolean;
}) {
  const classes = await loadClassDays(user, {}).catch((error: Error) => {
    console.error("Counting missing attendance failed:", error.message);
    return null;
  });
  if (!classes || classes.length === 0) return null;
  const count = classes.filter(({ missing }) => missing > 0).length;
  if (count === 0 && !isAlways) return null;

  const [{ day }] = classes;
  const when =
    day === today()
      ? "today"
      : `on ${formatDay(day, { weekday: "long", month: "long", day: "numeric" })}`;
  const isTeacher = user.scope.type === "classes";
  const total = `${count.toLocaleString("en-US")} ${count === 1 ? "class" : "classes"}`;
  return (
    <p className={`my-6 px-5 py-3 ${boxClass}`}>
      {count === 0
        ? `Attendance was taken for every class ${when}. `
        : isTeacher
          ? `You haven't taken attendance for ${total} ${when}. `
          : `${total} ${count === 1 ? "hasn't" : "haven't"} taken attendance ${when}. `}
      <Link href="/dashboard/attendance/missing" className={linkClass}>
        {count === 0 ? "See earlier days" : "See the list"}
      </Link>
    </p>
  );
}
