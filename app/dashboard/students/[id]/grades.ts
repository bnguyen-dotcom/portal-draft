export type GradedClass = {
  grading_scale: "1-4" | "percent";
  credits: string | null;
  final_grade: number | null;
  /** Counts for a point more in the weighted GPA. */
  is_ap?: boolean;
};

const levels = ["", "Needs support", "Approaching", "Meets", "Exceeds"];

export function letter(percent: number) {
  if (percent >= 90) return "A";
  if (percent >= 80) return "B";
  if (percent >= 70) return "C";
  if (percent >= 60) return "D";
  return "F";
}

/** Shows a grade the way its class is graded: "3 · Meets" or "B · 85%". */
export function formatGrade(
  grade: number | null,
  scale: GradedClass["grading_scale"],
) {
  if (grade === null) return "—";
  return scale === "1-4"
    ? `${grade} · ${levels[grade] ?? ""}`
    : `${letter(grade)} · ${grade}%`;
}

/**
 * GPA (A = 4) and credits, from finished high school classes. The weighted GPA
 * adds a point for an AP class with a C or better. Returns null if there are
 * none.
 */
export function summarizeCredits(classes: GradedClass[]) {
  let attempted = 0;
  let earned = 0;
  let points = 0;
  let extra = 0;
  for (const { credits, final_grade, is_ap } of classes) {
    if (credits === null || final_grade === null) continue;
    const value = Number(credits);
    const gradePoints = "FDCBA".indexOf(letter(final_grade));
    attempted += value;
    points += value * gradePoints;
    if (is_ap && gradePoints >= 2) extra += value;
    if (gradePoints > 0) earned += value;
  }
  return attempted > 0
    ? {
        gpa: (points / attempted).toFixed(2),
        weightedGpa: ((points + extra) / attempted).toFixed(2),
        credits: earned,
        attempted,
      }
    : null;
}
