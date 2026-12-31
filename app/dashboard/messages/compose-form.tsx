"use client";

import { useActionState, useEffect, useState } from "react";
import { submitTo } from "../../submit-form";
import { inputClass, mutedClass, primaryClass } from "../grades/styles";
import { SaveMessage } from "../users/access-fields";
import PickedList from "../users/picked-list";
import { sendMessage } from "./actions";
import type { Contact, Target } from "./people";

export const bodyClass =
  "w-full rounded-lg border border-zinc-400 bg-white px-3 py-2 font-normal outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/30 dark:border-zinc-600 dark:bg-zinc-950";

/** A box that finds people as you type. */
function PeoplePicker({
  picked,
  onPick,
}: {
  picked: Contact[];
  onPick: (contact: Contact) => void;
}) {
  const [text, setText] = useState("");
  const [found, setFound] = useState<Contact[] | null>(null);
  const [hasFailed, setHasFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(
          `/dashboard/messages/people?${new URLSearchParams({ q: text })}`,
          { signal: controller.signal },
        );
        if (!response.ok) throw new Error();
        setFound(await response.json());
        setHasFailed(false);
      } catch {
        if (!controller.signal.aborted) setHasFailed(true);
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [text]);

  const ids = new Set(picked.map(({ id }) => id));
  const shown = found?.filter(({ id }) => !ids.has(id));
  return (
    <div>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        People
        <input
          type="search"
          value={text}
          maxLength={100}
          placeholder="Type a name"
          autoComplete="off"
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            // Enter would send the message.
            if (event.key === "Enter") event.preventDefault();
          }}
          className={`w-full ${inputClass}`}
        />
      </label>
      <ul
        aria-label="People you can write to"
        className="mt-2 max-h-48 divide-y divide-zinc-100 overflow-y-auto rounded-lg border border-zinc-200 dark:divide-zinc-900 dark:border-zinc-800"
      >
        {shown?.map((contact) => (
          <li key={contact.id}>
            <button
              type="button"
              onClick={() => onPick(contact)}
              className="w-full cursor-pointer px-3 py-2 text-left text-sm hover:bg-zinc-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-600 dark:hover:bg-zinc-900"
            >
              <span className="font-medium">{contact.name}</span>{" "}
              <span className={mutedClass}>{contact.detail}</span>
            </button>
          </li>
        ))}
        {(hasFailed || !shown || shown.length === 0) && (
          <li className={`px-3 py-2 ${mutedClass}`}>
            {hasFailed
              ? "Couldn't look for people. Please try again."
              : shown
                ? "No one else matches."
                : "Loading…"}
          </li>
        )}
      </ul>
    </div>
  );
}

export default function ComposeForm({
  targets,
  first,
}: {
  targets: Target[];
  /** Already chosen, from a link to write to someone. */
  first: Contact[];
}) {
  const [state, action, isPending] = useActionState(sendMessage, null);
  const [people, setPeople] = useState(first);
  const [groups, setGroups] = useState<Target[]>([]);
  const places = [...new Set(targets.map(({ place }) => place))];
  return (
    <form onSubmit={submitTo(action)} className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 text-sm">
        <p className="text-base font-semibold">To</p>
        <PickedList
          name="groups"
          picked={groups.map(({ value, label }) => ({ value, label }))}
          onRemove={(value) =>
            setGroups(groups.filter((item) => item.value !== value))
          }
        />
        <PickedList
          name="people"
          picked={people.map(({ id, name }) => ({ value: id, label: name }))}
          onRemove={(value) =>
            setPeople(people.filter(({ id }) => id !== value))
          }
        />
        <div
          className={`grid gap-4 ${targets.length > 0 ? "sm:grid-cols-2" : ""}`}
        >
          <PeoplePicker
            picked={people}
            onPick={(contact) => setPeople([...people, contact])}
          />
          {targets.length > 0 && (
            <div>
              <label className="flex flex-col gap-1.5 font-medium">
                Groups
                <select
                  value=""
                  onChange={(event) => {
                    const target = targets.find(
                      ({ value }) => value === event.target.value,
                    );
                    if (target) setGroups([...groups, target]);
                  }}
                  className={`w-full ${inputClass}`}
                >
                  <option value="">Add a group</option>
                  {places.map((place) => (
                    <optgroup key={place} label={place}>
                      {targets
                        .filter(
                          (item) =>
                            item.place === place && !groups.includes(item),
                        )
                        .map(({ value, label }) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                    </optgroup>
                  ))}
                </select>
              </label>
              <p className={`mt-2 ${mutedClass}`}>
                With a group, nobody sees who else got it, and answers only come
                to you.
              </p>
            </div>
          )}
        </div>
      </div>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Subject
        <input
          name="subject"
          required
          maxLength={150}
          autoComplete="off"
          className={`w-full ${inputClass}`}
        />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Message
        <textarea
          name="body"
          required
          rows={8}
          maxLength={10_000}
          className={bodyClass}
        />
      </label>
      <div className="flex flex-wrap items-center gap-4">
        <button
          type="submit"
          disabled={isPending || people.length + groups.length === 0}
          className={primaryClass}
        >
          {isPending ? "Sending…" : "Send"}
        </button>
        <SaveMessage state={state} />
      </div>
    </form>
  );
}
