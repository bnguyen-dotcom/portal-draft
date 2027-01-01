/** Each icon's lines, on a 24 by 24 grid. */
const paths = {
  undo: "M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3",
  redo: "m15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3",
  left: "M3 5h18M3 10h12M3 15h18M3 20h12",
  center: "M3 5h18M6 10h12M3 15h18M6 20h12",
  right: "M3 5h18M9 10h12M3 15h18M9 20h12",
  bullets: "M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01",
  numbers:
    "M10 6h11M10 12h11M10 18h11M4 4h1v5M4 9h2M6 19H4c0-1 2-2 2-3s-1-1.5-2-1",
  outdent: "M3 5h18M11 10h10M11 15h10M3 20h18M7 9l-3.5 3.5L7 16",
  indent: "M3 5h18M11 10h10M11 15h10M3 20h18M3.5 9 7 12.5 3.5 16",
  link: "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7",
  clear: "M5 5h13M11 5 9 19M6 19h6M15 15l5 5M20 15l-5 5",
  attach:
    "m21 11-9 9a6 6 0 0 1-8.5-8.5l9-9a4 4 0 0 1 5.7 5.7l-9 9a2 2 0 0 1-2.9-2.9l8.3-8.2",
  trash: "M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15M10 11v6M14 11v6",
  restore: "M9 14 4 9l5-5M4 9h11a5 5 0 0 1 5 5v6",
  inbox: "M3 13h5l2 3h4l2-3h5M3 13l3-8h12l3 8v7H3z",
  drafts: "M14 3H6v18h12V7zM14 3v4h4M9 13h6M9 17h4",
  sent: "m22 2-7 20-4-9-9-4zM22 2 11 13",
  archived: "M3 4h18v5H3zM5 9v11h14V9M10 13h4",
  mail: "M3 5h18v14H3zM3 6l9 7 9-7",
  write: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z",
} as const;
export type IconName = keyof typeof paths;

export default function Icon({
  name,
  className = "size-4",
}: {
  name: IconName;
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
    >
      <path d={paths[name]} />
    </svg>
  );
}
