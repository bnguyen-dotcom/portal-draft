/** The groups people can be in. Used by both the browser and the server. */
export const groups = {
  admin: { label: "Admin", sees: "Everything, including users and settings" },
  district: { label: "District staff", sees: "All schools" },
  office: { label: "School office", sees: "Only the schools you choose" },
  teacher: { label: "Teacher", sees: "Only students in their current classes" },
  student: { label: "Student", sees: "Only their own record" },
  parent: { label: "Parent", sees: "Only their own children" },
} as const;
export type Group = keyof typeof groups;

export const isGroup = (value: unknown): value is Group =>
  typeof value === "string" && Object.hasOwn(groups, value);

/** Every group whose permissions an admin can change. */
export const editableGroups = [
  "district",
  "office",
  "teacher",
  "student",
  "parent",
] as const satisfies Group[];

const families: Group[] = ["student", "parent"];

/** Families never get pages about a whole school, such as attendance charts. */
export const isFamily = (group: Group | null) =>
  group !== null && families.includes(group);

/**
 * Admins also need a code from an authenticator app. District staff should
 * too before real students are added: it's off while the app is reviewed.
 */
export const needsTwoStep = (group: Group | null) => group === "admin";

type Details = {
  label: string;
  hint: string;
  changes?: boolean;
  /** Has no effect unless the person has these as well. */
  needs: string[];
  /** The groups that have it until an admin changes that. */
  defaults: Group[];
  /** Groups that can never have it. */
  never?: Group[];
};

export const permissions = {
  students: {
    label: "Students",
    hint: "Name, photo, ID, school, grade, status and enrollments",
    needs: [],
    defaults: ["district", "office", "teacher", ...families],
  },
  personal: {
    label: "Personal details",
    hint: "Birth date, gender, home language and address",
    needs: ["students"],
    defaults: ["district", "office"],
  },
  guardians: {
    label: "Guardians",
    hint: "Names, phone numbers and emails",
    needs: ["students"],
    defaults: ["district", "office", "teacher"],
    // One parent shouldn't get the other's contact details from here.
    never: families,
  },
  grades: {
    label: "Classes and grades",
    hint: "Schedule, grades and past years",
    needs: ["students"],
    defaults: ["district", "office", "teacher", ...families],
  },
  report_cards: {
    label: "Report cards",
    hint: "Download a PDF of one year's grades, with days absent if they can see attendance",
    needs: ["students", "grades"],
    defaults: ["district", "office", "teacher", ...families],
  },
  transcripts: {
    label: "Unofficial transcripts",
    hint: "Download a PDF of every high school class, grade and GPA",
    needs: ["students", "grades"],
    defaults: ["district", "office", ...families],
  },
  attendance: {
    label: "Attendance",
    hint: "Absences and reasons, rates and charts",
    needs: ["students"],
    defaults: ["district", "office", "teacher", ...families],
  },
  behavior: {
    label: "Behavior and support",
    hint: "Referrals, suspensions and interventions in Reports",
    needs: ["students"],
    defaults: ["district", "office"],
    never: families,
  },
  documents: {
    label: "Documents",
    hint: "Files uploaded for a student",
    needs: ["students"],
    defaults: ["district", "office"],
  },
  schools: {
    label: "Schools",
    hint: "The Schools tab",
    needs: [],
    defaults: ["district", "office"],
    never: families,
  },
  reports: {
    label: "State reports",
    hint: "PDF reports and the CALPADS file",
    needs: ["students", "attendance"],
    defaults: ["district", "office"],
    never: ["teacher", ...families],
  },
  messages: {
    label: "Messages",
    hint: "Write to people in the portal. Students and parents only reach their teachers and school office",
    changes: true,
    needs: [],
    defaults: ["district", "office", "teacher", ...families],
  },
  report_absences: {
    label: "Report absences",
    hint: "Tell the school office about an absence, with a doctor's note. The office decides if it's excused",
    changes: true,
    needs: ["students", "attendance"],
    defaults: ["parent"],
    never: ["district", "office", "teacher"],
  },
  edit_students: {
    label: "Students",
    hint: "Add and edit students, enrollments, guardians and photos",
    changes: true,
    needs: ["students", "personal", "guardians"],
    defaults: ["office"],
    never: ["teacher", ...families],
  },
  edit_documents: {
    label: "Documents",
    hint: "Upload and delete files",
    changes: true,
    needs: ["students", "documents"],
    defaults: ["office"],
    never: families,
  },
  take_attendance: {
    label: "Daily attendance",
    hint: "Take and correct attendance",
    changes: true,
    needs: ["students", "attendance"],
    defaults: ["office", "teacher"],
    never: families,
  },
  assign_classes: {
    label: "Assign classes",
    hint: "Choose students' teachers and classes, and set how many seats a class has",
    changes: true,
    needs: ["students", "grades"],
    defaults: ["office"],
    never: ["teacher", ...families],
  },
  manage_schedule: {
    label: "Classes, class times and events",
    hint: "Add and change classes and teachers, when classes meet, and school events, and plan next year",
    changes: true,
    needs: ["students", "grades"],
    defaults: ["district", "office"],
    never: ["teacher", ...families],
  },
  edit_calendar: {
    label: "Days off",
    hint: "Change school days and breaks for every school, which attendance counts",
    changes: true,
    needs: ["students", "grades"],
    defaults: ["district"],
    never: ["office", "teacher", ...families],
  },
  enter_grades: {
    label: "Enter grades",
    hint: "Assignments, scores, grades and comments in their own classes, until the term closes",
    changes: true,
    needs: ["students", "grades"],
    defaults: ["teacher"],
    // It only covers classes someone teaches.
    never: ["district", "office", ...families],
  },
  correct_grades: {
    label: "Correct grades and comments",
    hint: "Change a grade or a teacher's comment at any time, with a reason",
    changes: true,
    needs: ["students", "grades"],
    defaults: ["office"],
    never: ["teacher", ...families],
  },
  edit_schools: {
    label: "Schools and state codes",
    hint: "Add schools and edit state codes",
    changes: true,
    needs: ["schools"],
    defaults: [],
    never: ["office", "teacher", ...families],
  },
} satisfies Record<string, Details>;
export type Permission = keyof typeof permissions;

export const permissionNames = Object.keys(permissions) as Permission[];
export const permissionDetails = (name: Permission): Details =>
  permissions[name];

export const isAvailable = (group: Group, name: Permission) =>
  !permissionDetails(name).never?.includes(group);

export type Settings = Partial<Record<string, boolean>>;

/** What a group's setting is before looking at what else it needs. */
export const groupAllows = (group: Group, name: Permission, saved: Settings) =>
  isAvailable(group, name) &&
  (saved[name] ?? permissionDetails(name).defaults.includes(group));

/** Everything one person can do, from their group and their own exceptions. */
export function permissionsFor(
  group: Group | null,
  saved: Settings,
  overrides: Settings,
): Set<Permission> {
  if (!group) return new Set();
  if (group === "admin") return new Set(permissionNames);
  const isOn = (name: Permission) =>
    isAvailable(group, name) &&
    (overrides[name] ?? groupAllows(group, name, saved));
  return new Set(
    permissionNames.filter(
      (name) =>
        isOn(name) &&
        permissionDetails(name).needs.every((need) => isOn(need as Permission)),
    ),
  );
}
