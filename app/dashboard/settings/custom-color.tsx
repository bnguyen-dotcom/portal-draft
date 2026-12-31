"use client";

import { type PointerEvent, useId, useState } from "react";
import {
  hexToHsv,
  type Hsv,
  hsvToHex,
  isHex,
  readableColor,
} from "../../lib/color";
import { inputClass, mutedClass } from "../grades/styles";

/** Picks any color, with a wheel or by typing its hex code. */
export default function CustomColor({
  value,
  onChange,
}: {
  value: string;
  onChange: (hex: string) => void;
}) {
  // Kept apart from the hex code, which forgets the hue of black and gray.
  const [hsv, setHsv] = useState(() => hexToHsv(value));
  const [text, setText] = useState(value);
  const errorId = useId();
  const typed = text.trim().toLowerCase().replace(/^#?/, "#");
  const isValid = isHex(typed);

  function pick(next: Hsv) {
    const hex = hsvToHex(next);
    setHsv(next);
    setText(hex);
    onChange(hex);
  }

  function pickAt(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - box.left - box.width / 2;
    const y = event.clientY - box.top - box.height / 2;
    pick({
      h: ((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360,
      s: Math.min(1, Math.hypot(x, y) / (box.width / 2)),
      // From black, every color on the wheel would still be black.
      v: hsv.v < 0.05 ? 1 : hsv.v,
    });
  }

  const angle = (hsv.h * Math.PI) / 180;
  return (
    <div className="mt-3 flex w-fit max-w-full flex-wrap items-center gap-6 rounded-xl border border-zinc-300 p-4 dark:border-zinc-700">
      {/* The hex code and the slider do the same for people without a mouse. */}
      <div
        aria-hidden="true"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          pickAt(event);
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            pickAt(event);
          }
        }}
        data-wheel=""
        className="relative size-44 shrink-0 cursor-crosshair touch-none rounded-full"
        style={{
          background:
            "radial-gradient(closest-side, #fff, transparent), conic-gradient(#f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)",
        }}
      >
        <span
          className="pointer-events-none absolute inset-0 rounded-full bg-black"
          style={{ opacity: 1 - hsv.v }}
        />
        <span
          className="pointer-events-none absolute size-5 -translate-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_#000]"
          style={{
            left: `${50 + Math.sin(angle) * hsv.s * 50}%`,
            top: `${50 - Math.cos(angle) * hsv.s * 50}%`,
            background: hsvToHex(hsv),
          }}
        />
      </div>
      <div className="flex w-56 flex-col gap-4">
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Hex color
          <input
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              const hex = event.target.value
                .trim()
                .toLowerCase()
                .replace(/^#?/, "#");
              if (isHex(hex)) {
                setHsv(hexToHsv(hex));
                onChange(hex);
              }
            }}
            maxLength={9}
            spellCheck={false}
            autoComplete="off"
            aria-invalid={!isValid}
            aria-describedby={errorId}
            className={`w-32 font-mono ${inputClass}`}
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Brightness
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(hsv.v * 100)}
            onChange={(event) =>
              pick({ ...hsv, v: Number(event.target.value) / 100 })
            }
            className="accent-blue-600"
          />
        </label>
        <p id={errorId} role="status" className={mutedClass}>
          {!isValid
            ? "Use # and six characters, such as #1a7f64."
            : readableColor(value) !== value
              ? "Buttons use a darker shade of this, so their white text is easy to read."
              : ""}
        </p>
      </div>
    </div>
  );
}
