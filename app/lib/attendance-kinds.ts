/** Every way a school day can differ from "present all day". */
export const kinds = {
  excused: { label: "Absent – excused", code: "E" },
  unexcused: { label: "Absent – unexcused", code: "U" },
  out_suspension: { label: "Suspended – out of school", code: "S" },
  in_suspension: { label: "Suspended – in school", code: "I" },
  study_credit: { label: "Independent study – credit earned", code: "A" },
  study_no_credit: { label: "Independent study – no credit", code: "N" },
  part_excused: { label: "Missed part of day – excused", code: "P" },
  part_unexcused: { label: "Missed over 30 min – unexcused", code: "T" },
} as const;

export type Kind = keyof typeof kinds;

export const isKind = (value: unknown): value is Kind =>
  typeof value === "string" && Object.hasOwn(kinds, value);

export const isPartDay = (kind: string) => kind.startsWith("part_");
export const isExcused = (kind: string) =>
  kind === "excused" || kind === "part_excused";

/** Valid excuses, from Education Code section 48205(a). */
export const excuses = [
  "Illness or mental health",
  "Quarantine",
  "Medical or dental appointment",
  "Funeral or grieving",
  "Jury duty",
  "Student's own child is ill",
  "Personal reasons approved by principal",
  "Election precinct board",
  "Family member on active duty",
  "Naturalization ceremony",
  "Cultural ceremony or event",
  "Civic or political event",
  "Family death or victim services",
  "Military entrance processing",
  "Administrator's discretion",
];

/** Middle and high schools record attendance for each of these periods. */
export const PERIODS = [1, 2, 3, 4, 5, 6];
export const hasPeriods = (grade: string) => Number(grade) >= 6;
