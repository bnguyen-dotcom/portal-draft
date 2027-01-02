import { describe, expect, test } from "vitest";
import { canSeeStudent } from "../app/lib/access";
import { getUser, loadUser } from "../app/lib/session";
import { updateStudent } from "../app/dashboard/actions";
import { students } from "./database";
import { as, emptyForm, everyone, form, outcome, sql } from "./helpers";

/** The students that someone's account can open. */
async function visibleTo(person: string) {
  const user = await loadUser(person);
  if (!user) return [];
  const names: string[] = [];
  for (const [name, id] of Object.entries(students)) {
    if (await canSeeStudent(user, id)) names.push(name);
  }
  return names;
}

describe("who can see which students", () => {
  test.each([
    ["admin", ["ana", "ben", "cal", "dee"]],
    ["district", ["ana", "ben", "cal", "dee"]],
    // Dee left North, so only the new school sees her.
    ["northOffice", ["ana", "ben"]],
    ["southOffice", ["cal", "dee"]],
    // Ben was in Tess's class last year, which doesn't count.
    ["tess", ["ana"]],
    ["ana", ["ana"]],
    ["gus", ["ana", "cal"]],
    // His access to Ben's records is off.
    ["hal", []],
    ["closed", []],
    ["newcomer", []],
  ])("%s sees %j", async (person, names) => {
    expect(await visibleTo(person)).toEqual(names);
  });

  test("a teacher stops seeing a student who leaves the class", async () => {
    const leave = (day: string | null) =>
      sql("UPDATE student_classes SET left_on = $1 WHERE student_uuid = $2", [
        day,
        students.ana,
      ]);
    await leave("2026-11-01");
    expect(await visibleTo("tess")).toEqual([]);
    await leave(null);
    expect(await visibleTo("tess")).toEqual(["ana"]);
  });
});

describe("what each group can do", () => {
  const canDo = async (permission: string) => {
    const people: string[] = [];
    for (const person of everyone) {
      const user = await loadUser(person);
      if (user?.permissions.has(permission as never)) people.push(person);
    }
    return people;
  };

  test("only admins and the school office edit students", async () => {
    expect(await canDo("edit_students")).toEqual([
      "mainAdmin",
      "admin",
      "northOffice",
      "southOffice",
    ]);
  });

  test("families never see guardians' contact details", async () => {
    await sql(
      `UPDATE portal_users SET overrides = '{"guardians": true}'
       WHERE username IN ('ana', 'gus')`,
    );
    const people = await canDo("guardians");
    expect(people).not.toContain("gus");
    expect(people).not.toContain("ana");
  });

  test("families never get to change records", async () => {
    await sql(
      `UPDATE portal_users SET overrides = '{"edit_students": true,
         "take_attendance": true}' WHERE username IN ('ana', 'gus')`,
    );
    expect(await canDo("edit_students")).not.toContain("gus");
    expect(await canDo("take_attendance")).not.toContain("ana");
    await sql("UPDATE portal_users SET overrides = '{}'");
  });
});

describe("signing in", () => {
  test("a closed account has no access", async () => {
    expect(await as("closed", getUser)).toBeNull();
  });

  test("an admin without an authenticator app is stopped", async () => {
    await sql("UPDATE portal_users SET mfa_at = NULL WHERE username = 'admin'");
    expect(await as("admin", getUser)).toBeNull();
    await sql(
      "UPDATE portal_users SET mfa_at = '2020-01-01' WHERE username = 'admin'",
    );
    expect(await as("admin", getUser)).toMatchObject({ group: "admin" });
  });
});

describe("editing a student directly", () => {
  const rename = async (person: string | null, id: string) => {
    const [student] = await sql<{ version: string; student_id: string }>(
      `SELECT student_id, updated_at::text AS version FROM students
       WHERE id = $1`,
      [id],
    );
    return outcome(
      await as(person, () =>
        updateStudent(
          id,
          student.version,
          emptyForm,
          form({
            student_id: student.student_id,
            first_name: "New",
            last_name: "Name",
            date_of_birth: "2013-03-04",
            status: "Active",
          }),
        ),
      ),
    );
  };

  test.each(["district", "tess", "ana", "gus", "newcomer"])(
    "%s can't",
    async (person) => {
      expect(await rename(person, students.ana)).toMatch(/permission/);
    },
  );

  test("the office can, but only at its own school", async () => {
    const saved = `Went to /dashboard/students/${students.ana}/profile`;
    expect(await rename("southOffice", students.ana)).not.toBe(saved);
    expect(
      await sql("SELECT 1 FROM students WHERE first_name = 'New'"),
    ).toEqual([]);
    expect(await rename("northOffice", students.ana)).toBe(saved);
  });

  test("nobody can without signing in", async () => {
    expect(await rename(null, students.ben)).toBe("Went to /");
  });
});
