"use client";

import { Fragment, useActionState, useState } from "react";
import { SubmitButton } from "../../../form-fields";
import {
  editableGroups,
  type Group,
  groupAllows,
  groups,
  isAvailable,
  type Permission,
  permissionDetails,
  permissionNames,
  type Settings,
} from "../../../lib/permissions";
import { SaveMessage } from "../access-fields";
import { saveGroups } from "../actions";
import { submitTo } from "../../../submit-form";

export default function GroupsForm({
  settings,
}: {
  settings: Partial<Record<Group, Settings>>;
}) {
  const [state, action, isPending] = useActionState(saveGroups, null);
  const [checked, setChecked] = useState(
    () =>
      new Set(
        editableGroups.flatMap((group) =>
          permissionNames
            .filter((name) => groupAllows(group, name, settings[group] ?? {}))
            .map((name) => `${group}:${name}`),
        ),
      ),
  );

  const toggle = (key: string) =>
    setChecked((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  const cell = (group: (typeof editableGroups)[number], name: Permission) => {
    if (!isAvailable(group, name)) {
      return (
        <span className="text-zinc-600 dark:text-zinc-400">
          <span aria-hidden="true">—</span>
          <span className="sr-only">Not for this group</span>
        </span>
      );
    }
    const key = `${group}:${name}`;
    const { label, needs } = permissionDetails(name);
    const lacking = checked.has(key)
      ? needs.filter((need) => !checked.has(`${group}:${need}`))
      : [];
    return (
      <>
        <input
          type="checkbox"
          name={key}
          aria-label={`${groups[group].label}: ${label}`}
          checked={checked.has(key)}
          onChange={() => toggle(key)}
          className="size-5"
        />
        {lacking.length > 0 && (
          <span className="mt-1 block text-xs text-amber-700 dark:text-amber-400">
            Needs{" "}
            {lacking
              .map((need) => permissionDetails(need as Permission).label)
              .join(", ")}
          </span>
        )}
      </>
    );
  };

  return (
    <form onSubmit={submitTo(action)}>
      <div className="relative overflow-x-auto rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zinc-200 dark:border-zinc-800">
            <tr>
              <td className="px-4 py-3" />
              {editableGroups.map((group) => (
                <th
                  key={group}
                  scope="col"
                  className="w-36 px-4 py-3 align-top"
                >
                  <span className="font-semibold">{groups[group].label}</span>
                  <span className="block font-normal text-zinc-600 dark:text-zinc-400">
                    {groups[group].sees}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-900">
            {[false, true].map((changes) => (
              <Fragment key={String(changes)}>
                <tr className="bg-zinc-50 dark:bg-zinc-900">
                  <th
                    scope="colgroup"
                    colSpan={editableGroups.length + 1}
                    className="px-4 py-2 font-semibold"
                  >
                    {changes ? "Can change" : "Can see"}
                  </th>
                </tr>
                {permissionNames
                  .filter(
                    (name) => !!permissionDetails(name).changes === changes,
                  )
                  .map((name) => (
                    <tr key={name}>
                      <th
                        scope="row"
                        className="min-w-44 px-4 py-3 font-medium"
                      >
                        {permissionDetails(name).label}
                        <span className="block font-normal text-zinc-600 dark:text-zinc-400">
                          {permissionDetails(name).hint}
                        </span>
                      </th>
                      {editableGroups.map((group) => (
                        <td key={group} className="px-4 py-3">
                          {cell(group, name)}
                        </td>
                      ))}
                    </tr>
                  ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <SubmitButton disabled={isPending}>
          {isPending ? "Saving…" : "Save"}
        </SubmitButton>
        <SaveMessage state={state} />
      </div>
    </form>
  );
}
