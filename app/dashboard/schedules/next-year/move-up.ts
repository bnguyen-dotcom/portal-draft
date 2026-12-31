import { allGrades } from "../../schools/bell-rows";

/** What staff can choose for a student. "usual" isn't saved. */
export type Choice = "usual" | "school" | "repeat" | "leaving";

export const steps = {
  needs: "Needs a school",
  up: "Moves up",
  school: "Changes school",
  repeat: "Repeats the grade",
  graduates: "Graduates",
  leaving: "Not coming back",
} as const;
export type Step = keyof typeof steps;

export type Planned = {
  /** Where they are this year. */
  school_id: string;
  grade: string;
  choice: Exclude<Choice, "usual"> | null;
  /** The school chosen for them, if it isn't the usual one. */
  to_school: string | null;
};

/** The grade after this one, or null after grade 12. */
export const gradeAfter = (grade: string) =>
  allGrades[allGrades.indexOf(grade) + 1] ?? null;

/** Where a student is next year. `gradesOf` has the grades of each school. */
export function planStep(
  { school_id, grade, choice, to_school }: Planned,
  gradesOf: ReadonlyMap<string, string[]>,
): { step: Step; school_id: string | null; grade: string | null } {
  if (choice === "leaving") {
    return { step: "leaving", school_id: null, grade: null };
  }
  if (choice === "repeat") return { step: "repeat", school_id, grade };
  const next = gradeAfter(grade);
  if (next === null) return { step: "graduates", school_id: null, grade: null };
  // The chosen school counts only while it has the grade they're going into.
  const target = choice === "school" && to_school ? to_school : school_id;
  if (!gradesOf.get(target)?.includes(next)) {
    return { step: "needs", school_id: null, grade: next };
  }
  return {
    step: target === school_id ? "up" : "school",
    school_id: target,
    grade: next,
  };
}
