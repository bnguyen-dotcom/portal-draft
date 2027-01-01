import { isHex, readableColor } from "./color";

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
    custom: "Custom",
  },
  banner: { white: "White", color: "My color" },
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
  width: { standard: "Standard", wide: "Wide", full: "Full screen" },
} as const;

type Options = typeof lookOptions;
export type LookPart = keyof Options;
export type Look = { [Part in LookPart]: keyof Options[Part] } & {
  /** The color to use when `color` is "custom", as "#rrggbb". */
  custom: string;
};

/** Where the tabs are. The button beside Settings moves them. */
export const tabsPlaces = {
  top: "Across the top",
  // The first of the two sides, so its saved name doesn't say which.
  side: "Right side",
  left: "Left side",
} as const;
export type TabsPlace = keyof typeof tabsPlaces;
export const isTabsPlace = (value: unknown): value is TabsPlace =>
  typeof value === "string" && Object.hasOwn(tabsPlaces, value);

export const lookParts = Object.keys(lookOptions) as LookPart[];

export const defaultLook: Look = {
  color: "blue",
  banner: "white",
  style: "colorful",
  theme: "system",
  font: "standard",
  size: "medium",
  width: "standard",
  custom: "#155dfc",
};

/** Reads a saved look, using the default for anything missing or unknown. */
export function readLook(saved: unknown): Look {
  const values = (saved ?? {}) as Record<string, unknown>;
  const parts = Object.fromEntries(
    lookParts.map((part) => {
      const value = values[part];
      const isKnown =
        typeof value === "string" && Object.hasOwn(lookOptions[part], value);
      return [part, isKnown ? value : defaultLook[part]];
    }),
  ) as Omit<Look, "custom">;
  return {
    ...parts,
    custom: isHex(values.custom) ? values.custom : defaultLook.custom,
  };
}

export function readTabs(saved: unknown): TabsPlace {
  const tabs = (saved as { tabs?: unknown } | null)?.tabs;
  return isTabsPlace(tabs) ? tabs : "top";
}

/** How the attendance chart looks, which is kept with the rest. */
export type ChartLook = {
  hidden: boolean;
  color: string;
  /** The color to use when `color` is "Custom". */
  custom: string;
};

export function readChart(saved: unknown): ChartLook {
  const { hidden, color, custom } = ((saved as { chart?: unknown } | null)
    ?.chart ?? {}) as Record<string, unknown>;
  return {
    hidden: hidden === true,
    color: typeof color === "string" ? color.slice(0, 20) : "Blue",
    custom: isHex(custom) ? custom : "#7c3aed",
  };
}

/** Whether the clock on Home has a face, or only the time in numbers. */
export const clockLooks = { face: "Clock", numbers: "Numbers" } as const;
export type ClockLook = keyof typeof clockLooks;
export const isClockLook = (value: unknown): value is ClockLook =>
  typeof value === "string" && Object.hasOwn(clockLooks, value);

export function readClock(saved: unknown): ClockLook {
  const clock = (saved as { clock?: unknown } | null)?.clock;
  return isClockLook(clock) ? clock : "face";
}

/** Whether a line follows the mouse on line charts in Reports. */
export const readGuide = (saved: unknown) =>
  (saved as { guide?: unknown } | null)?.guide !== false;

const STORAGE_KEY = "portal-look";

/** Changes the page's look right away. app/globals.css has the styles. */
export function showLook(look: Look) {
  for (const part of lookParts) {
    document.documentElement.setAttribute(`data-${part}`, look[part]);
  }
  document.documentElement.style.setProperty(
    "--custom",
    readableColor(look.custom),
  );
}

export const showTabs = (place: TabsPlace) =>
  document.documentElement.setAttribute("data-tabs", place);

// Private windows can refuse storage. Then the look just arrives a bit later.
function remember(changes: Record<string, string>) {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...saved, ...changes }));
  } catch {}
}

export const rememberLook = (look: Look) =>
  remember({ ...look, accent: readableColor(look.custom) });
export const rememberTabs = (tabs: TabsPlace) => remember({ tabs });

export function forgetLook() {
  for (const part of lookParts) {
    document.documentElement.removeAttribute(`data-${part}`);
  }
  document.documentElement.removeAttribute("data-tabs");
  document.documentElement.style.removeProperty("--custom");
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
export const lookScript = `try{var l=JSON.parse(localStorage.getItem("${STORAGE_KEY}")||"{}");${JSON.stringify([...lookParts, "tabs"])}.forEach(function(p){if(typeof l[p]==="string")document.documentElement.setAttribute("data-"+p,l[p])});if(typeof l.accent==="string")document.documentElement.style.setProperty("--custom",l.accent)}catch(e){}`;
