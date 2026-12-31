"use client";

import { startTransition, useActionState } from "react";
import { submitTo } from "../../../submit-form";
import type { SaveState } from "../../grades/actions";
import { inputClass, primaryClass } from "../../grades/styles";
import { SaveMessage } from "../../users/access-fields";
import {
  Field,
  type Option,
  type Save,
  SaveForm,
  Suggestions,
} from "../manage-forms";
import type { PlannedClass } from "./plan";

/** Starts a district's draft. */
export function StartButton({
  start,
  label,
}: {
  start: () => Promise<SaveState>;
  label: string;
}) {
  const [state, action, isPending] = useActionState<SaveState>(start, null);
  return (
    <form onSubmit={submitTo(() => startTransition(action))}>
      <button type="submit" disabled={isPending} className={primaryClass}>
        {isPending ? "Copying this year's classes…" : label}
      </button>
      <div className="mt-2">
        <SaveMessage state={state} />
      </div>
    </form>
  );
}

/** One of next year's classes. Without `planned`, it's for adding one. */
export function PlannedForm({
  save,
  teachers,
  periods,
  courses,
  grades,
  planned,
}: {
  save: Save;
  teachers: Option[];
  /** For classes with a period. */
  periods?: number[];
  courses?: string[];
  /** For elementary classrooms: the grades to choose from. */
  grades?: string[];
  planned?: PlannedClass;
}) {
  const listId = `planned-courses-${planned?.planned_id ?? "new"}`;
  return (
    <SaveForm save={save} button={planned ? "Save" : "Add"} clears={!planned}>
      {courses && (
        <Field label="Class">
          <input
            name="course"
            required
            maxLength={60}
            list={listId}
            autoComplete="off"
            defaultValue={planned?.course_name ?? ""}
            className={`w-56 ${inputClass}`}
          />
          <Suggestions id={listId} items={courses} />
        </Field>
      )}
      {grades && (
        <fieldset className="text-sm">
          <legend className="mb-1.5 font-medium">Grades</legend>
          <div className="flex h-10 items-center gap-3">
            {grades.map((grade) => (
              <label key={grade} className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  name="grades"
                  value={grade}
                  defaultChecked={planned?.grades.includes(grade)}
                  className="size-4 accent-blue-600"
                />
                {grade}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <Field label="Teacher">
        <select
          name="teacher"
          defaultValue={planned?.teacher_id ?? ""}
          className={inputClass}
        >
          <option value="">Not chosen yet</option>
          {teachers.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </Field>
      {periods && (
        <Field label="Period">
          <select
            name="period"
            required
            defaultValue={planned?.period ?? ""}
            className={inputClass}
          >
            <option value="">Choose</option>
            {periods.map((period) => (
              <option key={period}>{period}</option>
            ))}
          </select>
        </Field>
      )}
      <Field label="Room">
        <input
          name="room"
          maxLength={20}
          defaultValue={planned?.room ?? ""}
          autoComplete="off"
          className={`w-24 ${inputClass}`}
        />
      </Field>
      <Field label="Seats">
        <input
          name="seats"
          inputMode="numeric"
          defaultValue={planned?.seat_limit ?? ""}
          placeholder="Any"
          autoComplete="off"
          className={`w-16 ${inputClass}`}
        />
      </Field>
    </SaveForm>
  );
}
