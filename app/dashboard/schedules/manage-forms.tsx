"use client";

import {
  type ReactNode,
  useActionState,
  useRef,
  useState,
  useTransition,
} from "react";
import { submitTo } from "../../submit-form";
import type { SaveState } from "../grades/actions";
import { inputClass, primaryClass } from "../grades/styles";
import { SaveMessage } from "../users/access-fields";
import type { DaysState } from "./manage-actions";

export type Save<State extends SaveState = SaveState> = (
  previous: State,
  formData: FormData,
) => Promise<State>;
export type Option = { value: string; label: string };

const labelClass = "flex min-w-0 flex-col gap-1.5 text-sm font-medium";

export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className={labelClass}>
      {label}
      {children}
    </label>
  );
}

export function Suggestions({ id, items }: { id: string; items: string[] }) {
  return (
    <datalist id={id}>
      {items.map((item) => (
        <option key={item} value={item} />
      ))}
    </datalist>
  );
}

/** A form with a button and a message. `clears` empties it once it's saved. */
export function SaveForm({
  save,
  button,
  clears = false,
  children,
}: {
  save: Save;
  button: string;
  clears?: boolean;
  children: ReactNode;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [state, action, isPending] = useActionState<SaveState, FormData>(
    async (previous, formData) => {
      const result = await save(previous, formData);
      if (clears && result && !result.isError) form.current?.reset();
      return result;
    },
    null,
  );
  return (
    <form ref={form} onSubmit={submitTo(action)}>
      <div className="flex flex-wrap items-end gap-3">
        {children}
        <button type="submit" disabled={isPending} className={primaryClass}>
          {isPending ? "Saving…" : button}
        </button>
      </div>
      <div className="mt-2">
        <SaveMessage state={state} />
      </div>
    </form>
  );
}

/** Where and when a class meets. With `courses`, it's for adding one. */
export function ClassForm({
  save,
  teachers,
  place,
  periods,
  courses,
}: {
  save: Save;
  teachers: Option[];
  place?: { teacher_id: string; period: number | null; room: string | null };
  /** Leave out for elementary classes, which last all day. */
  periods?: number[];
  courses?: string[];
}) {
  return (
    <SaveForm save={save} button={place ? "Save" : "Add"} clears={!place}>
      {courses && (
        <Field label="Class">
          <input
            name="course"
            required
            maxLength={60}
            list="course-names"
            autoComplete="off"
            className={`w-56 ${inputClass}`}
          />
          <Suggestions id="course-names" items={courses} />
        </Field>
      )}
      <Field label="Teacher">
        <select
          name="teacher"
          required
          defaultValue={place?.teacher_id ?? ""}
          className={inputClass}
        >
          <option value="">Choose a teacher</option>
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
            defaultValue={place?.period ?? ""}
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
          defaultValue={place?.room ?? ""}
          autoComplete="off"
          className={`w-28 ${inputClass}`}
        />
      </Field>
    </SaveForm>
  );
}

export function TeacherForm({
  save,
  departments,
}: {
  save: Save;
  departments: string[];
}) {
  return (
    <SaveForm save={save} button="Add" clears>
      <Field label="First name">
        <input
          name="first"
          required
          maxLength={60}
          autoComplete="off"
          className={inputClass}
        />
      </Field>
      <Field label="Last name">
        <input
          name="last"
          required
          maxLength={60}
          autoComplete="off"
          className={inputClass}
        />
      </Field>
      <Field label="Department">
        <input
          name="department"
          required
          maxLength={60}
          list="departments"
          autoComplete="off"
          className={inputClass}
        />
        <Suggestions id="departments" items={departments} />
      </Field>
    </SaveForm>
  );
}

export function EventForm({
  save,
  schools,
}: {
  save: Save;
  schools: Option[];
}) {
  return (
    <SaveForm save={save} button="Add event" clears>
      <Field label="Event">
        <input
          name="title"
          required
          maxLength={80}
          placeholder="Open house"
          autoComplete="off"
          className={`w-56 ${inputClass}`}
        />
      </Field>
      {schools.length === 1 ? (
        <input type="hidden" name="school" value={schools[0].value} />
      ) : (
        <Field label="School">
          <select name="school" required defaultValue="" className={inputClass}>
            <option value="">Choose a school</option>
            {schools.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
      )}
      <Field label="Date">
        <input type="date" name="from" required className={inputClass} />
      </Field>
      <Field label="Last day (optional)">
        <input type="date" name="to" className={inputClass} />
      </Field>
      <Field label="Time (optional)">
        <input type="time" name="time" className={inputClass} />
      </Field>
    </SaveForm>
  );
}

/** Asks again before changing days that have already happened. */
export function DaysForm({
  save,
  districts,
}: {
  save: Save<DaysState>;
  districts: Option[];
}) {
  const [state, action, isPending] = useActionState(save, null);
  const [kind, setKind] = useState("off");
  return (
    <form onSubmit={submitTo(action)}>
      <div className="flex flex-wrap items-end gap-3">
        {districts.length === 1 ? (
          <input type="hidden" name="district" value={districts[0].value} />
        ) : (
          <Field label="District">
            <select name="district" required className={inputClass}>
              {districts.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Change to">
          <select
            name="kind"
            value={kind}
            onChange={(event) => setKind(event.target.value)}
            className={inputClass}
          >
            <option value="off">No school</option>
            <option value="school">School day</option>
          </select>
        </Field>
        <Field label="First day">
          <input type="date" name="from" required className={inputClass} />
        </Field>
        <Field label="Last day (optional)">
          <input type="date" name="to" className={inputClass} />
        </Field>
        {kind === "off" && (
          <Field label="Name (optional)">
            <input
              name="label"
              maxLength={60}
              placeholder="Teacher training day"
              autoComplete="off"
              className={`w-56 ${inputClass}`}
            />
          </Field>
        )}
        <button type="submit" disabled={isPending} className={primaryClass}>
          {isPending ? "Saving…" : "Save"}
        </button>
      </div>
      <div className="mt-2">
        <SaveMessage state={state} />
      </div>
      {state?.confirm && (
        // Only counts for the dates it was asked about.
        <label
          key={state.confirm}
          className="mt-2 flex items-center gap-2 text-sm font-medium"
        >
          <input
            type="checkbox"
            name="confirm"
            value={state.confirm}
            className="size-4"
          />
          Change them anyway, then press Save again
        </label>
      )}
    </form>
  );
}

/** Removes something once the person says they're sure. */
export function RemoveButton({
  remove,
  name,
}: {
  remove: () => Promise<SaveState>;
  name: string;
}) {
  const [state, setState] = useState<SaveState>(null);
  const [isPending, startTransition] = useTransition();
  return (
    <>
      <button
        type="button"
        disabled={isPending}
        aria-label={`Remove ${name}`}
        onClick={() => {
          if (!window.confirm(`Remove ${name}?`)) return;
          startTransition(async () => setState(await remove()));
        }}
        className="cursor-pointer text-sm font-medium text-red-600 hover:underline disabled:opacity-60 dark:text-red-400"
      >
        {isPending ? "Removing…" : "Remove"}
      </button>
      {state?.isError && <SaveMessage state={state} />}
    </>
  );
}
