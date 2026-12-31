export type Scale = "1-4" | "percent";

/** A term with assignments. Final grades have none of their own. */
export type Term = "fall" | "spring";
export type GradeTerm = Term | "final";
export const gradeTerms = ["fall", "spring", "final"] as const;
export const termLabels = { fall: "Fall", spring: "Spring", final: "Final" };

export const isTerm = (value: unknown): value is Term =>
  value === "fall" || value === "spring";
export const isGradeTerm = (value: unknown): value is GradeTerm =>
  isTerm(value) || value === "final";

/**
 * A score as text: "" for not graded yet, "missing", "excused" or a number
 * such as "87.5".
 */
export type Score = string;

/** Tidies a typed score, or returns null if the class can't have it. */
export function readScore(
  text: string,
  scale: Scale,
  points: number,
): Score | null {
  const value = text.trim();
  if (["", "missing", "excused"].includes(value)) return value;
  if (scale === "1-4") return /^[1-4]$/.test(value) ? value : null;
  if (!/^\d{1,5}(\.\d)?$/.test(value) || Number(value) > points) return null;
  return String(Number(value));
}

export const MAX_COMMENT = 500;

/** Reads a term or final grade. Returns undefined if it isn't valid. */
export function readGrade(text: string, scale: Scale) {
  const value = text.trim();
  if (value === "") return null;
  const isValid =
    scale === "1-4"
      ? /^[1-4]$/.test(value)
      : /^\d{1,3}$/.test(value) && Number(value) <= 100;
  return isValid ? Number(value) : undefined;
}

/**
 * Works out a term's grade. Percent classes divide points earned by points
 * possible, with missing work as 0. Classes graded 1 to 4 average the scores,
 * and leave missing work out because the scale has no 0. Excused and ungraded
 * work never counts. Returns null if nothing counts yet.
 */
export function calculateGrade(
  scale: Scale,
  work: { points: number; score: Score }[],
) {
  let earned = 0;
  let possible = 0;
  for (const { points, score } of work) {
    if (score === "" || score === "excused") continue;
    if (score === "missing") {
      if (scale === "percent") possible += points;
      continue;
    }
    earned += Number(score);
    possible += scale === "percent" ? points : 1;
  }
  if (possible === 0) return null;
  return Math.round(
    scale === "percent" ? (earned / possible) * 100 : earned / possible,
  );
}

/** Averages fall and spring for the final grade, or null without both. */
export const averageGrades = (fall: number | null, spring: number | null) =>
  fall === null || spring === null ? null : Math.round((fall + spring) / 2);

/** Shows a score, such as "18 / 20" or "Missing". */
export function formatScore(score: Score, scale: Scale, points: number) {
  if (score === "") return "Not graded yet";
  if (score === "missing") return "Missing";
  if (score === "excused") return "Excused";
  return scale === "1-4" ? `${score} out of 4` : `${score} / ${points}`;
}

/** The number in a score, or null if there isn't one. */
export const scoreNumber = (score: Score) =>
  score === "" || score === "missing" || score === "excused"
    ? null
    : Number(score);

export function scoreStatus(score: Score) {
  if (score === "") return "Not graded yet";
  if (score === "missing") return "Missing";
  return score === "excused" ? "Excused" : "Graded";
}

export type TermState = "open" | "closed" | "upcoming" | "unset";
