import {
  fonts,
  highlights,
  type Line,
  type Marks,
  type Size,
  sizes,
  textColors,
} from "./rich";

// Turns what's in the editor, or what someone pastes, into lines of text.

const BLOCKS = new Set(
  "ADDRESS ARTICLE ASIDE BLOCKQUOTE DD DIV DL DT FIGCAPTION FIGURE FOOTER H1 H2 H3 H4 H5 H6 HEADER HR LI MAIN NAV OL P PRE SECTION TABLE TBODY TFOOT THEAD TR UL".split(
    " ",
  ),
);
const SKIPPED = new Set(
  "SCRIPT STYLE HEAD TITLE META LINK TEMPLATE NOSCRIPT IFRAME OBJECT SVG".split(
    " ",
  ),
);

/** "rgb(220, 38, 38)" as "#dc2626". Null for a see-through color. */
function toHex(color: string) {
  if (color.startsWith("#")) return color.toLowerCase();
  const [red, green, blue, alpha = 1] = (color.match(/[\d.]+/g) ?? []).map(
    Number,
  );
  if (blue === undefined || alpha === 0) return null;
  return `#${[red, green, blue].map((part) => part.toString(16).padStart(2, "0")).join("")}`;
}

function findColor<T extends Record<string, { value: string }>>(
  palette: T,
  color: string,
) {
  const hex = toHex(color);
  return Object.keys(palette).find((name) => palette[name].value === hex) as
    keyof T | undefined;
}

const findFont = (face: string) => {
  const name = face.split(",")[0].replace(/["']/g, "").trim().toLowerCase();
  return (Object.keys(fonts) as (keyof typeof fonts)[]).find((key) =>
    fonts[key].family.toLowerCase().replaceAll("'", "").startsWith(name),
  );
};

/** What this element adds to the formatting around it. */
function addMarks(element: HTMLElement, marks: Marks, isPasted: boolean) {
  const next: Marks = { ...marks };
  const { tagName, style } = element;
  if (/^(B|STRONG|H[1-6]|TH)$/.test(tagName)) next.bold = true;
  if (/^(I|EM|CITE)$/.test(tagName)) next.italic = true;
  if (/^(U|INS)$/.test(tagName)) next.underline = true;
  if (/^(S|STRIKE|DEL)$/.test(tagName)) next.strike = true;
  const { fontWeight, fontStyle, textDecoration } = style;
  if (fontWeight) {
    next.bold =
      fontWeight.startsWith("bold") || Number(fontWeight) >= 600
        ? true
        : undefined;
  }
  if (fontStyle) next.italic = fontStyle === "normal" ? undefined : true;
  if (/underline/.test(textDecoration)) next.underline = true;
  if (/line-through/.test(textDecoration)) next.strike = true;
  if (tagName === "A") {
    const href = element.getAttribute("href") ?? "";
    if (/^https?:/i.test(href)) next.link = href;
  }
  // Pasted text takes on the look of the message, as in most mail programs.
  if (isPasted) return next;

  const isFont = tagName === "FONT";
  const color = (isFont && element.getAttribute("color")) || style.color;
  if (color) next.color = findColor(textColors, color);
  if (style.backgroundColor) {
    next.highlight = findColor(highlights, style.backgroundColor);
  }
  const size = isFont && element.getAttribute("size");
  if (size && Object.hasOwn(sizes, size)) {
    next.size = size === "3" ? undefined : (Number(size) as Size);
  }
  const face = (isFont && element.getAttribute("face")) || style.fontFamily;
  if (face) next.font = findFont(face);
  return next;
}

type Place = Omit<Line, "pieces">;

export function readElement(root: HTMLElement, isPasted = false): Line[] {
  const lines: Line[] = [];
  let line: Line | null = null;
  const open = (place: Place) => {
    if (!line) {
      line = { ...place, pieces: [] };
      lines.push(line);
    }
    return line;
  };

  function visit(node: Node, marks: Marks, place: Place, depth: number) {
    if (node.nodeType === Node.TEXT_NODE) {
      let text = (node.nodeValue ?? "").replaceAll("\u200b", "");
      if (isPasted) {
        text = text.replace(/[ \t\r\n]+/g, " ");
        // Spaces between two blocks aren't part of the text.
        if (!line && !text.trim()) return;
      }
      if (text) open(place).pieces.push({ ...marks, text });
      return;
    }
    if (!(node.nodeType === Node.ELEMENT_NODE)) return;
    const element = node as HTMLElement;
    const { tagName } = element;
    if (SKIPPED.has(tagName.toUpperCase())) return;
    if (tagName === "BR") {
      const { pieces } = open(place);
      // A new line in a list item doesn't start another item.
      if (place.list) pieces.push({ text: "\n" });
      else line = null;
      return;
    }
    const isBlock = BLOCKS.has(tagName);
    const inner: Place = { ...place };
    if (isBlock) {
      line = null;
      const align = element.getAttribute("align") || element.style.textAlign;
      if (align === "center" || align === "right") inner.align = align;
      else if (align) delete inner.align;
      if (tagName === "BLOCKQUOTE") inner.indent = (place.indent ?? 0) + 1;
      if (tagName === "UL" || tagName === "OL") {
        inner.list = tagName === "UL" ? "bullets" : "numbers";
        if (depth > 0) inner.indent = (place.indent ?? 0) + 1;
        depth += 1;
      }
    }
    const next = addMarks(element, marks, isPasted);
    for (const child of element.childNodes) visit(child, next, inner, depth);
    if (isBlock) line = null;
    // Cells of a table stay apart.
    if ((tagName === "TD" || tagName === "TH") && line) {
      (line as Line).pieces.push({ text: " " });
    }
  }
  for (const child of root.childNodes) visit(child, {}, {}, 0);

  // The browser ends a list item that has nothing after it with a line break.
  for (const { list, pieces } of lines) {
    if (list && pieces.at(-1)?.text === "\n") pieces.pop();
  }
  return lines;
}

const escape = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

/** The form browsers use in the page, which the styles look for. */
const toRgb = (hex: string) =>
  `rgb(${[1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)).join(", ")})`;

function lineToHtml({ pieces }: Line) {
  const html = pieces
    .map((piece) => {
      const { text, bold, italic, underline, strike, link } = piece;
      let shown = escape(text).replaceAll("\n", "<br>");
      if (bold) shown = `<b>${shown}</b>`;
      if (italic) shown = `<i>${shown}</i>`;
      if (underline) shown = `<u>${shown}</u>`;
      if (strike) shown = `<strike>${shown}</strike>`;
      if (link) shown = `<a href="${escape(link)}">${shown}</a>`;
      if (piece.highlight) {
        const { value } = highlights[piece.highlight];
        shown = `<span style="background-color: ${toRgb(value)}">${shown}</span>`;
      }
      const look = [
        piece.color && `color="${textColors[piece.color].value}"`,
        piece.size && `size="${piece.size}"`,
        piece.font && `face="${fonts[piece.font].family}"`,
      ].filter(Boolean);
      return look.length > 0
        ? `<font ${look.join(" ")}>${shown}</font>`
        : shown;
    })
    .join("");
  return html || "<br>";
}

/** What to put in the editor for something that was pasted. */
export function pastedToHtml(html: string) {
  // This only reads the page. Nothing in it runs or loads.
  const { body } = new DOMParser().parseFromString(html, "text/html");
  const lines = readElement(body, true);
  return lines.length === 1 && !lines[0].list
    ? lineToHtml(lines[0])
    : linesToHtml(lines);
}

/** The same lines for the editor, with everything from a message escaped. */
export function linesToHtml(lines: Line[]) {
  let shown = "";
  // The lists that are open, from the outside in.
  let open: string[] = [];
  const close = (depth: number) => {
    for (const tag of open.slice(depth).reverse()) shown += `</${tag}>`;
    open = open.slice(0, depth);
  };
  for (const line of lines) {
    const align = line.align ? ` style="text-align: ${line.align}"` : "";
    if (!line.list) {
      close(0);
      const { indent = 0 } = line;
      shown += "<blockquote>".repeat(indent);
      shown += `<div${align}>${lineToHtml(line)}</div>`;
      shown += "</blockquote>".repeat(indent);
      continue;
    }
    const tag = line.list === "bullets" ? "ul" : "ol";
    const depth = (line.indent ?? 0) + 1;
    close(open[depth - 1] === tag ? depth : depth - 1);
    while (open.length < depth) {
      open.push(tag);
      shown += `<${tag}>`;
    }
    shown += `<li${align}>${lineToHtml(line)}</li>`;
  }
  close(0);
  return shown;
}
