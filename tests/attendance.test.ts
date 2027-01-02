import { beforeEach, describe, expect, test } from "vitest";
import { saveRoll } from "../app/dashboard/attendance/actions";
import { loadClassDays } from "../app/dashboard/attendance/missing/data";
import {
  daysAbsent,
  isChronicallyAbsent,
  loadSummaries,
} from "../app/lib/attendance";
import { loadUser } from "../app/lib/session";
import { classes, LAST_YEAR, students, THIS_YEAR } from "./database";
import { as, outcome, sql } from "./helpers";

const DAY = "2026-11-02";
const SATURDAY = "2026-11-07";
const NOT_ALLOWED = "You can't take attendance for these students.";
const NOT_SAVED = /Someone else changed this list, or a student isn't enrolled/;

type Roll = Parameters<typeof saveRoll>[0];

const mark = (id: string, kind: string, more = {}) => ({
  student_uuid: id,
  kind,
  reason: "",
  periods: [],
  old_kind: "present",
  ...more,
});

/** Takes attendance for North's grade 8, unless told otherwise. */
const take = async (person: string, roll: Partial<Roll> = {}) =>
  outcome(
    await as(person, () =>
      saveRoll({
        schoolId: "north",
        grade: "8",
        day: DAY,
        changes: [],
        ...roll,
      }),
    ),
  );

const absences = () =>
  sql<{ student_uuid: string; kind: string }>(
    "SELECT student_uuid, kind FROM absences ORDER BY student_uuid, day",
  );

beforeEach(async () => {
  await sql("DELETE FROM absences");
  await sql("DELETE FROM attendance_changes");
  await sql("DELETE FROM attendance_rolls");
  await sql("DELETE FROM attendance_class_rolls");
});

describe("taking attendance", () => {
  test("saves an absence and who changed it", async () => {
    const changes = [mark(students.ana, "unexcused")];
    expect(await take("northOffice", { changes })).toBe("Saved");
    expect(await absences()).toEqual([
      { student_uuid: students.ana, kind: "unexcused" },
    ]);
    expect(
      await sql(
        "SELECT old_kind, new_kind, changed_by FROM attendance_changes",
      ),
    ).toEqual([
      { old_kind: "present", new_kind: "unexcused", changed_by: "northOffice" },
    ]);
  });

  test("marking someone present again removes the absence", async () => {
    await take("northOffice", { changes: [mark(students.ana, "unexcused")] });
    const back = [mark(students.ana, "present", { old_kind: "unexcused" })];
    expect(await take("northOffice", { changes: back })).toBe("Saved");
    expect(await absences()).toEqual([]);
  });

  test("one person can't overwrite another's change", async () => {
    await take("northOffice", { changes: [mark(students.ana, "unexcused")] });
    // This list was opened before that, so it still says present.
    const late = [mark(students.ana, "excused", { reason: "Illness" })];
    expect(await take("admin", { changes: late })).not.toBe("Saved");
    expect((await absences())[0].kind).toBe("unexcused");
  });

  test.each(["district", "southOffice", "ana", "gus", "hal", "newcomer"])(
    "%s can't for North",
    async (person) => {
      expect(await take(person)).toBe(NOT_ALLOWED);
    },
  );

  test("a teacher can for their own class only", async () => {
    const classId = String(classes.tess);
    const own = {
      grade: "",
      classId,
      changes: [mark(students.ana, "unexcused")],
    };
    expect(await take("tess", own)).toBe("Saved");
    expect(
      await take("tess", { grade: "", classId: String(classes.theo) }),
    ).toBe(NOT_ALLOWED);
    expect(
      await take("tess", { changes: [mark(students.ben, "unexcused")] }),
    ).toMatch(NOT_SAVED);
  });

  test("saves nothing if one student isn't enrolled there that day", async () => {
    const changes = [
      mark(students.ana, "unexcused"),
      mark(students.dee, "unexcused"), // She had moved to South by then.
    ];
    expect(await take("northOffice", { changes })).toMatch(NOT_SAVED);
    expect(await absences()).toEqual([]);
    expect(await take("northOffice", { changes, day: "2026-09-15" })).toBe(
      "Saved",
    );
  });

  test("refuses weekends and days to come", async () => {
    expect(await take("northOffice", { day: SATURDAY })).toMatch(NOT_SAVED);
    expect(await take("northOffice", { day: "2026-12-15" })).toBe(
      "That day hasn't happened yet.",
    );
  });
});

describe("attendance sent to the state", () => {
  const summaryOf = async (student: string, schoolYear = THIS_YEAR) => {
    const rows = await loadSummaries({
      districtId: "D",
      schoolYear,
      studentId: student,
      to: "2026-12-01",
    });
    return rows;
  };
  const schoolDays = async (from: string, to: string) =>
    (
      await sql<{ days: number }>(
        `SELECT count(*)::int AS days FROM school_days
         WHERE day BETWEEN $1 AND $2`,
        [from, to],
      )
    )[0].days;

  test("counts only the days someone was enrolled", async () => {
    const [ana] = await summaryOf(students.ana);
    expect(ana.expected).toBe(await schoolDays("2026-08-13", "2026-12-01"));
    const dee = await summaryOf(students.dee);
    // Each day once, though she was at two schools.
    expect(dee.reduce((sum, row) => sum + row.expected, 0)).toBe(ana.expected);
  });

  test("counts each year on its own", async () => {
    await sql(
      `INSERT INTO absences (student_uuid, day, kind)
       VALUES ($1, '2025-09-02', 'unexcused'), ($1, '2026-09-02', 'unexcused')`,
      [students.ana],
    );
    const [now] = await summaryOf(students.ana);
    const [before] = await summaryOf(students.ana, LAST_YEAR);
    expect([daysAbsent(now), daysAbsent(before)]).toEqual([1, 1]);
  });

  test("calls 10% of days missed chronically absent", async () => {
    const [{ expected }] = await summaryOf(students.ana);
    const miss = (days: number) =>
      sql(
        `INSERT INTO absences (student_uuid, day, kind)
         SELECT $1, day, 'unexcused' FROM school_days
         WHERE school_year = $2 ORDER BY day LIMIT $3
         ON CONFLICT DO NOTHING`,
        [students.ana, THIS_YEAR, days],
      );
    const limit = Math.ceil(expected / 10);
    await miss(limit - 1);
    expect(isChronicallyAbsent((await summaryOf(students.ana))[0])).toBe(false);
    await miss(limit);
    expect(isChronicallyAbsent((await summaryOf(students.ana))[0])).toBe(true);
  });
});

describe("classes that haven't taken attendance", () => {
  const missing = async (person: string, day = DAY) => {
    const user = await loadUser(person);
    const days = await loadClassDays(user!, { day });
    return days
      .filter((item) => item.missing > 0)
      .map((item) => String(item.class_id))
      .sort();
  };

  test("lists each class until it's taken", async () => {
    expect(await missing("admin")).toEqual(["1", "2", "3"]);
    await take("tess", { grade: "", classId: String(classes.tess) });
    expect(await missing("admin")).toEqual(["2", "3"]);
    // The office takes the whole grade at once.
    await take("northOffice");
    expect(await missing("admin")).toEqual(["3"]);
  });

  test("shows people their own schools and classes", async () => {
    expect(await missing("northOffice")).toEqual(["1", "2"]);
    expect(await missing("tess")).toEqual(["1"]);
    expect(await missing("gus")).toEqual([]);
  });

  test("is empty when there's no school", async () => {
    expect(await missing("admin", SATURDAY)).toEqual([]);
  });
});
