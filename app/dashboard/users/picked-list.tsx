import type { Choice } from "./data";

/** The choices made so far, each sent with the form as `name`. */
export default function PickedList({
  name,
  picked,
  onRemove,
}: {
  name: string;
  picked: Choice[];
  onRemove: (value: string) => void;
}) {
  return (
    <ul className="flex flex-wrap gap-2">
      {picked.map(({ value, label, place }) => {
        const text = [label, place].filter(Boolean).join(" · ");
        return (
          <li
            key={value}
            className="flex items-center gap-1 rounded-2xl bg-blue-100 pl-3 text-blue-900 dark:bg-blue-950 dark:text-blue-100"
          >
            <input type="hidden" name={name} value={value} />
            {text}
            <button
              type="button"
              aria-label={`Remove ${text}`}
              onClick={() => onRemove(value)}
              className="size-8 shrink-0 cursor-pointer rounded-full hover:bg-blue-200 focus-visible:outline-2 focus-visible:outline-blue-600 dark:hover:bg-blue-900"
            >
              ×
            </button>
          </li>
        );
      })}
    </ul>
  );
}
