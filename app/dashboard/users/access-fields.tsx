"use client";

import { useState } from "react";
import { type Group, groups } from "../../lib/permissions";
import type { Choice } from "./data";

export const controlClass =
  "h-10 w-full rounded-lg border border-zinc-400 bg-white px-2 font-normal outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/30 disabled:opacity-60 dark:border-zinc-600 dark:bg-zinc-950";

/** A menu that adds each choice to a list, and sends the list as `name`. */
function PickList({
  name,
  label,
  choices,
  initial,
}: {
  name: string;
  label: string;
  choices: Choice[];
  initial: string[];
}) {
  const [picked, setPicked] = useState(initial);
  const places = [...new Set(choices.map((choice) => choice.place))];
  const options = (place: string | undefined) =>
    choices
      .filter(
        ({ value, place: other }) => other === place && !picked.includes(value),
      )
      .map(({ value, label }) => (
        <option key={value} value={value}>
          {label}
        </option>
      ));
  return (
    <div className="flex flex-col gap-2 text-sm">
      <label className="flex flex-col gap-1.5 font-medium">
        {label}
        <select
          value=""
          onChange={(event) => setPicked([...picked, event.target.value])}
          className={controlClass}
        >
          <option value="" disabled>
            {picked.length > 0 ? "Add another" : "Choose"}
          </option>
          {places.map((place) =>
            place ? (
              <optgroup key={place} label={place}>
                {options(place)}
              </optgroup>
            ) : (
              options(place)
            ),
          )}
        </select>
      </label>
      <ul className="flex flex-wrap gap-2">
        {picked.map((value) => {
          const choice = choices.find((item) => item.value === value);
          const text = choice
            ? [choice.label, choice.place].filter(Boolean).join(" · ")
            : value;
          return (
            <li
              key={value}
              className="flex items-center gap-1 rounded-full bg-blue-100 pl-3 text-blue-900 dark:bg-blue-950 dark:text-blue-100"
            >
              <input type="hidden" name={name} value={value} />
              {text}
              <button
                type="button"
                aria-label={`Remove ${text}`}
                onClick={() =>
                  setPicked(picked.filter((item) => item !== value))
                }
                className="size-8 cursor-pointer rounded-full hover:bg-blue-200 focus-visible:outline-2 focus-visible:outline-blue-600 dark:hover:bg-blue-900"
              >
                ×
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The group menu, plus the schools or classes that group needs. */
export default function AccessFields({
  group,
  onGroupChange,
  schools,
  teachers,
  schoolIds = [],
  teacherIds = [],
}: {
  group: Group | "";
  onGroupChange: (group: Group) => void;
  schools: Choice[];
  teachers: Choice[];
  schoolIds?: string[];
  teacherIds?: string[];
}) {
  return (
    <>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Group
        <select
          name="group"
          required
          value={group}
          onChange={(event) => onGroupChange(event.target.value as Group)}
          className={controlClass}
        >
          <option value="" disabled>
            Choose a group
          </option>
          {Object.entries(groups).map(([value, { label }]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        {group && (
          <span className="font-normal text-zinc-600 dark:text-zinc-400">
            Sees: {groups[group].sees.toLowerCase()}
          </span>
        )}
      </label>
      {group === "office" && (
        <PickList
          name="schools"
          label="Schools"
          choices={schools}
          initial={schoolIds}
        />
      )}
      {group === "teacher" && (
        <PickList
          name="teachers"
          label="Teacher in the class schedule"
          choices={teachers}
          initial={teacherIds}
        />
      )}
    </>
  );
}

export function SaveMessage({
  state,
}: {
  state: { message: string; isError: boolean } | null;
}) {
  return (
    <p
      role="status"
      className={`text-sm ${state?.isError ? "text-red-600 dark:text-red-400" : "text-green-700 dark:text-green-400"}`}
    >
      {state?.message}
    </p>
  );
}
