// Used in the browser too, so this can't import anything about the session.

export type StudentTab = "" | "classes" | "grades" | "attendance" | "profile";

/** The last part of each tab's address. Overview is the record's own address. */
export const tabLabels: Record<StudentTab, string> = {
  "": "Overview",
  classes: "Classes",
  grades: "Grades",
  attendance: "Attendance",
  profile: "Profile",
};

export const tabPath = (id: string, tab: string) =>
  `/dashboard/students/${id}${tab && `/${tab}`}`;
