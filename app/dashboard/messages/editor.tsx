"use client";

import {
  type ClipboardEvent,
  type DragEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { readUrl } from "../assignments/rules";
import { inputClass, mutedClass, secondaryClass } from "../grades/styles";
import Icon, { type IconName } from "./icons";
import { linesToHtml, pastedToHtml, readElement } from "./read-editor";
import {
  fonts,
  highlights,
  NO_HIGHLIGHT,
  sizes,
  textColors,
  type Line,
} from "./rich";

const toolClass =
  "flex size-9 cursor-pointer items-center justify-center rounded-md hover:bg-zinc-200 focus-visible:outline-2 focus-visible:outline-blue-600 aria-expanded:bg-zinc-200 aria-pressed:bg-blue-100 aria-pressed:text-blue-900 dark:hover:bg-zinc-800 dark:aria-expanded:bg-zinc-800 dark:aria-pressed:bg-blue-950 dark:aria-pressed:text-blue-100";
const menuClass =
  "h-9 cursor-pointer rounded-md border border-zinc-300 bg-white px-1.5 text-sm outline-none focus-visible:outline-2 focus-visible:outline-blue-600 dark:border-zinc-700 dark:bg-zinc-950";

type Panel = "color" | "highlight" | "link";

const toggles = [
  { command: "bold", label: "Bold", shown: <b>B</b> },
  {
    command: "italic",
    label: "Italic",
    shown: <i className="font-serif">I</i>,
  },
  { command: "underline", label: "Underline", shown: <u>U</u> },
  { command: "strikeThrough", label: "Strikethrough", shown: <s>S</s> },
];
const aligns: { command: string; label: string; icon: IconName }[] = [
  { command: "justifyLeft", label: "Align left", icon: "left" },
  { command: "justifyCenter", label: "Center", icon: "center" },
  { command: "justifyRight", label: "Align right", icon: "right" },
];
const lists: typeof aligns = [
  { command: "insertUnorderedList", label: "Bullets", icon: "bullets" },
  { command: "insertOrderedList", label: "Numbered list", icon: "numbers" },
];
const states = [...toggles, ...aligns, ...lists].map(({ command }) => command);

/** What the toolbar shows about where the cursor is. */
type Look = { on: string[]; size: string; font: string };
const plainLook: Look = { on: [], size: "3", font: "" };

function findLook(): Look {
  const face = document.queryCommandValue("fontName").replace(/["']/g, "");
  const size = document.queryCommandValue("fontSize");
  return {
    on: states.filter((command) => document.queryCommandState(command)),
    size: Object.hasOwn(sizes, size) ? size : "3",
    font:
      Object.values(fonts).find(
        ({ family }) =>
          family.split(",")[0].replaceAll("'", "").toLowerCase() ===
          face.split(",")[0].trim().toLowerCase(),
      )?.family ?? "",
  };
}

function Tool({
  label,
  isOn,
  isOpen,
  onClick,
  children,
}: {
  label: string;
  /** For formatting that's on or off where the cursor is. */
  isOn?: boolean;
  /** For buttons that open something. */
  isOpen?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={isOn}
      aria-expanded={isOpen}
      // Keeps the text selected.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={toolClass}
    >
      {children}
    </button>
  );
}

const Divider = () => (
  <span
    aria-hidden="true"
    className="mx-1 h-6 w-px bg-zinc-300 dark:bg-zinc-700"
  />
);

/**
 * A box to write a formatted message in, with a toolbar. The form gets it as
 * "rich". The browser does the formatting itself, so undo and the usual keys,
 * such as Ctrl+B, work as they do everywhere else.
 */
export default function Editor({
  label,
  first,
  onFiles,
  children,
}: {
  label: string;
  /** What it starts with. Changing this later does nothing. */
  first: Line[];
  /** Files that were pasted or dropped on the message. */
  onFiles: (files: File[]) => void;
  /** Shown under the text, inside the box. */
  children?: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const address = useRef<HTMLInputElement>(null);
  // Where the cursor was before a menu took the focus.
  const cursor = useRef<Range | null>(null);
  const [look, setLook] = useState(plainLook);
  const [isEmpty, setIsEmpty] = useState(first.length === 0);
  // Always the same, so React leaves what people type alone.
  const [firstHtml] = useState(() => ({ __html: linesToHtml(first) }));
  const [panel, setPanel] = useState<Panel | null>(null);
  const [linkProblem, setLinkProblem] = useState("");

  // React would put a defaultValue back each time this is drawn again.
  useEffect(() => {
    if (field.current && !field.current.value) {
      field.current.value = JSON.stringify(first);
    }
  }, [first]);

  useEffect(() => {
    function follow() {
      const selection = document.getSelection();
      if (!selection?.rangeCount) return;
      const range = selection.getRangeAt(0);
      if (!box.current?.contains(range.commonAncestorContainer)) return;
      cursor.current = range.cloneRange();
      setLook(findLook());
    }
    document.addEventListener("selectionchange", follow);
    return () => document.removeEventListener("selectionchange", follow);
  }, []);

  function save() {
    if (!box.current || !field.current) return;
    const lines = readElement(box.current);
    field.current.value = JSON.stringify(lines);
    const { textContent } = box.current;
    setIsEmpty(!textContent && !box.current.querySelector("li, blockquote"));
  }

  function run(command: string, value?: string) {
    // Only after a menu took the focus. Otherwise this would undo formatting
    // that was turned on for what's typed next.
    if (document.activeElement !== box.current) {
      box.current?.focus();
      const selection = document.getSelection();
      if (selection && cursor.current) {
        selection.removeAllRanges();
        selection.addRange(cursor.current);
      }
    }
    document.execCommand("styleWithCSS", false, "false");
    document.execCommand(command, false, value);
    setLook(findLook());
    save();
  }

  function paste(event: ClipboardEvent) {
    const { clipboardData } = event;
    const html = clipboardData.getData("text/html");
    const files = [...clipboardData.files];
    // Word also adds a picture of the text, so text goes first.
    if (!html && files.length > 0) {
      event.preventDefault();
      onFiles(files);
    } else if (html) {
      event.preventDefault();
      document.execCommand("insertHTML", false, pastedToHtml(html));
    }
  }

  function drop(event: DragEvent) {
    const files = [...event.dataTransfer.files];
    if (files.length === 0) return;
    event.preventDefault();
    onFiles(files);
  }

  function addLink() {
    const url = readUrl(address.current?.value ?? "");
    if (!url) {
      setLinkProblem("Enter a web address, such as www.example.com.");
      return;
    }
    setPanel(null);
    if (cursor.current?.collapsed) {
      // With nothing selected, the address is also the text.
      const safe = url.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
      run("insertHTML", `<a href="${safe}">${safe}</a>&nbsp;`);
    } else {
      run("createLink", url);
    }
  }

  const openPanel = (name: Panel) => {
    setLinkProblem("");
    setPanel(panel === name ? null : name);
  };
  const swatch = (
    name: string,
    background: string | undefined,
    command: string,
    value: string,
  ) => (
    <button
      key={name}
      type="button"
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => {
        setPanel(null);
        run(command, value);
      }}
      className="flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-2 text-sm hover:bg-zinc-200 focus-visible:outline-2 focus-visible:outline-blue-600 dark:hover:bg-zinc-800"
    >
      <span
        aria-hidden="true"
        className={`size-4 rounded-full border border-zinc-400 dark:border-zinc-600 ${background ?? ""}`}
      />
      {name}
    </button>
  );

  return (
    <div className="rounded-lg border border-zinc-400 bg-white focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-600/30 dark:border-zinc-600 dark:bg-zinc-950">
      <div
        role="toolbar"
        aria-label="Formatting"
        className="flex flex-wrap items-center gap-0.5 rounded-t-lg border-b border-zinc-200 bg-zinc-50 p-1.5 dark:border-zinc-800 dark:bg-zinc-900"
      >
        <Tool label="Undo" onClick={() => run("undo")}>
          <Icon name="undo" />
        </Tool>
        <Tool label="Redo" onClick={() => run("redo")}>
          <Icon name="redo" />
        </Tool>
        <Divider />
        <select
          aria-label="Font"
          value={look.font}
          onChange={(event) =>
            run("fontName", event.target.value || "standard")
          }
          className={`w-32 ${menuClass}`}
        >
          <option value="">Standard font</option>
          {Object.values(fonts).map(({ label: name, family }) => (
            <option key={name} value={family} style={{ fontFamily: family }}>
              {name}
            </option>
          ))}
        </select>
        <select
          aria-label="Text size"
          value={look.size}
          onChange={(event) => run("fontSize", event.target.value)}
          className={menuClass}
        >
          {Object.entries(sizes).map(([size, name]) => (
            <option key={size} value={size}>
              {name}
            </option>
          ))}
        </select>
        <Divider />
        {toggles.map(({ command, label: name, shown }) => (
          <Tool
            key={command}
            label={name}
            isOn={look.on.includes(command)}
            onClick={() => run(command)}
          >
            {shown}
          </Tool>
        ))}
        <Tool
          label="Text color"
          isOpen={panel === "color"}
          onClick={() => openPanel("color")}
        >
          <span className="border-b-[3px] border-[#dc2626] px-0.5 leading-4 font-semibold">
            A
          </span>
        </Tool>
        <Tool
          label="Highlight"
          isOpen={panel === "highlight"}
          onClick={() => openPanel("highlight")}
        >
          <span className="rounded-sm bg-[#fef08a] px-1 leading-5 font-semibold text-black">
            A
          </span>
        </Tool>
        <Divider />
        {[...aligns, ...lists].map(({ command, label: name, icon }) => (
          <Tool
            key={command}
            label={name}
            isOn={look.on.includes(command)}
            onClick={() => run(command)}
          >
            <Icon name={icon} />
          </Tool>
        ))}
        <Tool label="Less indent" onClick={() => run("outdent")}>
          <Icon name="outdent" />
        </Tool>
        <Tool label="More indent" onClick={() => run("indent")}>
          <Icon name="indent" />
        </Tool>
        <Divider />
        <Tool
          label="Add a link"
          isOpen={panel === "link"}
          onClick={() => openPanel("link")}
        >
          <Icon name="link" />
        </Tool>
        <Tool
          label="Clear formatting"
          onClick={() => {
            run("removeFormat");
            run("unlink");
          }}
        >
          <Icon name="clear" />
        </Tool>
      </div>
      {(panel === "color" || panel === "highlight") && (
        <div
          role="group"
          aria-label={panel === "color" ? "Text colors" : "Highlights"}
          className="flex flex-wrap gap-1 border-b border-zinc-200 p-1.5 dark:border-zinc-800"
        >
          {panel === "color" ? (
            <>
              {swatch("Standard", "bg-foreground", "foreColor", "#171717")}
              {Object.entries(textColors).map(([name, { label, value }]) =>
                swatch(
                  label,
                  `mail-text-${name} bg-current`,
                  "foreColor",
                  value,
                ),
              )}
            </>
          ) : (
            <>
              {swatch("None", undefined, "backColor", NO_HIGHLIGHT)}
              {Object.entries(highlights).map(([name, { label, value }]) =>
                swatch(label, `mail-mark-${name}`, "backColor", value),
              )}
            </>
          )}
        </div>
      )}
      {panel === "link" && (
        <div className="flex flex-wrap items-center gap-2 border-b border-zinc-200 p-2 dark:border-zinc-800">
          <input
            ref={address}
            autoFocus
            type="text"
            inputMode="url"
            aria-label="Web address"
            placeholder="www.example.com"
            maxLength={2000}
            onKeyDown={(event) => {
              if (event.key === "Escape") setPanel(null);
              if (event.key !== "Enter") return;
              // Enter would send the message.
              event.preventDefault();
              addLink();
            }}
            className={`min-w-0 flex-1 text-sm ${inputClass}`}
          />
          <button type="button" onClick={addLink} className={secondaryClass}>
            Add link
          </button>
          <p role="status" className="w-full text-sm empty:hidden">
            {linkProblem}
          </p>
        </div>
      )}
      <div className="relative">
        {isEmpty && (
          <p
            aria-hidden="true"
            className={`pointer-events-none absolute px-3 py-3 text-base ${mutedClass}`}
          >
            Write your message
          </p>
        )}
        <div
          ref={box}
          role="textbox"
          aria-multiline="true"
          aria-label={label}
          contentEditable
          suppressContentEditableWarning
          dangerouslySetInnerHTML={firstHtml}
          onInput={save}
          onPaste={paste}
          onDrop={drop}
          className="mail min-h-48 px-3 py-3 font-normal outline-none sm:max-h-[32rem] sm:overflow-y-auto"
        />
      </div>
      <input ref={field} type="hidden" name="rich" />
      {children}
    </div>
  );
}
