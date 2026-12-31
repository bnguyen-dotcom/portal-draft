/** Colors as "#rrggbb", for the custom color in Settings. */
export const isHex = (value: unknown): value is string =>
  typeof value === "string" && /^#[0-9a-f]{6}$/.test(value);

/** Hue in degrees, and saturation and brightness from 0 to 1. */
export type Hsv = { h: number; s: number; v: number };

const toRgb = (hex: string) =>
  [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));

const toHex = (rgb: number[]) =>
  `#${rgb.map((part) => Math.round(part).toString(16).padStart(2, "0")).join("")}`;

export function hexToHsv(hex: string): Hsv {
  const [r, g, b] = toRgb(hex).map((part) => part / 255);
  const v = Math.max(r, g, b);
  const range = v - Math.min(r, g, b);
  let h = 0;
  if (range > 0) {
    if (v === r) h = ((g - b) / range) % 6;
    else if (v === g) h = (b - r) / range + 2;
    else h = (r - g) / range + 4;
  }
  return { h: (h * 60 + 360) % 360, s: v === 0 ? 0 : range / v, v };
}

export function hsvToHex({ h, s, v }: Hsv) {
  return toHex(
    [5, 3, 1].map((offset) => {
      const k = (offset + h / 60) % 6;
      return 255 * v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1)));
    }),
  );
}

/** How bright a color looks, from 0 to 1, as the WCAG contrast rules say. */
function luminance(rgb: number[]) {
  const [r, g, b] = rgb.map((part) => {
    const value = part / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** How easy two colors are to tell apart, from 1 (the same) to 21. */
export function contrast(one: string, two: string) {
  const [low, high] = [one, two]
    .map((hex) => luminance(toRgb(hex)))
    .sort((a, b) => a - b);
  return (high + 0.05) / (low + 0.05);
}

/** The color, made as dark as it needs to be for white text on it. */
export function readableColor(hex: string) {
  let rgb = toRgb(hex);
  while (1.05 / (luminance(rgb.map(Math.round)) + 0.05) < 4.5) {
    rgb = rgb.map((part) => part * 0.97);
  }
  return toHex(rgb);
}
