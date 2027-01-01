import Link from "next/link";
import { tabPath } from "../../students/[id]/tab-paths";
import { linkClass } from "../../grades/styles";

/** Takes a parent to the form for reporting an absence. */
export default function ReportLink({
  studentId,
  name,
}: {
  studentId: string;
  /** Says whose absence it is, where there's more than one child. */
  name?: string;
}) {
  return (
    <p className="mt-3 text-sm">
      <Link
        href={`${tabPath(studentId, "attendance")}#report`}
        className={linkClass}
      >
        Report an absence{name && ` for ${name}`}
      </Link>
    </p>
  );
}
