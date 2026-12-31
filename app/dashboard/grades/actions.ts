"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { canSeeStudent, logAccess } from "../../lib/access";
import { query } from "../../lib/db";
import { assignmentKey, deleteFile } from "../../lib/documents";
import { today } from "../../lib/school-calendar";
import { can, getUser, type User } from "../../lib/session";
import { isUuid } from "../../lib/uuid";
import { isHandIn, MAX_INSTRUCTIONS, readLinks } from "../assignments/rules";
import { isId, loadClass, termState } from "./data";
import {
  type GradeTerm,
  isGradeTerm,
  isTerm,
  MAX_COMMENT,
  readGrade,
  readScore,
  termLabels,
} from "./rules";

export type SaveState = {
  message: string;
  isError: boolean;
  /** The assignment that was saved. */
  id?: string;
} | null;

const failed = (message: string): SaveState => ({ message, isError: true });
const saved = (message = "Saved."): SaveState => ({ message, isError: false });
const NOT_ALLOWED = "You can't change grades in this class.";
const CHANGED =
  "Someone else changed these grades, or the term has closed. Reload the page and try again.";
const COULD_NOT_SAVE = "Couldn't save. Please try again.";

const isDay = (day: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(day) &&
  !Number.isNaN(Date.parse(day)) &&
  new Date(day).toISOString().startsWith(day);

// Actions can be called directly, so each one checks who is calling.
async function requireSignedIn() {
  const user = await getUser();
  if (!user) redirect("/");
  return user;
}

const logError = (what: string, error: unknown) =>
  console.error(
    `${what} failed:`,
    (error as { code?: string }).code ?? "no error code",
  );

/**
 * Returns the class if its teacher can enter this term's grades now. With
 * `canPlan`, a term that hasn't started yet is fine too.
 */
async function loadEditable(
  user: User,
  classId: string,
  term: GradeTerm,
  canPlan = false,
) {
  if (!can(user, "enter_grades")) return NOT_ALLOWED;
  const item = await loadClass(user, classId);
  if (!item?.canEnter) return NOT_ALLOWED;
  const state = termState(item, term);
  const label = termLabels[term];
  if (state === "open" || (canPlan && state === "upcoming")) return item;
  if (state === "upcoming") return `${label} grades aren't open yet.`;
  if (state === "unset") {
    return "An admin needs to set this year's grading periods first.";
  }
  return `${label} grades are closed. Ask the school office if something needs correcting.`;
}

/**
 * The same rules in SQL, checked again as the changes save. $1 is the class, $2
 * the term, $3 the teacher's ids and $4 today's date.
 */
const isPlannable = (extra = "") => `EXISTS (
  SELECT 1 FROM public.classes c
  JOIN public.schools sc USING (school_id)
  JOIN public.grading_periods p
    ON p.district_id = sc.district_id AND p.school_year = c.school_year
  WHERE c.class_id = $1::bigint AND c.teacher_id = ANY ($3::uuid[])
    AND c.school_year = (SELECT max(school_year) FROM public.classes)
    AND p.term = CASE $2::text WHEN 'fall' THEN 'fall' ELSE 'spring' END
    AND $4::date <= p.closes_on ${extra})`;
const isEditable = isPlannable("AND $4::date >= p.from_day");
const editableParams = (user: User, classId: string, term: GradeTerm) => [
  classId,
  term,
  user.scope.type === "classes" ? user.scope.teacherIds : [],
  today(),
];

type ScoreChange = { student: string; value: string; old: string };

const isChangeList = (changes: unknown): changes is ScoreChange[] =>
  Array.isArray(changes) &&
  changes.length <= 500 &&
  changes.every(
    (item) =>
      isUuid(String(item?.student)) &&
      typeof item.value === "string" &&
      typeof item.old === "string",
  ) &&
  new Set(changes.map((item) => item.student)).size === changes.length;

/** Adds an assignment, or changes one if it has an id. */
export async function saveAssignment(
  classId: string,
  term: string,
  assignmentId: string | null,
  _previous: SaveState,
  formData: FormData,
): Promise<SaveState> {
  const user = await requireSignedIn();
  if (!isTerm(term) || (assignmentId !== null && !isId(assignmentId))) {
    return failed("That request isn't valid.");
  }
  const title = String(formData.get("title") ?? "").trim();
  const dueOn = String(formData.get("due_on") ?? "");
  if (!title || title.length > 100) {
    return failed("Enter a title of up to 100 characters.");
  }
  // Forms send line breaks as two characters, which would count twice.
  const instructions = String(formData.get("instructions") ?? "")
    .replaceAll("\r\n", "\n")
    .trim();
  if (instructions.length > MAX_INSTRUCTIONS) {
    return failed(`Instructions can be up to ${MAX_INSTRUCTIONS} characters.`);
  }
  const links = readLinks(
    formData.getAll("link_label").map(String),
    formData.getAll("link_url").map(String),
  );
  if (typeof links === "string") return failed(links);
  const handIn = formData.get("hand_in");
  if (!isHandIn(handIn)) return failed("Choose how students hand it in.");
  let savedId: string;
  try {
    const item = await loadEditable(user, classId, term, true);
    if (typeof item === "string") return failed(item);
    const period = item.periods.find((dates) => dates.term === term)!;
    if (!isDay(dueOn) || dueOn < period.from_day || dueOn > period.to_day) {
      return failed(
        `Choose a due date from ${period.from_day} to ${period.to_day}.`,
      );
    }
    const typed = String(formData.get("points") ?? "").trim();
    const points = item.scale === "1-4" ? 4 : Number(typed);
    if (
      item.scale === "percent" &&
      (!/^\d{1,4}(\.\d)?$/.test(typed) || points <= 0 || points > 1000)
    ) {
      return failed("Enter the points it's worth, from 0.5 to 1000.");
    }

    const params = [
      ...editableParams(user, classId, term),
      title,
      points,
      dueOn,
      user.username,
      instructions,
      JSON.stringify(links),
      handIn,
    ];
    const { rows } =
      assignmentId === null
        ? await query<{ assignment_id: string }>(
            `INSERT INTO public.assignments
               (class_id, term, title, points, due_on, updated_by,
                instructions, links, hand_in)
             SELECT $1::bigint, $2::text, $5, $6::numeric, $7::date, $8,
               $9, $10::jsonb, $11
             WHERE ${isPlannable()} RETURNING assignment_id`,
            params,
          )
        : await query<{ assignment_id: string }>(
            `UPDATE public.assignments a SET title = $5, points = $6::numeric,
               due_on = $7::date, updated_by = $8, updated_at = now(),
               instructions = $9, links = $10::jsonb, hand_in = $11
             WHERE a.assignment_id = $12::bigint AND a.class_id = $1::bigint
               AND a.term = $2::text AND ${isPlannable()}
               AND NOT EXISTS (SELECT 1 FROM public.assignment_scores s
                 WHERE s.assignment_id = a.assignment_id
                   AND s.score > $6::numeric)
             RETURNING assignment_id`,
            [...params, assignmentId],
          );
    if (rows.length === 0) {
      return failed(
        "Couldn't save that. If someone already scored more than the new points, change their score first.",
      );
    }
    savedId = String(rows[0].assignment_id);
    await logAccess(
      user,
      assignmentId === null ? "Added assignment" : "Changed assignment",
      { detail: `${item.course_name}, class ${classId}: ${title}` },
    );
  } catch (error) {
    logError("Saving an assignment", error);
    return failed(COULD_NOT_SAVE);
  }
  revalidatePath("/dashboard", "layout");
  return {
    message: assignmentId === null ? "Added." : "Saved.",
    isError: false,
    id: savedId,
  };
}

/** Deletes an assignment. The history keeps the scores it had. */
export async function deleteAssignment(
  classId: string,
  term: string,
  assignmentId: string,
): Promise<SaveState> {
  const user = await requireSignedIn();
  if (!isTerm(term) || !isId(assignmentId)) {
    return failed("That request isn't valid.");
  }
  try {
    const item = await loadEditable(user, classId, term, true);
    if (typeof item === "string") return failed(item);
    const { rows } = await query<{
      title: string;
      files: { id: string; student: string | null }[];
    }>(
      `WITH target AS (
         SELECT a.assignment_id, a.title FROM public.assignments a
         WHERE a.assignment_id = $5::bigint AND a.class_id = $1::bigint
           AND a.term = $2::text AND ${isPlannable()}
       ), logged AS (
         INSERT INTO public.grade_changes (class_id, student_uuid, item,
           old_value, new_value, reason, user_id, changed_by, assignment_id)
         SELECT $1::bigint, s.student_uuid, t.title,
           coalesce(s.status, s.score::float8::text), NULL,
           'Assignment deleted', $6, $7, t.assignment_id
         FROM target t JOIN public.assignment_scores s USING (assignment_id)
       ), deleted AS (
         DELETE FROM public.assignments a USING target t
         WHERE a.assignment_id = t.assignment_id
       )
       SELECT title, coalesce((
         SELECT jsonb_agg(jsonb_build_object('id', f.file_id,
           'student', f.student_uuid))
         FROM public.assignment_files f JOIN target USING (assignment_id)
       ), '[]') AS files FROM target`,
      [
        ...editableParams(user, classId, term),
        assignmentId,
        user.id,
        user.username,
      ],
    );
    if (rows.length === 0) return failed(CHANGED);
    // Nothing lists them any more, so one that stays behind is only reported.
    for (const { id, student } of rows[0].files) {
      await deleteFile(assignmentKey(assignmentId, student, id)).catch(
        (error) => logError("Deleting an assignment's file", error),
      );
    }
    await logAccess(user, "Deleted assignment", {
      detail: `${item.course_name}, class ${classId}: ${rows[0].title}`,
    });
  } catch (error) {
    logError("Deleting an assignment", error);
    return failed("Couldn't delete it. Please try again.");
  }
  revalidatePath("/dashboard", "layout");
  redirect(`/dashboard/grades/${classId}?term=${term}`);
}

/** Saves the scores that changed on one assignment, and logs each one. */
export async function saveScores(
  assignmentId: string,
  changes: ScoreChange[],
): Promise<SaveState> {
  const user = await requireSignedIn();
  if (!isId(String(assignmentId)) || !isChangeList(changes)) {
    return failed("That request isn't valid.");
  }
  if (changes.length === 0) return saved("Nothing changed.");
  try {
    const { rows: found } = await query<{
      class_id: string;
      term: GradeTerm;
      title: string;
      points: number;
    }>(
      `SELECT class_id, term, title, points::float8 AS points
       FROM public.assignments WHERE assignment_id = $1`,
      [assignmentId],
    );
    if (found.length === 0) return failed("That assignment was deleted.");
    const { class_id: classId, term, title, points } = found[0];
    const item = await loadEditable(user, classId, term);
    if (typeof item === "string") return failed(item);

    const input = changes.map((change) => ({
      ...change,
      value: readScore(change.value, item.scale, points),
    }));
    if (input.some(({ value }) => value === null)) {
      return failed(
        item.scale === "1-4"
          ? "Scores in this class are 1, 2, 3 or 4."
          : `Scores must be from 0 to ${points}, with at most one decimal.`,
      );
    }

    // One statement, so it all saves with its history or none of it does.
    const { rows } = await query<{ ok: boolean }>(
      `WITH input AS (
         SELECT * FROM jsonb_to_recordset($6::jsonb)
           AS x(student uuid, value text, old text)
       ), checked AS (
         SELECT ${isEditable} AND NOT EXISTS (
           SELECT 1 FROM input i
           LEFT JOIN public.assignment_scores s
             ON s.assignment_id = $5::bigint AND s.student_uuid = i.student
           WHERE coalesce(s.status, s.score::float8::text, '') <> i.old
             OR NOT EXISTS (SELECT 1 FROM public.student_classes g
               WHERE g.class_id = $1::bigint AND g.student_uuid = i.student
                 AND g.left_on IS NULL)
         ) AS ok
       ), logged AS (
         INSERT INTO public.grade_changes (class_id, student_uuid, item,
           old_value, new_value, user_id, changed_by, assignment_id)
         SELECT $1::bigint, student, $7, nullif(old, ''), nullif(value, ''),
           $8, $9, $5::bigint
         FROM input, checked WHERE ok AND value <> old
       ), removed AS (
         DELETE FROM public.assignment_scores s USING input i, checked
         WHERE ok AND i.value = '' AND s.assignment_id = $5::bigint
           AND s.student_uuid = i.student
       ), written AS (
         INSERT INTO public.assignment_scores
           (assignment_id, student_uuid, score, status)
         SELECT $5::bigint, student,
           CASE WHEN value NOT IN ('missing', 'excused') THEN value::numeric END,
           CASE WHEN value IN ('missing', 'excused') THEN value END
         FROM input, checked WHERE ok AND value <> ''
         ON CONFLICT (assignment_id, student_uuid) DO UPDATE SET
           score = excluded.score, status = excluded.status
       )
       SELECT ok FROM checked`,
      [
        ...editableParams(user, classId, term),
        assignmentId,
        JSON.stringify(input),
        title,
        user.id,
        user.username,
      ],
    );
    if (!rows[0].ok) return failed(CHANGED);
    await logAccess(user, "Entered scores", {
      detail: `${item.course_name}, class ${classId}: ${title}, ${changes.length} changed`,
    });
  } catch (error) {
    logError("Saving scores", error);
    return failed(COULD_NOT_SAVE);
  }
  revalidatePath("/dashboard", "layout");
  return saved();
}

const columns = {
  fall: "fall_grade",
  spring: "spring_grade",
  final: "final_grade",
} as const;

/** Changes grades and logs each one. `allowed` is an SQL condition. */
async function writeGrades(
  user: User,
  term: GradeTerm,
  allowed: string,
  params: unknown[],
  input: { student: string; value: number | null; old: string }[],
  reason: string | null,
) {
  const n = params.length;
  const column = columns[term];
  const { rows } = await query<{ ok: boolean }>(
    `WITH input AS (
       SELECT * FROM jsonb_to_recordset($${n + 1}::jsonb)
         AS x(student uuid, value smallint, old text)
     ), checked AS (
       SELECT ${allowed} AND NOT EXISTS (
         SELECT 1 FROM input i
         LEFT JOIN public.student_classes g
           ON g.class_id = $1::bigint AND g.student_uuid = i.student
         WHERE g.class_id IS NULL
           -- Only a correction can change a class the student has left.
           OR ($${n + 3}::text IS NULL AND g.left_on IS NOT NULL)
           OR coalesce(g.${column}::text, '') <> i.old
       ) AS ok
     ), logged AS (
       INSERT INTO public.grade_changes (class_id, student_uuid, item,
         old_value, new_value, reason, user_id, changed_by)
       SELECT $1::bigint, student, $${n + 2}, nullif(old, ''), value::text,
         $${n + 3}::text, $${n + 4}, $${n + 5}
       FROM input, checked WHERE ok AND coalesce(value::text, '') <> old
     ), written AS (
       UPDATE public.student_classes g SET ${column} = i.value
       FROM input i, checked
       WHERE ok AND g.class_id = $1::bigint AND g.student_uuid = i.student
     )
     SELECT ok FROM checked`,
    [
      ...params,
      JSON.stringify(input),
      `${termLabels[term]} grade`,
      reason,
      user.id,
      user.username,
    ],
  );
  return rows[0].ok;
}

const gradeRule = (scale: string) =>
  scale === "1-4"
    ? "Grades in this class are 1, 2, 3 or 4."
    : "Grades are whole numbers from 0 to 100.";

/** Saves a class's grades for a term, until the term closes. */
export async function saveGrades(
  classId: string,
  term: string,
  changes: ScoreChange[],
): Promise<SaveState> {
  const user = await requireSignedIn();
  if (!isGradeTerm(term) || !isChangeList(changes)) {
    return failed("That request isn't valid.");
  }
  if (changes.length === 0) return saved("Nothing changed.");
  try {
    const item = await loadEditable(user, classId, term);
    if (typeof item === "string") return failed(item);
    const input = [];
    for (const { student, value: text, old } of changes) {
      const value = readGrade(text, item.scale);
      if (value === undefined) return failed(gradeRule(item.scale));
      input.push({ student, value, old });
    }
    const isSaved = await writeGrades(
      user,
      term,
      isEditable,
      editableParams(user, classId, term),
      input,
      null,
    );
    if (!isSaved) return failed(CHANGED);
    await logAccess(user, "Entered grades", {
      detail: `${item.course_name}, class ${classId}: ${termLabels[term]}, ${changes.length} changed`,
    });
  } catch (error) {
    logError("Saving grades", error);
    return failed(COULD_NOT_SAVE);
  }
  revalidatePath("/dashboard", "layout");
  return saved();
}

/** Line breaks become spaces, because report cards print comments in a line. */
const tidyComment = (text: string) => text.replace(/\s+/g, " ").trim();

/** Saves a class's comments for a term, until the term closes. */
export async function saveComments(
  classId: string,
  term: string,
  changes: ScoreChange[],
): Promise<SaveState> {
  const user = await requireSignedIn();
  if (!isTerm(term) || !isChangeList(changes)) {
    return failed("That request isn't valid.");
  }
  if (changes.length === 0) return saved("Nothing changed.");
  const input = changes.map((change) => ({
    ...change,
    value: tidyComment(change.value),
  }));
  if (input.some(({ value }) => value.length > MAX_COMMENT)) {
    return failed(`Comments can be up to ${MAX_COMMENT} characters.`);
  }
  try {
    const item = await loadEditable(user, classId, term);
    if (typeof item === "string") return failed(item);
    const { rows } = await query<{ ok: boolean }>(
      `WITH input AS (
         SELECT * FROM jsonb_to_recordset($5::jsonb)
           AS x(student uuid, value text, old text)
       ), checked AS (
         SELECT ${isEditable} AND NOT EXISTS (
           SELECT 1 FROM input i
           LEFT JOIN public.grade_comments m ON m.class_id = $1::bigint
             AND m.student_uuid = i.student AND m.term = $2::text
           WHERE coalesce(m.comment, '') <> i.old
             OR NOT EXISTS (SELECT 1 FROM public.student_classes g
               WHERE g.class_id = $1::bigint AND g.student_uuid = i.student
                 AND g.left_on IS NULL)
         ) AS ok
       ), logged AS (
         INSERT INTO public.grade_changes (class_id, student_uuid, item,
           old_value, new_value, user_id, changed_by)
         SELECT $1::bigint, student, $6, nullif(old, ''), nullif(value, ''),
           $7, $8
         FROM input, checked WHERE ok AND value <> old
       ), removed AS (
         DELETE FROM public.grade_comments m USING input i, checked
         WHERE ok AND i.value = '' AND m.class_id = $1::bigint
           AND m.student_uuid = i.student AND m.term = $2::text
       ), written AS (
         INSERT INTO public.grade_comments
           (class_id, student_uuid, term, comment, updated_by)
         SELECT $1::bigint, student, $2::text, value, $8
         FROM input, checked WHERE ok AND value <> ''
         ON CONFLICT (student_uuid, class_id, term) DO UPDATE SET
           comment = excluded.comment, updated_by = excluded.updated_by,
           updated_at = now()
       )
       SELECT ok FROM checked`,
      [
        ...editableParams(user, classId, term),
        JSON.stringify(input),
        `${termLabels[term]} comment`,
        user.id,
        user.username,
      ],
    );
    if (!rows[0].ok) return failed(CHANGED);
    await logAccess(user, "Wrote comments", {
      detail: `${item.course_name}, class ${classId}: ${termLabels[term]}, ${changes.length} changed`,
    });
  } catch (error) {
    logError("Saving comments", error);
    return failed(COULD_NOT_SAVE);
  }
  revalidatePath("/dashboard", "layout");
  return saved();
}

/**
 * Changes or removes a teacher's comment at any time, with a reason. It can't
 * add one, because comments are shown with the teacher's name.
 */
export async function correctComment(
  classId: string,
  studentId: string,
  term: string,
  change: { old: string; value: string; reason: string },
): Promise<SaveState> {
  const user = await requireSignedIn();
  if (!can(user, "correct_grades")) return failed(NOT_ALLOWED);
  if (
    !isTerm(term) ||
    ![change?.old, change?.value, change?.reason].every(
      (text) => typeof text === "string",
    )
  ) {
    return failed("That request isn't valid.");
  }
  const { old } = change;
  const value = tidyComment(change.value);
  const reason = change.reason.trim();
  if (value.length > MAX_COMMENT) {
    return failed(`Comments can be up to ${MAX_COMMENT} characters.`);
  }
  if (reason.length < 5 || reason.length > 500) {
    return failed("Explain why, in 5 to 500 characters.");
  }
  if (value === old) return failed("That's already the comment.");
  try {
    const item = await loadClass(user, classId);
    if (!item || !(await canSeeStudent(user, studentId))) {
      return failed(NOT_ALLOWED);
    }
    const { rows } = await query(
      `WITH target AS (
         SELECT class_id, student_uuid, term FROM public.grade_comments
         WHERE class_id = $1 AND student_uuid = $2 AND term = $3
           AND comment = $4
         FOR UPDATE
       ), logged AS (
         INSERT INTO public.grade_changes (class_id, student_uuid, item,
           old_value, new_value, reason, user_id, changed_by)
         SELECT class_id, student_uuid, $6, $4, nullif($5, ''), $7, $8, $9
         FROM target
       ), removed AS (
         DELETE FROM public.grade_comments m USING target t
         WHERE $5 = '' AND m.class_id = t.class_id
           AND m.student_uuid = t.student_uuid AND m.term = t.term
       ), written AS (
         UPDATE public.grade_comments m
         SET comment = $5, updated_by = $9, updated_at = now()
         FROM target t
         WHERE $5 <> '' AND m.class_id = t.class_id
           AND m.student_uuid = t.student_uuid AND m.term = t.term
       )
       SELECT 1 FROM target`,
      [
        classId,
        studentId,
        term,
        old,
        value,
        `${termLabels[term]} comment`,
        reason,
        user.id,
        user.username,
      ],
    );
    if (rows.length === 0) {
      return failed(
        "Someone else changed this comment. Reload the page and try again.",
      );
    }
    await logAccess(user, value ? "Corrected comment" : "Removed comment", {
      studentId,
      detail: `${item.course_name}, ${item.school_year}, ${termLabels[term]}`,
    });
  } catch (error) {
    logError("Correcting a comment", error);
    return failed(COULD_NOT_SAVE);
  }
  revalidatePath("/dashboard", "layout");
  return saved(value ? "Corrected." : "Removed.");
}

/** Corrects one grade at any time. It always needs a reason. */
export async function correctGrade(
  classId: string,
  studentId: string,
  current: Record<GradeTerm, number | null>,
  _previous: SaveState,
  formData: FormData,
): Promise<SaveState> {
  const user = await requireSignedIn();
  if (!can(user, "correct_grades")) return failed(NOT_ALLOWED);
  const term = formData.get("term");
  if (!isGradeTerm(term)) return failed("Choose which grade to correct.");
  const reason = String(formData.get("reason") ?? "").trim();
  if (reason.length < 5 || reason.length > 500) {
    return failed("Explain why, in 5 to 500 characters.");
  }
  try {
    const item = await loadClass(user, classId);
    if (!item || !(await canSeeStudent(user, studentId))) {
      return failed(NOT_ALLOWED);
    }
    const value = readGrade(String(formData.get("grade") ?? ""), item.scale);
    if (value === undefined) return failed(gradeRule(item.scale));
    const old = current?.[term] ?? null;
    if (value === old) return failed("That's already the grade.");
    const isSaved = await writeGrades(
      user,
      term,
      "TRUE",
      [classId],
      [{ student: studentId, value, old: old === null ? "" : String(old) }],
      reason,
    );
    if (!isSaved) {
      return failed(
        "Someone else changed this grade. Reload the page and try again.",
      );
    }
    await logAccess(user, "Corrected grade", {
      studentId,
      detail: `${item.course_name}, ${item.school_year}, ${termLabels[term]}: ${old ?? "none"} to ${value ?? "none"}`,
    });
  } catch (error) {
    logError("Correcting a grade", error);
    return failed(COULD_NOT_SAVE);
  }
  revalidatePath("/dashboard", "layout");
  return saved("Corrected.");
}

/** Saves when a district's grades open and close for its teachers. */
export async function savePeriods(
  districtId: string,
  schoolYear: string,
  _previous: SaveState,
  formData: FormData,
): Promise<SaveState> {
  const user = await requireSignedIn();
  if (user.group !== "admin") return failed("Only admins can do that.");
  const rows = (["fall", "spring"] as const).map((term) => ({
    term,
    from_day: String(formData.get(`${term}:from`) ?? ""),
    to_day: String(formData.get(`${term}:to`) ?? ""),
    closes_on: String(formData.get(`${term}:closes`) ?? ""),
  }));
  for (const { term, from_day, to_day, closes_on } of rows) {
    if (![from_day, to_day, closes_on].every(isDay)) {
      return failed("Enter every date.");
    }
    if (from_day > to_day || to_day > closes_on) {
      return failed(
        `${termLabels[term]} must start before it ends, and can't close before it ends.`,
      );
    }
  }
  if (rows[1].from_day <= rows[0].to_day) {
    return failed("Spring must start after fall ends.");
  }
  try {
    const { rows: written } = await query(
      `INSERT INTO public.grading_periods (district_id, school_year, term,
         from_day, to_day, closes_on, updated_by)
       SELECT d.district_id, $2, x.term, x.from_day, x.to_day, x.closes_on, $4
       FROM public.districts d, jsonb_to_recordset($3::jsonb)
         AS x(term text, from_day date, to_day date, closes_on date)
       WHERE d.district_id = $1
         AND $2 = (SELECT max(school_year) FROM public.classes)
       ON CONFLICT (district_id, school_year, term) DO UPDATE SET
         from_day = excluded.from_day, to_day = excluded.to_day,
         closes_on = excluded.closes_on, updated_by = excluded.updated_by,
         updated_at = now()
       RETURNING term`,
      [districtId, schoolYear, JSON.stringify(rows), user.username],
    );
    if (written.length === 0) return failed("That school year isn't current.");
    await logAccess(user, "Changed grading periods", {
      detail: rows
        .map((row) => `${termLabels[row.term]} closes ${row.closes_on}`)
        .join(", "),
    });
  } catch (error) {
    logError("Saving grading periods", error);
    return failed(COULD_NOT_SAVE);
  }
  revalidatePath("/dashboard", "layout");
  return saved();
}
