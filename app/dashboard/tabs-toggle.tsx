"use client";

import { useTransition } from "react";
import { rememberTabs, showTabs, type TabsPlace } from "../lib/look";
import { saveTabs } from "./settings/actions";

const frame = <rect x="2.5" y="3.5" width="15" height="13" rx="2" />;

/**
 * Moves the tabs between the top and the right side. The page's own attribute
 * says where they are now, so both labels are here and globals.css hides one.
 */
export default function TabsToggle({ className }: { className: string }) {
  const [isPending, startTransition] = useTransition();

  function move() {
    const before: TabsPlace =
      document.documentElement.dataset.tabs === "side" ? "side" : "top";
    const place = before === "side" ? "top" : "side";
    const show = (value: TabsPlace) => {
      showTabs(value);
      rememberTabs(value);
    };
    show(place);
    startTransition(async () => {
      const isSaved = await saveTabs(place).catch(() => false);
      if (!isSaved) {
        show(before);
        window.alert("Couldn't move the tabs. Please try again.");
      }
    });
  }

  return (
    <button
      type="button"
      onClick={move}
      disabled={isPending}
      // Phones are too narrow for tabs on the side.
      className={`max-md:hidden ${className}`}
    >
      <span className="tabs-to-side" title="Move tabs to the right side">
        <svg
          viewBox="0 0 20 20"
          aria-hidden="true"
          className="size-5 fill-none stroke-current stroke-[1.5]"
        >
          {frame}
          <path d="M12.5 3.5v13M14.5 7h1M14.5 10h1M14.5 13h1" />
        </svg>
        <span className="sr-only">Move tabs to the right side</span>
      </span>
      <span className="tabs-to-top" title="Move tabs to the top">
        <svg
          viewBox="0 0 20 20"
          aria-hidden="true"
          className="size-5 fill-none stroke-current stroke-[1.5]"
        >
          {frame}
          <path d="M2.5 8h15M5 5.8h2M9 5.8h2M13 5.8h2" />
        </svg>
        <span className="sr-only">Move tabs to the top</span>
      </span>
    </button>
  );
}
