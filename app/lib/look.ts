/** How the portal can look. Used by both the browser and the server. */
export const lookOptions = {
  color: {
    blue: "Blue",
    purple: "Purple",
    pink: "Pink",
    orange: "Orange",
    green: "Green",
    teal: "Teal",
    gray: "Gray",
  },
  style: { colorful: "Colorful", simple: "Simple" },
  theme: { system: "Same as my device", light: "Light", dark: "Dark" },
  font: {
    standard: "Standard",
    rounded: "Rounded",
    classic: "Classic",
    readable: "Easy to read",
  },
  size: {
    small: "Small",
    medium: "Medium",
    large: "Large",
    largest: "Extra large",
  },
} as const;

type Options = typeof lookOptions;
export type LookPart = keyof Options;
export type Look = { [Part in LookPart]: keyof Options[Part] };

export const lookParts = Object.keys(lookOptions) as LookPart[];

export const defaultLook: Look = {
  color: "blue",
  style: "colorful",
  theme: "system",
  font: "standard",
  size: "medium",
};

/** Reads a saved look, using the default for anything missing or unknown. */
export function readLook(saved: unknown): Look {
  const values = (saved ?? {}) as Record<string, unknown>;
  return Object.fromEntries(
    lookParts.map((part) => {
      const value = values[part];
      const isKnown =
        typeof value === "string" && Object.hasOwn(lookOptions[part], value);
      return [part, isKnown ? value : defaultLook[part]];
    }),
  ) as Look;
}

const STORAGE_KEY = "portal-look";

/** Changes the page's look right away. app/globals.css has the styles. */
export function showLook(look: Look) {
  for (const part of lookParts) {
    document.documentElement.setAttribute(`data-${part}`, look[part]);
  }
}

// Private windows can refuse storage. Then the look just arrives a bit later.
export function rememberLook(look: Look) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(look));
  } catch {}
}

export function forgetLook() {
  for (const part of lookParts) {
    document.documentElement.removeAttribute(`data-${part}`);
  }
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {}
}

/** Goes back to the remembered look, or to none if they've signed out. */
export function restoreLook() {
  let look: Look | null = null;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) look = readLook(JSON.parse(saved));
  } catch {}
  if (look) showLook(look);
  else forgetLook();
}

/** Runs before the first paint, so a page doesn't flash the default look. */
export const lookScript = `try{var l=JSON.parse(localStorage.getItem("${STORAGE_KEY}")||"{}");${JSON.stringify(lookParts)}.forEach(function(p){if(typeof l[p]==="string")document.documentElement.setAttribute("data-"+p,l[p])})}catch(e){}`;
