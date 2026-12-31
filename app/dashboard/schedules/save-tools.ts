import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { visibleSchools } from "../../lib/access";
import { query } from "../../lib/db";
import { getUser, type User } from "../../lib/session";
import { isUuid } from "../../lib/uuid";
import type { SaveState } from "../grades/actions";
import { canManageSchedule } from "./access";

// What the actions that change classes share.

export const failed = (message: string): SaveState => ({
  message,
  isError: true,
});
export const NOT_ALLOWED = "You can't change this school.";
const CHANGED = "Someone else changed this. Reload the page and try again.";

export function done(message: string): SaveState {
  revalidatePath("/dashboard", "layout");
  return { message, isError: false };
}

// Actions can be called directly, so each one checks who is calling.
export async function requireSignedIn() {
  const user = await getUser();
  if (!user) redirect("/");
  return user;
}

export async function canManage(user: User, schoolId: unknown) {
  if (typeof schoolId !== "string") return false;
  if (!canManageSchedule(user)) return false;
  const params: unknown[] = [schoolId];
  const { rows } = await query(
    `SELECT 1 FROM public.schools s WHERE s.school_id = $1
       AND ${visibleSchools(user, "s.school_id", params)}`,
    params,
  );
  return rows.length > 0;
}

/** Runs a save, turning a problem into a message. */
export async function save<State extends SaveState>(
  name: string,
  run: () => Promise<State>,
): Promise<State | SaveState> {
  try {
    return await run();
  } catch (error) {
    const { code, constraint } = error as {
      code?: string;
      constraint?: string;
    };
    // Someone else took the same teacher or room at the same moment.
    if (code === "23505") {
      if (constraint?.startsWith("planned_places")) return failed(CHANGED);
      return failed(
        constraint?.endsWith("classes_room_idx") ? ROOM_TAKEN : TEACHER_TAKEN,
      );
    }
    console.error(`${name} failed:`, code ?? "no error code");
    return failed("Couldn't save. Please try again.");
  }
}
const ROOM_TAKEN = "Another class already uses that room then.";
const TEACHER_TAKEN = "That teacher already has a class then.";

export const read = (formData: FormData, name: string) =>
  String(formData.get(name) ?? "")
    .replace(/\s+/g, " ")
    .trim();

/** Reads where and when a class meets, or says what's wrong with it. */
export function readPlace(formData: FormData) {
  const teacher = read(formData, "teacher");
  const room = read(formData, "room");
  if (!isUuid(teacher)) return { problem: "Choose a teacher." };
  if (room.length > 20) return { problem: "Rooms can be up to 20 characters." };
  return { teacher, room: room || null };
}
export const readPeriod = (formData: FormData) => {
  const period = Number(read(formData, "period"));
  return Number.isInteger(period) && period >= 1 && period <= 12
    ? period
    : null;
};

export type Checks = {
  exists: boolean;
  is_fresh: boolean;
  teacher_ok: boolean;
  teacher_free: boolean;
  room_free: boolean;
  clashes: number;
};

export function findProblem(checks: Partial<Checks> | undefined) {
  if (!checks || checks.exists === false) return "That class isn't here.";
  if (checks.is_fresh === false) return CHANGED;
  if (checks.teacher_ok === false) return "Choose a teacher at this school.";
  if (checks.teacher_free === false) return TEACHER_TAKEN;
  if (checks.room_free === false) return ROOM_TAKEN;
  if (checks.clashes) {
    return checks.clashes === 1
      ? "One of its students already has a class in that period."
      : `${checks.clashes} of its students already have a class in that period.`;
  }
  return null;
}
