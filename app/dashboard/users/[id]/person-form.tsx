"use client";

import { useActionState, useState } from "react";
import { inputClass, SubmitButton } from "../../../form-fields";
import {
  type Group,
  groupAllows,
  isAvailable,
  permissionDetails,
  permissionNames,
  permissionsFor,
  type Settings,
} from "../../../lib/permissions";
import AccessFields, { controlClass, SaveMessage } from "../access-fields";
import { savePerson } from "../actions";
import type { Choice, FamilyChoice, Person } from "../data";
import { submitTo } from "../../../submit-form";

export default function PersonForm({
  person,
  settings,
  schools,
  teachers,
}: {
  person: Person & { students: FamilyChoice[]; guardians: FamilyChoice[] };
  settings: Partial<Record<Group, Settings>>;
  schools: Choice[];
  teachers: Choice[];
}) {
  const [state, action, isPending] = useActionState(
    savePerson.bind(null, person.user_id, person.version),
    null,
  );
  const [name, setName] = useState(person.full_name ?? "");
  const [isActive, setActive] = useState(person.is_active);
  const [group, setGroup] = useState<Group | "">(person.group_name ?? "");
  const [overrides, setOverrides] = useState<Settings>(person.overrides);

  const saved = (group && settings[group]) || {};
  const allowed = permissionsFor(group || null, saved, overrides);

  const section = (title: string, changes: boolean) => (
    <fieldset className="mt-6">
      <legend className="mb-1 font-semibold">{title}</legend>
      <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
        {permissionNames
          .filter((item) => !!permissionDetails(item).changes === changes)
          .map((item) => {
            const { label, hint, needs } = permissionDetails(item);
            const available = !!group && isAvailable(group, item);
            const override = overrides[item];
            const isOn =
              !!group && (override ?? groupAllows(group, item, saved));
            const lacking = needs.filter(
              (need) => !allowed.has(need as typeof item),
            );
            return (
              <li key={item} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-48 flex-1">
                  <label htmlFor={`permission:${item}`} className="font-medium">
                    {label}
                  </label>
                  <p className="text-sm text-zinc-600 dark:text-zinc-400">
                    {available && isOn && lacking.length > 0
                      ? `Won't work without: ${lacking.map((need) => permissionDetails(need as typeof item).label).join(", ")}`
                      : hint}
                  </p>
                </div>
                {available ? (
                  <select
                    id={`permission:${item}`}
                    name={`permission:${item}`}
                    value={
                      override === undefined ? "" : override ? "allow" : "block"
                    }
                    onChange={({ target: { value } }) =>
                      setOverrides({
                        ...overrides,
                        [item]: value === "" ? undefined : value === "allow",
                      })
                    }
                    className={`${controlClass} max-w-56`}
                  >
                    <option value="">
                      Same as group (
                      {group && groupAllows(group, item, saved) ? "yes" : "no"})
                    </option>
                    <option value="allow">Yes, always</option>
                    <option value="block">No, never</option>
                  </select>
                ) : (
                  <span className="text-sm text-zinc-600 dark:text-zinc-400">
                    Not for this group
                  </span>
                )}
              </li>
            );
          })}
      </ul>
    </fieldset>
  );

  return (
    <form
      onSubmit={submitTo(action)}
      className="max-w-2xl rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950"
    >
      <div className="grid gap-5">
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Name
          <input
            name="name"
            maxLength={100}
            value={name}
            onChange={(event) => setName(event.target.value)}
            className={inputClass}
          />
        </label>
        <label className="flex items-center gap-3 text-sm font-medium">
          <input
            type="checkbox"
            name="active"
            checked={isActive}
            onChange={(event) => setActive(event.target.checked)}
            className="size-5"
          />
          Can use the portal
        </label>
        <AccessFields
          group={group}
          onGroupChange={setGroup}
          schools={schools}
          teachers={teachers}
          schoolIds={person.school_ids}
          teacherIds={person.teacher_ids}
          students={person.students}
          guardians={person.guardians}
        />
      </div>
      {group === "admin" ? (
        <p className="mt-6">Admins can see and change everything.</p>
      ) : (
        group && (
          <>
            {section("Can see", false)}
            {section("Can change", true)}
          </>
        )
      )}
      <div className="mt-6 flex flex-wrap items-center gap-4">
        <SubmitButton disabled={isPending}>
          {isPending ? "Saving…" : "Save"}
        </SubmitButton>
        <SaveMessage state={state} />
      </div>
    </form>
  );
}
