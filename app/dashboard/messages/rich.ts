import { readUrl } from "../assignments/rules";

// A formatted message is a list of lines, each made of pieces of text. It's
// never saved as HTML, so a message can't bring anything else onto a page.
// Used in the browser too, so this can't import anything about the session.

export const MAX_BODY = 10_000;
const MAX_LINES = 2000;
const MAX_PIECES = 5000;
const MAX_INDENT = 6;

/** Each color's name, and the value the editor marks it with. */
export const textColors = {
  red: { label: "Red", value: "#dc2626" },
  orange: { label: "Orange", value: "#ea580c" },
  green: { label: "Green", value: "#16a34a" },
  teal: { label: "Teal", value: "#0d9488" },
  blue: { label: "Blue", value: "#2563eb" },
  purple: { label: "Purple", value: "#9333ea" },
  pink: { label: "Pink", value: "#db2777" },
  gray: { label: "Gray", value: "#6b7280" },
} as const;
export type TextColor = keyof typeof textColors;

export const highlights = {
  yellow: { label: "Yellow", value: "#fef08a" },
  orange: { label: "Orange", value: "#fed7aa" },
  green: { label: "Green", value: "#bbf7d0" },
  blue: { label: "Blue", value: "#bfdbfe" },
  pink: { label: "Pink", value: "#fbcfe8" },
  gray: { label: "Gray", value: "#e5e7eb" },
} as const;
export type Highlight = keyof typeof highlights;
/** Browsers can't turn a highlight off while typing, so this color means none. */
export const NO_HIGHLIGHT = "#fefefe";

/** The sizes, by the number browsers use for them. 3 is normal. */
export const sizes = {
  2: "Small",
  3: "Normal",
  4: "Medium",
  5: "Large",
  6: "Huge",
} as const;
export type Size = Exclude<keyof typeof sizes, 3>;

/** Fonts that nearly every computer has. */
export const fonts = {
  arial: { label: "Arial", family: "Arial, Helvetica, sans-serif" },
  comic: {
    label: "Comic Sans",
    family: "'Comic Sans MS', 'Comic Sans', cursive",
  },
  courier: { label: "Courier New", family: "'Courier New', monospace" },
  georgia: { label: "Georgia", family: "Georgia, serif" },
  tahoma: { label: "Tahoma", family: "Tahoma, Geneva, sans-serif" },
  times: { label: "Times New Roman", family: "'Times New Roman', serif" },
  trebuchet: { label: "Trebuchet", family: "'Trebuchet MS', sans-serif" },
  verdana: { label: "Verdana", family: "Verdana, Geneva, sans-serif" },
} as const;
export type Font = keyof typeof fonts;

export type Marks = {
  bold?: true;
  italic?: true;
  underline?: true;
  strike?: true;
  color?: TextColor;
  highlight?: Highlight;
  size?: Size;
  font?: Font;
  link?: string;
};
export type Piece = Marks & { text: string };
export type Line = {
  list?: "bullets" | "numbers";
  align?: "center" | "right";
  indent?: number;
  pieces: Piece[];
};

const isIn = <T extends object>(names: T, value: unknown): value is keyof T =>
  (typeof value === "string" || typeof value === "number") &&
  Object.hasOwn(names, value);

/** Keeps only what a message can have. Returns null if it isn't one. */
export function readLines(json: string): Line[] | null {
  let given: unknown;
  try {
    given = JSON.parse(json);
  } catch {
    return null;
  }
  if (!Array.isArray(given) || given.length > MAX_LINES) return null;
  let count = 0;
  const lines: Line[] = [];
  for (const line of given) {
    if (!line || !Array.isArray(line.pieces)) return null;
    count += line.pieces.length;
    if (count > MAX_PIECES) return null;
    const pieces: Piece[] = [];
    for (const piece of line.pieces) {
      if (!piece || typeof piece.text !== "string") return null;
      // Postgres can't keep this character.
      const text = piece.text.replaceAll("\0", "");
      if (!text) continue;
      const link = typeof piece.link === "string" && readUrl(piece.link);
      pieces.push({
        text,
        ...(piece.bold === true && { bold: true }),
        ...(piece.italic === true && { italic: true }),
        ...(piece.underline === true && { underline: true }),
        ...(piece.strike === true && { strike: true }),
        ...(isIn(textColors, piece.color) && { color: piece.color }),
        ...(isIn(highlights, piece.highlight) && {
          highlight: piece.highlight,
        }),
        ...(isIn(sizes, piece.size) &&
          Number(piece.size) !== 3 && { size: Number(piece.size) as Size }),
        ...(isIn(fonts, piece.font) && { font: piece.font }),
        ...(link && { link }),
      });
    }
    const { list, align, indent } = line;
    lines.push({
      ...((list === "bullets" || list === "numbers") && { list }),
      ...((align === "center" || align === "right") && { align }),
      ...(Number.isInteger(indent) &&
        indent > 0 && { indent: Math.min(indent, MAX_INDENT) }),
      pieces,
    });
  }
  const isBlank = ({ pieces }: Line) =>
    pieces.every(({ text }) => !text.trim());
  while (lines.length > 0 && isBlank(lines[0])) lines.shift();
  while (lines.length > 0 && isBlank(lines[lines.length - 1])) lines.pop();
  return lines;
}

/** Whether there's any formatting, or it's only text. */
export const isFormatted = (lines: Line[]) =>
  lines.some(
    ({ list, align, indent, pieces }) =>
      list ||
      align ||
      indent ||
      pieces.some((piece) => Object.keys(piece).length > 1),
  );

export type Part =
  | { list?: undefined; line: Line }
  | {
      list: "bullets" | "numbers";
      indent: number;
      /** The first number, since a deeper list can interrupt this one. */
      start: number;
      lines: Line[];
    };

/** Puts the lines of each list together. */
export function toParts(lines: Line[]): Part[] {
  const parts: Part[] = [];
  let counts: number[] = [];
  for (const line of lines) {
    const { list, indent = 0 } = line;
    if (!list) {
      counts = [];
      parts.push({ line });
      continue;
    }
    // Going back out means that a deeper list starts again next time.
    counts = counts.slice(0, indent + 1);
    const last = parts.at(-1);
    if (last?.list === list && last.indent === indent) last.lines.push(line);
    else {
      if (list === "bullets") counts[indent] = 0;
      const start = (counts[indent] ?? 0) + 1;
      parts.push({ list, indent, start, lines: [line] });
    }
    if (list === "numbers") counts[indent] = (counts[indent] ?? 0) + 1;
  }
  return parts;
}

/** Only the text, for lists of messages and for searching. */
export const toText = (lines: Line[]) =>
  toParts(lines)
    .flatMap((part) =>
      part.list
        ? part.lines.map(
            ({ pieces }, index) =>
              `${"  ".repeat(part.indent)}${part.list === "bullets" ? "•" : `${part.start + index}.`} ${joinText(pieces)}`,
          )
        : joinText(part.line.pieces),
    )
    .join("\n")
    .trim();

const joinText = (pieces: Piece[]) => pieces.map(({ text }) => text).join("");
