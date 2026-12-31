// Used in the browser too, so this can't import anything about the session.

/** How students hand an assignment in. */
export const handInKinds = {
  upload: "Upload their work here",
  online: "Do it on another site, then mark it done",
  none: "Nothing to hand in here",
} as const;
export type HandIn = keyof typeof handInKinds;

export const isHandIn = (value: unknown): value is HandIn =>
  typeof value === "string" && Object.hasOwn(handInKinds, value);

export type Link = { label: string; url: string };
export type FileInfo = { file_id: string; file_name: string; size: number };

export const MAX_LINKS = 10;
/** For the teacher's files on one assignment, and for one student's work. */
export const MAX_FILES = 10;
export const MAX_INSTRUCTIONS = 4000;

/** Returns a web address that's safe to link to, or null. */
export function readUrl(typed: string) {
  const text = typed.trim();
  // "www.example.com" is what people often copy.
  const address = /^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`;
  if (/\s/.test(text) || address.length > 2000 || !URL.canParse(address)) {
    return null;
  }
  const url = new URL(address);
  const isWeb = url.protocol === "https:" || url.protocol === "http:";
  // "https://school.edu@evil.com" looks like it goes somewhere else.
  if (!isWeb || url.username || url.password) return null;
  return url.hostname.includes(".") ? url.href : null;
}

/** Reads the rows of the links form. Returns a message if one isn't valid. */
export function readLinks(labels: string[], urls: string[]): Link[] | string {
  const links: Link[] = [];
  for (const [index, typed] of urls.entries()) {
    const label = (labels[index] ?? "").trim();
    if (!typed.trim() && !label) continue;
    const url = readUrl(typed);
    if (!url) {
      return `Link ${index + 1} needs a web address, such as https://www.khanacademy.org.`;
    }
    if (label.length > 100) return "Link names can be up to 100 characters.";
    links.push({ label, url });
  }
  return links.length > MAX_LINKS
    ? `An assignment can have up to ${MAX_LINKS} links.`
    : links;
}

/** The site a link goes to, so people know before they open it. */
export const siteOf = (url: string) =>
  new URL(url).hostname.replace(/^www\./, "");

export const cleanFileName = (name: string) =>
  name
    .replace(/[\p{Cc}\p{Cf}/\\]/gu, "")
    .trim()
    .slice(-200) || "document";

export function formatSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
