/** The groups people can be in. Used by both the browser and the server. */
export const groups = {
  admin: { label: "Admin", sees: "Everything, including users and settings" },
  district: { label: "District staff", sees: "All schools" },
  office: { label: "School office", sees: "Only the schools you choose" },
  teacher: { label: "Teacher", sees: "Only students in their current classes" },
} as const;
export type Group = keyof typeof groups;

export const isGroup = (value: unknown): value is Group =>
  typeof value === "string" && Object.hasOwn(groups, value);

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
    defaults: ["district", "office", "teacher"],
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
  },
  grades: {
    label: "Classes and grades",
    hint: "Schedule, grades and past years",
    needs: ["students"],
    defaults: ["district", "office", "teacher"],
  },
  attendance: {
    label: "Attendance",
    hint: "Absences and reasons, rates and charts",
    needs: ["students"],
    defaults: ["district", "office", "teacher"],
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
  },
  reports: {
    label: "State reports",
    hint: "PDF reports and the CALPADS file",
    needs: ["students", "attendance"],
    defaults: ["district", "office"],
    never: ["teacher"],
  },
  edit_students: {
    label: "Students",
    hint: "Add and edit students, enrollments, guardians and photos",
    changes: true,
    needs: ["students", "personal", "guardians"],
    defaults: ["office"],
    never: ["teacher"],
  },
  edit_documents: {
    label: "Documents",
    hint: "Upload and delete files",
    changes: true,
    needs: ["students", "documents"],
    defaults: ["office"],
  },
  take_attendance: {
    label: "Daily attendance",
    hint: "Take and correct attendance",
    changes: true,
    needs: ["students", "attendance"],
    defaults: ["office", "teacher"],
  },
  edit_schools: {
    label: "Schools and state codes",
    hint: "Add schools and edit state codes",
    changes: true,
    needs: ["schools"],
    defaults: [],
    never: ["office", "teacher"],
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
