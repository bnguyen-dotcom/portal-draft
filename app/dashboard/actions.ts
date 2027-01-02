"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import pg from "pg";
import { canSeeStudent, logAccess, visibleStudents } from "../lib/access";
import { query } from "../lib/db";
import { can, getUser, type User } from "../lib/session";
import { canAdd, forms, studentEditFields } from "./forms";
import { parseForm } from "./parse-form";
import { keepOnePrimary } from "./students/[id]/guardians/data";

export type FormState = {
  error: string;
  values: Record<string, string>;
  attempt: number;
};

function describeError(code: string | undefined) {
  switch (code) {
    case "23505":
      return "A record with that ID already exists.";
    case "23503":
      return "Those records don't match. Check that they're in the same district.";
    case "23P01":
      return "They're already enrolled on some of those days. End that enrollment on their profile first.";
    case "23514":
      return "The exit date can't be before the entry date.";
    case "22007":
    case "22008":
      return "One of the dates isn't valid.";
    default:
      return "Couldn't save. Please try again.";
  }
}

const NOT_ALLOWED = "You don't have permission to do that.";

/**
 * Checks a new record against the schools someone works at. Returns a message
 * if it belongs somewhere else.
 */
async function findScopeProblem(
  user: User,
  table: string,
  values: Record<string, string>,
  studentId: string | undefined,
) {
  const { scope } = user;
  if (scope.type === "all") return null;
  if (scope.type !== "schools") return NOT_ALLOWED;
  if (table === "students") {
    const { rows } = await query(
      `SELECT 1 FROM public.schools
       WHERE district_id = $1 AND school_id = ANY ($2::text[])`,
      [values.district_id, scope.schoolIds],
    );
    return rows.length > 0 ? null : "Choose your own district.";
  }
  if (!studentId) return NOT_ALLOWED;
  if (table === "enrollments" && !scope.schoolIds.includes(values.school_id)) {
    return "You can only enroll students in your own school.";
  }
  if (await canSeeStudent(user, studentId)) return null;
  if (table === "enrollments") {
    // Someone who has left their last school can be enrolled in a new one.
    const { rows } = await query(
      `SELECT 1 FROM public.enrollments
       WHERE student_uuid = $1 AND exit_date IS NULL`,
      [studentId],
    );
    if (rows.length === 0) return null;
    return "That student is still enrolled at another school. Ask that school to end the enrollment first.";
  }
  return "That student isn't at your school.";
}

/** The page that shows a new record. */
function newRecordPath(table: string, row: Record<string, string>) {
  switch (table) {
    case "students":
      return `/dashboard/students/${row.id}/profile`;
    case "enrollments":
    case "guardians":
      return `/dashboard/students/${row.student_uuid}/profile`;
    case "schools":
      return `/dashboard/schools/${encodeURIComponent(row.school_id)}`;
    default:
      return `/dashboard/tables?table=${table}`;
  }
}

export async function addRecord(
  table: string,
  previous: FormState,
  formData: FormData,
): Promise<FormState> {
  // Actions can be called directly, so check the session here as well.
  const user = await getUser();
  if (!user) redirect("/");

  if (!Object.hasOwn(forms, table)) {
    return { ...previous, error: "Unknown form." };
  }
  if (!canAdd(user, table)) return { ...previous, error: NOT_ALLOWED };
  const form = forms[table];
  const parsed = parseForm(form.fields, formData);
  const { values } = parsed;
  const fail = (error: string): FormState => ({
    error,
    values,
    attempt: previous.attempt + 1,
  });
  if (parsed.error) return fail(parsed.error);

  const columns: string[] = [];
  const params: unknown[] = [];
  for (const [name, value] of Object.entries(parsed.columns)) {
    if (value === null) continue; // Left out, so the column uses its default.
    if (form.belongsToStudent && name === "student_id") continue;
    columns.push(name);
    params.push(value);
  }

  if (form.tracksUser) {
    columns.push("updated_by");
    params.push(user.username);
  }

  let studentId: string | undefined;
  if (form.belongsToStudent) {
    try {
      const { rows } = await query<{ id: string; district_id: string }>(
        "SELECT id, district_id FROM public.students WHERE student_id = $1 LIMIT 2",
        [values.student_id],
      );
      if (rows.length === 0) return fail("No student has that ID.");
      if (rows.length > 1) {
        return fail("More than one district has a student with that ID.");
      }
      studentId = rows[0].id;
      columns.push("student_uuid", "district_id");
      params.push(rows[0].id, rows[0].district_id);
    } catch (error) {
      const { code } = error as { code?: string };
      console.error("Student lookup failed:", code ?? "no error code");
      return fail(describeError(code));
    }
  }

  try {
    const problem = await findScopeProblem(user, table, values, studentId);
    if (problem) return fail(problem);
  } catch (error) {
    const { code } = error as { code?: string };
    console.error("Checking a new record failed:", code ?? "no error code");
    return fail(describeError(code));
  }

  // Table and column names come from forms.ts, never from the request.
  const placeholders = params.map((_, index) => `$${index + 1}`);
  const columnList = columns
    .map((name) => pg.escapeIdentifier(name))
    .join(", ");
  let path: string;
  try {
    const { rows } = await query<Record<string, string>>(
      `INSERT INTO public.${pg.escapeIdentifier(table)} (${columnList})
       VALUES (${placeholders.join(", ")}) RETURNING *`,
      params,
    );
    path = newRecordPath(table, rows[0]);
    if (table === "enrollments" && !rows[0].exit_date) {
      // Someone who left and came back.
      await query(
        `UPDATE public.students SET status = 'Active', updated_by = $2
         WHERE id = $1 AND status <> 'Active'`,
        [studentId, user.username],
      );
    }
    if (table === "guardians" && parsed.columns.is_primary) {
      await keepOnePrimary(rows[0].guardian_id, user.username);
    }
    await logAccess(user, form.title, {
      studentId: table === "students" ? rows[0].id : studentId,
    });
  } catch (error) {
    // Log the code only: the full error can contain student details.
    const { code } = error as { code?: string };
    console.error(`Adding to ${table} failed:`, code ?? "no error code");
    return fail(describeError(code));
  }

  revalidatePath("/dashboard", "layout");
  redirect(path);
}

/**
 * Saves changes to a student. `version` is the record's updated_at when the
 * form was opened, so one person can't silently overwrite another's changes.
 */
export async function updateStudent(
  id: string,
  version: string,
  previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await getUser();
  if (!user) redirect("/");

  const { values, columns, error } = parseForm(studentEditFields, formData);
  const fail = (message: string): FormState => ({
    error: message,
    values,
    attempt: previous.attempt + 1,
  });
  if (!can(user, "edit_students")) return fail(NOT_ALLOWED);
  if (error) return fail(error);

  // Column names come from forms.ts, never from the request.
  const changes = Object.entries({ ...columns, updated_by: user.username });
  const assignments = changes
    .map(([name], index) => `${pg.escapeIdentifier(name)} = $${index + 3}`)
    .join(", ");
  const params: unknown[] = [id, version, ...changes.map(([, value]) => value)];
  try {
    if (values.status !== "Active" && (await canSeeStudent(user, id))) {
      // Changing only the status would leave them counted as attending.
      const open = await query(
        `SELECT 1 FROM public.enrollments e
         JOIN public.students s ON s.id = e.student_uuid
         WHERE s.id = $1 AND e.exit_date IS NULL AND s.status <> $2`,
        [id, values.status],
      );
      if (open.rows.length > 0) {
        return fail(
          "They're still enrolled. End their enrollment at the bottom of their profile, and their status changes with it.",
        );
      }
    }
    const { rows } = await query(
      `UPDATE public.students s SET ${assignments}
       WHERE id = $1 AND updated_at = $2::timestamptz
         AND ${visibleStudents(user, "s.id", params)} RETURNING id`,
      params,
    );
    if (rows.length === 0) {
      return fail(
        "This record changed since you opened it. Reload the page and try again.",
      );
    }
    await logAccess(user, "Edited student", { studentId: id });
  } catch (caught) {
    const { code } = caught as { code?: string };
    console.error("Updating a student failed:", code ?? "no error code");
    return fail(describeError(code));
  }

  revalidatePath("/dashboard", "layout");
  redirect(`/dashboard/students/${id}/profile`);
}
