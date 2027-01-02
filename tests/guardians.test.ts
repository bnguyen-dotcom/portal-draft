import { expect, test } from "vitest";
import {
  removeGuardian,
  updateGuardian,
} from "../app/dashboard/students/[id]/guardians/actions";
import { canSeeStudent } from "../app/lib/access";
import { loadUser } from "../app/lib/session";
import { students } from "./database";
import { as, emptyForm, form, outcome, sql } from "./helpers";

const SAVED = `Went to /dashboard/students/${students.ana}/profile`;
const NOT_ALLOWED = "You don't have permission to change this guardian.";

const versionOf = async (id: string) =>
  (
    await sql<{ version: string }>(
      "SELECT updated_at::text AS version FROM guardians WHERE guardian_id = $1",
      [id],
    )
  )[0]?.version;

/** Saves Gus's entry for Ana. Without "on", a box isn't ticked. */
const save = async (person: string, values: Record<string, string>) => {
  const version = await versionOf("gus-ana");
  return outcome(
    await as(person, () =>
      updateGuardian(
        students.ana,
        "gus-ana",
        version,
        emptyForm,
        form({ first_name: "Gus", last_name: "G", ...values }),
      ),
    ),
  );
};

const gusSees = async (student: string) =>
  canSeeStudent((await loadUser("gus"))!, student);

test.each(["district", "southOffice", "tess", "ana", "gus", "newcomer"])(
  "%s can't change a guardian at North",
  async (person) => {
    expect(await save(person, { can_view_records: "on" })).toBe(NOT_ALLOWED);
  },
);

test("turning off access needs a reason, and works right away", async () => {
  expect(await save("northOffice", {})).toMatch(/Enter a reason/);
  expect(await gusSees(students.ana)).toBe(true);

  expect(await save("northOffice", { reason: "Court order" })).toBe(SAVED);
  expect(await gusSees(students.ana)).toBe(false);
  // It's only about this child.
  expect(await gusSees(students.cal)).toBe(true);

  expect(await sql("SELECT reason, changed_by FROM guardian_changes")).toEqual([
    { reason: "Court order", changed_by: "northOffice" },
  ]);
  await save("northOffice", { can_view_records: "on" });
  expect(await gusSees(students.ana)).toBe(true);
});

test("removing a guardian unlinks their account from that child", async () => {
  const version = await versionOf("gus-ana");
  const remove = (person: string) =>
    as(person, () => removeGuardian(students.ana, "gus-ana", version));
  expect(outcome(await remove("southOffice"))).toBe(NOT_ALLOWED);
  expect(outcome(await remove("northOffice"))).toBe(SAVED);
  expect(
    await sql("SELECT guardian_ids FROM portal_users WHERE username = 'gus'"),
  ).toEqual([{ guardian_ids: ["gus-cal"] }]);
  expect(await gusSees(students.ana)).toBe(false);
  expect(await gusSees(students.cal)).toBe(true);
});
