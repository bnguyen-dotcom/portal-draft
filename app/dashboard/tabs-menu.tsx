"use client";

import { useId, useRef, useState, useTransition } from "react";
import {
  isTabsPlace,
  rememberTabs,
  showTabs,
  type TabsPlace,
  tabsPlaces,
} from "../lib/look";
import { saveTabs } from "./settings/actions";

/** Where the tabs are in each little picture of the page. */
const lines: Record<TabsPlace, string> = {
  top: "M2.5 8h15M5 5.8h2M9 5.8h2M13 5.8h2",
  side: "M12.5 3.5v13M14.5 7h1M14.5 10h1M14.5 13h1",
  left: "M7.5 3.5v13M4.5 7h1M4.5 10h1M4.5 13h1",
};

function Picture({ place }: { place: TabsPlace }) {
  return (
    <svg
      viewBox="0 0 20 20"
      aria-hidden="true"
      className="size-5 shrink-0 fill-none stroke-current stroke-[1.5]"
    >
      <rect x="2.5" y="3.5" width="15" height="13" rx="2" />
      <path d={lines[place]} />
    </svg>
  );
}

/** The page's own attribute says where the tabs are now. */
function currentPlace(): TabsPlace {
  const { tabs } = document.documentElement.dataset;
  return isTabsPlace(tabs) ? tabs : "top";
}

/** Moves the tabs to the top, the right side or the left side. */
export default function TabsMenu({ className }: { className: string }) {
  const id = useId();
  const menu = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState<TabsPlace>("top");
  const [isPending, startTransition] = useTransition();
  const [position, setPosition] = useState({ top: 0, right: 0 });

  function move(place: TabsPlace) {
    menu.current?.hidePopover();
    const before = currentPlace();
    if (place === before) return;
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
    // Phones are too narrow for tabs on the side.
    <div className="max-md:hidden">
      <button
        type="button"
        popoverTarget={id}
        disabled={isPending}
        title="Move the tabs"
        aria-label="Move the tabs"
        onClick={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          setCurrent(currentPlace());
          setPosition({
            top: box.bottom + 6,
            right: document.documentElement.clientWidth - box.right,
          });
        }}
        className={className}
      >
        <Picture place="side" />
      </button>
      <div
        ref={menu}
        id={id}
        popover="auto"
        style={{ ...position, left: "auto", bottom: "auto" }}
        className="fixed m-0 w-52 rounded-xl border border-zinc-200 bg-white p-2 text-sm text-zinc-900 shadow-lg dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
      >
        <p className="px-2 py-1 font-semibold">Show the tabs</p>
        {(Object.keys(tabsPlaces) as TabsPlace[]).map((place) => (
          <button
            key={place}
            type="button"
            aria-pressed={place === current}
            onClick={() => move(place)}
            className={`flex w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-left font-medium focus-visible:outline-2 focus-visible:outline-blue-600 ${
              place === current
                ? "bg-blue-600 text-white"
                : "hover:bg-zinc-100 dark:hover:bg-zinc-900"
            }`}
          >
            <Picture place={place} />
            {tabsPlaces[place]}
          </button>
        ))}
      </div>
    </div>
  );
}
