"use client";

import Link from "next/link";
import { useId, useRef, useState } from "react";
import { logout } from "../../actions";
import PhotoControls from "../photo-controls";
import StudentPhoto from "../student-photo";
import { finishOwnPhoto, removeOwnPhoto, startOwnPhoto } from "./actions";
import type { Profile } from "./data";

const itemClass =
  "flex w-full cursor-pointer items-center rounded-lg px-3 py-2 text-left font-medium hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-blue-600 dark:hover:bg-zinc-900";

const formatBirthday = (monthDay: string) =>
  new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`2024-${monthDay}`));

/** The person's picture. Clicking it opens their information and settings. */
export default function ProfileMenu({
  username,
  group,
  recordHref,
  profile,
}: {
  username: string;
  group: string;
  /** A student's own record. */
  recordHref?: string;
  /** Null if it couldn't be loaded. Settings and Sign out still work. */
  profile: Profile | null;
}) {
  const id = useId();
  const menu = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ top: 58, right: 16 });
  const close = () => menu.current?.hidePopover();

  const name = profile?.name ?? username;
  const words = name.split(/[\s-]+/).filter(Boolean);
  const picture = (size: "small" | "medium") => (
    <StudentPhoto
      url={profile?.photoUrl}
      firstName={words[0] ?? ""}
      lastName={words.length > 1 ? words.at(-1)! : ""}
      size={size}
    />
  );
  const details = [
    { label: "Username", value: username },
    ...(profile?.email ? [{ label: "Email", value: profile.email }] : []),
    ...(profile?.about ?? []),
    ...(profile?.birthday
      ? [{ label: "Birthday", value: formatBirthday(profile.birthday) }]
      : []),
  ];

  return (
    <>
      <button
        type="button"
        popoverTarget={id}
        aria-label={`Your profile: ${name}`}
        title={name}
        onClick={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          setPosition({
            top: box.bottom + 6,
            right: document.documentElement.clientWidth - box.right,
          });
        }}
        className="cursor-pointer rounded-full uppercase hover:ring-2 hover:ring-blue-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 banner:hover:ring-white banner:focus-visible:outline-white"
      >
        {picture("small")}
      </button>
      <div
        ref={menu}
        id={id}
        popover="auto"
        style={{ ...position, left: "auto", bottom: "auto" }}
        className="fixed m-0 max-h-[80vh] w-72 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl border border-zinc-200 bg-white p-2 text-sm text-zinc-900 shadow-lg dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
      >
        <div className="flex items-center gap-3 p-3">
          <span className="uppercase">{picture("medium")}</span>
          <div className="min-w-0">
            <p className="text-base font-semibold break-words">{name}</p>
            <p className="text-zinc-600 dark:text-zinc-400">{group}</p>
          </div>
        </div>
        {profile && (
          <div className="px-3">
            <PhotoControls
              hasPhoto={profile.hasOwnPhoto}
              start={startOwnPhoto}
              finish={finishOwnPhoto}
              remove={removeOwnPhoto}
            />
          </div>
        )}
        <dl className="mt-1 flex flex-col gap-2 border-y border-zinc-200 px-3 py-3 dark:border-zinc-800">
          {details.map(({ label, value }) => (
            <div key={label}>
              <dt className="text-xs text-zinc-600 dark:text-zinc-400">
                {label}
              </dt>
              <dd className="break-words">{value}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-2">
          {recordHref && (
            <Link href={recordHref} onClick={close} className={itemClass}>
              My record
            </Link>
          )}
          <Link
            href="/dashboard/settings"
            onClick={close}
            className={itemClass}
          >
            Settings
          </Link>
          <form action={logout}>
            <button type="submit" className={itemClass}>
              Sign out
            </button>
          </form>
        </div>
      </div>
    </>
  );
}
