"use client";

import Image from "next/image";
import { useEffect, useState, useSyncExternalStore } from "react";
import autumn from "./sign-in-photos/autumn.jpg";
import beach from "./sign-in-photos/beach.jpg";
import desert from "./sign-in-photos/desert.jpg";
import lake from "./sign-in-photos/lake.jpg";
import snow from "./sign-in-photos/snow.jpg";
import wildflowers from "./sign-in-photos/wildflowers.jpg";

// All in the public domain, from Wikimedia Commons.
const photos = [
  { name: "Lake McDonald, Montana", src: lake },
  { name: "Mountain wildflowers", src: wildflowers },
  { name: "Yosemite in autumn", src: autumn },
  { name: "Sunset in Joshua Tree", src: desert },
  { name: "Snowy mountains", src: snow },
  { name: "Sunset on the coast", src: beach },
];
const SECONDS = 7;

const reducedMotion = "(prefers-reduced-motion: reduce)";
function watchMotion(onChange: () => void) {
  const media = window.matchMedia(reducedMotion);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

const controlClass =
  "flex size-8 cursor-pointer items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-white";

/** Nature photos that slide past behind the sign-in form. */
export default function PhotoSlides() {
  const [{ current, previous }, setShown] = useState({
    current: 0,
    previous: -1,
  });
  // The first photo loads with the page, and the others soon after.
  const [hasOthers, setHasOthers] = useState(false);
  const [choice, setChoice] = useState<"play" | "pause" | null>(null);
  const prefersStill = useSyncExternalStore(
    watchMotion,
    () => window.matchMedia(reducedMotion).matches,
    () => false,
  );
  const isPlaying = choice ? choice === "play" : !prefersStill;

  function show(index: number) {
    if (index === current) return;
    setShown({ current: index, previous: current });
    setHasOthers(true);
  }

  useEffect(() => {
    const timer = setTimeout(() => setHasOthers(true), 1500);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!isPlaying) return;
    const timer = setTimeout(
      () =>
        setShown({ current: (current + 1) % photos.length, previous: current }),
      SECONDS * 1000,
    );
    return () => clearTimeout(timer);
  }, [current, isPlaying]);

  return (
    <>
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 overflow-hidden bg-slate-800"
      >
        {(hasOthers ? photos : photos.slice(0, 1)).map(
          ({ name, src }, index) => (
            <div
              key={name}
              className={`absolute inset-0 ${
                index === current
                  ? "translate-x-0 transition-transform duration-1000 ease-in-out motion-reduce:transition-none"
                  : index === previous
                    ? "-translate-x-full transition-transform duration-1000 ease-in-out motion-reduce:transition-none"
                    : "invisible translate-x-full"
              }`}
            >
              <Image
                src={src}
                alt=""
                fill
                sizes="100vw"
                placeholder="blur"
                loading="eager"
                fetchPriority={index === 0 ? "high" : "low"}
                className="object-cover"
              />
            </div>
          ),
        )}
        <div className="absolute inset-0 bg-black/15 dark:bg-black/45" />
      </div>

      <div
        role="group"
        aria-label="Background photos"
        className="absolute inset-x-0 bottom-4 mx-auto flex w-fit items-center rounded-full bg-black/60 px-2 text-white"
      >
        <button
          type="button"
          aria-label={isPlaying ? "Pause the photos" : "Play the photos"}
          onClick={() => setChoice(isPlaying ? "pause" : "play")}
          className={controlClass}
        >
          <svg viewBox="0 0 16 16" aria-hidden="true" className="size-4">
            <path
              fill="currentColor"
              d={isPlaying ? "M4 3h3v10H4zM9 3h3v10H9z" : "M5 3l8 5-8 5z"}
            />
          </svg>
        </button>
        {photos.map(({ name }, index) => (
          <button
            key={name}
            type="button"
            aria-label={name}
            aria-current={index === current}
            title={name}
            onClick={() => show(index)}
            className={`${controlClass} max-sm:w-7`}
          >
            <span
              className={`size-2.5 rounded-full border border-white ${index === current ? "bg-white" : ""}`}
            />
          </button>
        ))}
      </div>
    </>
  );
}
