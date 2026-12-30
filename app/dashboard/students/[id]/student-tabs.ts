import { isFamily } from "../../../lib/permissions";
import { can, type User } from "../../../lib/session";
import { type StudentTab, tabPath } from "./tab-paths";

/** The tabs of a student's record that this person may open. */
export function tabsFor(user: User): StudentTab[] {
  const tabs: StudentTab[] = [];
  if (can(user, "grades")) {
    if (isFamily(user.group)) tabs.push("");
    tabs.push("classes", "grades");
  }
  if (can(user, "attendance")) tabs.push("attendance");
  return [...tabs, "profile"];
}

/** Where a student's record opens for this person. */
export const studentPath = (user: User, id: string) =>
  tabPath(id, tabsFor(user)[0]);
