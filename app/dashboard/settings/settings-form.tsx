"use client";

import {
  useActionState,
  useEffectEvent,
  useLayoutEffect,
  useState,
} from "react";
import { readableColor } from "../../lib/color";
import {
  defaultLook,
  type Look,
  lookOptions,
  type LookPart,
  restoreLook,
  showLook,
} from "../../lib/look";
import { submitTo } from "../../submit-form";
import {
  boxClass,
  inputClass,
  mutedClass,
  primaryClass,
  secondaryClass,
} from "../grades/styles";
import { SaveMessage } from "../users/access-fields";
import { saveSettings } from "./actions";
import CustomColor from "./custom-color";

const headings: Record<LookPart, string> = {
  color: "Color",
  banner: "Banner at the top",
  style: "Style",
  theme: "Light or dark",
  font: "Font",
  size: "Text size",
  width: "Page width",
};

const months = Array.from({ length: 12 }, (_, index) =>
  new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" }).format(
    Date.UTC(2024, index, 1),
  ),
);
const pad = (value: number) => String(value).padStart(2, "0");

function Choices({
  part,
  look,
  onChange,
}: {
  part: LookPart;
  look: Look;
  onChange: (look: Look) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-2 font-semibold">{headings[part]}</legend>
      <div className="flex flex-wrap gap-2">
        {Object.entries(lookOptions[part]).map(([value, label]) => (
          <label
            key={value}
            // These show each choice's own color, font or size.
            data-swatch={part === "color" ? value : undefined}
            data-sample={part === "font" || part === "size" ? value : undefined}
            className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium hover:bg-zinc-100 has-checked:border-blue-600 has-checked:bg-blue-100 has-checked:ring-1 has-checked:ring-blue-600 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-blue-600 dark:border-zinc-700 dark:hover:bg-zinc-900 dark:has-checked:border-blue-400 dark:has-checked:bg-blue-950"
          >
            <input
              type="radio"
              name={part}
              value={value}
              checked={look[part] === value}
              onChange={() => onChange({ ...look, [part]: value } as Look)}
              className="accent-blue-600"
            />
            {part === "color" && (
              <span
                aria-hidden="true"
                className="size-5 rounded-full bg-(--swatch)"
                style={
                  value === "custom" ? { background: look.custom } : undefined
                }
              />
            )}
            {label}
          </label>
        ))}
      </div>
      {part === "width" && (
        <p className={`mt-2 ${mutedClass}`}>
          Wider pages give lists, schedules and charts more room on a big
          screen. Settings and other forms stay narrow, so look at the bar at
          the top to see the change.
        </p>
      )}
      {part === "color" && look.color === "custom" && (
        <CustomColor
          value={look.custom}
          note={
            readableColor(look.custom) === look.custom
              ? undefined
              : "Buttons use a darker shade of this, so their white text is easy to read."
          }
          onChange={(custom) => onChange({ ...look, custom })}
        />
      )}
    </fieldset>
  );
}

export default function SettingsForm({
  saved,
  birthday,
  isStudent,
}: {
  saved: Look;
  birthday: string | null;
  isStudent: boolean;
}) {
  const [look, setLook] = useState(saved);
  const [state, action, isPending] = useActionState(saveSettings, null);

  // Choices show right away. Leaving without saving puts the saved ones back.
  useLayoutEffect(() => showLook(look), [look]);
  const undo = useEffectEvent(() => {
    restoreLook();
    setLook(saved);
  });
  useLayoutEffect(() => () => undo(), []);

  const [month = "", day = ""] = birthday?.split("-") ?? [];
  return (
    <form onSubmit={submitTo(action)} className="flex flex-col gap-6">
      <section className={`flex flex-col gap-6 p-6 ${boxClass}`}>
        <input type="hidden" name="custom" value={look.custom} />
        <div>
          <h2 className="text-lg font-semibold">Appearance</h2>
          <p className={mutedClass}>
            Only you see these. The page changes as you choose, and Save keeps
            it for every device you sign in on.
          </p>
        </div>
        {(Object.keys(headings) as LookPart[]).map((part) => (
          <Choices key={part} part={part} look={look} onChange={setLook} />
        ))}
        <button
          type="button"
          onClick={() => setLook(defaultLook)}
          className={`self-start ${secondaryClass}`}
        >
          Use the standard look
        </button>
      </section>

      <section className={`p-6 ${boxClass}`}>
        <h2 className="text-lg font-semibold">Birthday</h2>
        <p className={mutedClass}>
          {isStudent
            ? "Your calendar shows the birthday in your school record. If it's wrong, tell your school."
            : "Shown on your own calendar. Leave it empty if you'd rather not."}
        </p>
        {!isStudent && (
          <div className="mt-4 flex flex-wrap gap-3">
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Month
              <select name="month" defaultValue={month} className={inputClass}>
                <option value="">—</option>
                {months.map((name, index) => (
                  <option key={name} value={pad(index + 1)}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Day
              <select name="day" defaultValue={day} className={inputClass}>
                <option value="">—</option>
                {Array.from({ length: 31 }, (_, index) => (
                  <option key={index} value={pad(index + 1)}>
                    {index + 1}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={isPending} className={primaryClass}>
          {isPending ? "Saving…" : "Save"}
        </button>
        <SaveMessage state={state} />
      </div>
    </form>
  );
}
