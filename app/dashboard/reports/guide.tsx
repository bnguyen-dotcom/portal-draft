"use client";

import {
  createContext,
  type ReactNode,
  startTransition,
  useContext,
  useState,
} from "react";
import { saveGuide } from "../settings/actions";

const Guide = createContext({
  isOn: true,
  change: (_isOn: boolean) => {},
});

/** Whether a line follows the mouse on the line charts inside. */
export const useGuide = () => useContext(Guide).isOn;

/** Every chart on a page shares the setting, which is kept for next time. */
export function GuideProvider({
  saved,
  children,
}: {
  saved: boolean;
  children: ReactNode;
}) {
  const [isOn, setIsOn] = useState(saved);
  function change(next: boolean) {
    setIsOn(next);
    startTransition(() => saveGuide(next).catch(() => {}));
  }
  return <Guide value={{ isOn, change }}>{children}</Guide>;
}

export function GuideSwitch() {
  const { isOn, change } = useContext(Guide);
  return (
    <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
      <input
        type="checkbox"
        checked={isOn}
        onChange={(event) => change(event.target.checked)}
        className="size-4 accent-blue-600"
      />
      Line follows the mouse on line charts
    </label>
  );
}
