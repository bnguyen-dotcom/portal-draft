import { canSeeSchedules } from "../../lib/access";
import { can, type User } from "../../lib/session";

/** Whether someone can change classes, teachers and events at their schools. */
export const canManageSchedule = (user: User) =>
  can(user, "manage_schedule") && canSeeSchedules(user);

/** Whether someone can change when classes meet at the schools they see. */
export const canChangeTimes = (user: User) =>
  canManageSchedule(user) || can(user, "edit_schools");

/** Days off belong to a whole district, so only people who see all of it. */
export const canChangeDays = (user: User) =>
  can(user, "edit_calendar") &&
  canSeeSchedules(user) &&
  user.scope.type === "all";
