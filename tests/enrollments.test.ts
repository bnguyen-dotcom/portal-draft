import { beforeEach, describe, expect, test } from "vitest";
import { addRecord } from "../app/dashboard/actions";
import {
  removeEnrollment,
  updateEnrollment,
} from "../app/dashboard/students/[id]/enrollments/actions";
import { students, THIS_YEAR } from "./database";
import { as, emptyForm, form, outcome, sql } from "./helpers";

const NOT_ALLOWED = "You don't have permission to change this enrollment.";
const savedFor = (student: string) =>
  `Went to /dashboard/students/${student}/profile`;

type Enrollment = {
  student_uuid: string;
  version: string;
  entry_date: string;
  grade_level: string;
  exit_date: string | null;
  exit_reason: string | null;
};

const find = async (id: string) =>
  (
    await sql<Enrollment>(
      `SELECT *, updated_at::text AS version FROM enrollments
       WHERE enrollment_id = $1`,
      [id],
    )
  )[0];

/** Changes some of an enrollment's fields, as its form would. */
async function change(
  person: string,
  id: string,
  values: Record<string, string>,
  version?: string,
) {
  const now = await find(id);
  return outcome(
    await as(person, () =>
      updateEnrollment(
        now.student_uuid,
        id,
        version ?? now.version,
        emptyForm,
        form({
          entry_date: now.entry_date,
          grade_level: now.grade_level,
          exit_date: now.exit_date ?? "",
          exit_reason: now.exit_reason ?? "",
          ...values,
        }),
      ),
    ),
  );
}

const lastDay = {
  exit_date: "2026-11-20",
  exit_reason: "Moved out of district",
};

const stateOf = async (student: string) =>
  (
    await sql<{ status: string; left_on: string | null }>(
      `SELECT s.status, g.left_on FROM students s
       JOIN student_classes g ON g.student_uuid = s.id
       JOIN classes c USING (class_id)
       WHERE s.id = $1 AND c.school_year = $2`,
      [student, THIS_YEAR],
    )
  )[0];

beforeEach(async () => {
  // Ana is enrolled, whatever the last test did.
  await change("admin", "ana", { exit_date: "", exit_reason: "" });
  await sql("DELETE FROM enrollment_changes");
});

describe("ending an enrollment", () => {
  test("ends their classes and changes their status", async () => {
    expect(await change("northOffice", "ana", lastDay)).toBe(
      savedFor(students.ana),
    );
    expect(await stateOf(students.ana)).toEqual({
      status: "Transferred",
      left_on: "2026-11-20",
    });
  });

  test("can be undone", async () => {
    await change("northOffice", "ana", lastDay);
    await change("northOffice", "ana", { exit_date: "", exit_reason: "" });
    expect(await stateOf(students.ana)).toEqual({
      status: "Active",
      left_on: null,
    });
  });

  test("keeps what it was before", async () => {
    await change("northOffice", "ana", lastDay);
    const [saved] = await sql<{ old_values: object; changed_by: string }>(
      "SELECT old_values, changed_by FROM enrollment_changes",
    );
    expect(saved.changed_by).toBe("northOffice");
    expect(saved.old_values).toMatchObject({ exit_date: null });
  });

  test.each([
    ["no reason", { exit_date: "2026-11-20" }],
    ["before the first day", { ...lastDay, exit_date: "2026-08-01" }],
    ["in the future", { ...lastDay, exit_date: "2026-12-15" }],
    ["not a real day", { ...lastDay, exit_date: "2026-02-31" }],
  ])("refuses a last day with %s", async (_name, values) => {
    const result = await change("northOffice", "ana", values);
    expect(result).not.toBe(savedFor(students.ana));
    expect((await find("ana")).exit_date).toBeNull();
  });

  test("one person can't overwrite another's change", async () => {
    const { version } = await find("ana");
    await change("northOffice", "ana", { grade_level: "7" });
    expect(await change("admin", "ana", lastDay, version)).toMatch(
      /changed since you opened it/,
    );
    await change("northOffice", "ana", { grade_level: "8" });
  });
});

describe("who can change enrollments", () => {
  test.each(["district", "southOffice", "tess", "ana", "gus", "newcomer"])(
    "%s can't at North",
    async (person) => {
      expect(await change(person, "ana", lastDay)).toBe(NOT_ALLOWED);
    },
  );

  test("the office can't change earlier years, but an admin can", async () => {
    const values = { exit_date: "2026-06-04" };
    expect(await change("northOffice", "ana-last-year", values)).toBe(
      NOT_ALLOWED,
    );
    expect(await change("admin", "ana-last-year", values)).toBe(
      savedFor(students.ana),
    );
  });
});

describe("enrolling", () => {
  const enroll = async (person: string, studentId: string, day: string) =>
    outcome(
      await as(person, () =>
        addRecord(
          "enrollments",
          emptyForm,
          form({
            student_id: studentId,
            school_id: "south",
            school_year: THIS_YEAR,
            grade_level: "8",
            entry_date: day,
          }),
        ),
      ),
    );

  test("nobody can be at two schools on the same day", async () => {
    expect(await enroll("southOffice", "0000000001", "2026-11-23")).toMatch(
      /still enrolled at another school/,
    );
    expect(await enroll("admin", "0000000001", "2026-11-23")).toMatch(
      /already enrolled/,
    );
  });

  test("a new school can enroll them once the last one has ended it", async () => {
    await change("northOffice", "ben", {
      exit_date: "2026-11-20",
      exit_reason: "Moved to another school in this district",
    });
    expect(await enroll("southOffice", "0000000002", "2026-11-20")).toMatch(
      /already enrolled/,
    );
    expect(await enroll("southOffice", "0000000002", "2026-11-23")).toBe(
      savedFor(students.ben),
    );
  });
});

test("an enrollment with classes can't be removed", async () => {
  const result = await as("northOffice", () =>
    removeEnrollment(students.ana, "ana"),
  );
  expect(outcome(result)).toMatch(/can't be removed/);
  expect(await find("ana")).toBeDefined();
});
