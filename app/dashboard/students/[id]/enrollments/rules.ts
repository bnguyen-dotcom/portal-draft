import type { Field } from "../../../forms";

/** The reason the switch to a new school year gives. It doesn't mean leaving. */
export const COMPLETED = "Completed school year";

/** Why a student left, and the status that gives them. */
export const exitReasons: Record<string, string> = {
  "Moved to another school in this district": "Active",
  "Transferred to another district": "Transferred",
  "Transferred to private school": "Transferred",
  "Moved out of district": "Transferred",
  "Home school": "Withdrawn",
  "Family request": "Withdrawn",
  "Stopped attending": "Withdrawn",
  Expelled: "Withdrawn",
  "Other reason": "Withdrawn",
  Graduated: "Graduated",
};

export const gradeLevels = [
  "TK",
  "K",
  ...Array.from({ length: 12 }, (_, index) => String(index + 1)),
];

/** Keeps a value that isn't in the list, such as an older reason. */
const including = (list: string[], value: string | null) =>
  value && !list.includes(value) ? [...list, value] : list;

/** The fields of an enrollment that can be corrected. */
export const enrollmentFields = (current: {
  grade_level: string;
  exit_reason: string | null;
  /** From an earlier school year, which always has a last day. */
  is_past: boolean;
}): Field[] => [
  { name: "entry_date", label: "First day", type: "date", required: true },
  {
    name: "grade_level",
    label: "Grade level",
    type: "select",
    required: true,
    options: including(gradeLevels, current.grade_level),
  },
  {
    name: "exit_date",
    label: "Last day",
    type: "date",
    required: current.is_past,
    hint: current.is_past
      ? "The last day they were enrolled"
      : "The last day they were enrolled. Leave it empty while they still are.",
  },
  {
    name: "exit_reason",
    label: "Why they left",
    type: "select",
    required: current.is_past,
    options: including(
      [...Object.keys(exitReasons), ...(current.is_past ? [COMPLETED] : [])],
      current.exit_reason,
    ),
  },
];
