"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import pg from "pg";
import { query } from "../lib/db";
import { getUser } from "../lib/session";
import { forms, studentEditFields } from "./forms";
import { parseForm } from "./parse-form";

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
    case "23514":
      return "The exit date can't be before the entry date.";
    case "22007":
    case "22008":
      return "One of the dates isn't valid.";
    default:
      return "Couldn't save. Please try again.";
  }
}

/** The page that shows a new record. */
function newRecordPath(table: string, row: Record<string, string>) {
  switch (table) {
    case "students":
      return `/dashboard/students/${row.id}`;
    case "enrollments":
    case "guardians":
      return `/dashboard/students/${row.student_uuid}`;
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
      columns.push("student_uuid", "district_id");
      params.push(rows[0].id, rows[0].district_id);
    } catch (error) {
      const { code } = error as { code?: string };
      console.error("Student lookup failed:", code ?? "no error code");
      return fail(describeError(code));
    }
  }

  // Table and column names come from forms.ts, never from the request.
  const placeholders = params.map((_, index) => `$${index + 1}`);
  const columnList = columns.map((name) => pg.escapeIdentifier(name)).join(", ");
  let path: string;
  try {
    const { rows } = await query<Record<string, string>>(
      `INSERT INTO public.${pg.escapeIdentifier(table)} (${columnList})
       VALUES (${placeholders.join(", ")}) RETURNING *`,
      params,
    );
    path = newRecordPath(table, rows[0]);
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
  if (error) return fail(error);

  // Column names come from forms.ts, never from the request.
  const changes = Object.entries({ ...columns, updated_by: user.username });
  const assignments = changes
    .map(([name], index) => `${pg.escapeIdentifier(name)} = $${index + 3}`)
    .join(", ");
  try {
    const { rows } = await query(
      `UPDATE public.students SET ${assignments}
       WHERE id = $1 AND updated_at = $2::timestamptz RETURNING id`,
      [id, version, ...changes.map(([, value]) => value)],
    );
    if (rows.length === 0) {
      return fail(
        "This record changed since you opened it. Reload the page and try again.",
      );
    }
  } catch (caught) {
    const { code } = caught as { code?: string };
    console.error("Updating a student failed:", code ?? "no error code");
    return fail(describeError(code));
  }

  revalidatePath("/dashboard", "layout");
  redirect(`/dashboard/students/${id}`);
}
