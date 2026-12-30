"use client";

import { useState } from "react";
import {
  calculateGrade,
  formatScore,
  readScore,
  type Scale,
  type Score,
  type Term,
  termLabels,
} from "../../grades/rules";
import { inputClass, mutedClass, secondaryClass } from "../../grades/styles";
import { formatGrade } from "./grades";

export type WhatIfClass = {
  class_id: string;
  course_name: string;
  scale: Scale;
  term: Term;
  work: { assignment_id: string; title: string; points: number; score: Score }[];
};

const keyOf = ({ class_id, term }: WhatIfClass) => `${class_id}:${term}`;

/** Reads a typed score. Returns null if it can't be one. */
function readTyped(text: string, scale: Scale, points: number) {
  const score = readScore(text, scale, points);
  return score === "missing" || score === "excused" ? null : score;
}

function ScoreInput({
  label,
  scale,
  points,
  value,
  onChange,
}: {
  label: string;
  scale: Scale;
  points: number;
  value: string;
  onChange: (value: string) => void;
}) {
  if (scale === "1-4") {
    return (
      <select
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={`w-20 ${inputClass}`}
      >
        <option value="">—</option>
        {["1", "2", "3", "4"].map((score) => (
          <option key={score}>{score}</option>
        ))}
      </select>
    );
  }
  return (
    <input
      aria-label={label}
      aria-invalid={readTyped(value, scale, points) === null}
      inputMode="decimal"
      autoComplete="off"
      maxLength={7}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={`w-20 aria-invalid:border-red-600 dark:aria-invalid:border-red-400 ${inputClass}`}
    />
  );
}

function Calculator({ item }: { item: WhatIfClass }) {
  const { scale, work } = item;
  // Typed scores by assignment id. Blank means the real one still counts.
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [extra, setExtra] = useState({ score: "", points: "" });

  const isPercent = scale === "percent";
  const values = work.map(({ assignment_id, points }) =>
    readTyped(typed[assignment_id] ?? "", scale, points),
  );
  const imagined = work.map(({ points, score }, index) => ({
    points,
    score: values[index] || score,
  }));
  const extraPoints = isPercent ? Number(extra.points) : 4;
  const hasPoints =
    !isPercent || (/^\d{1,4}(\.\d)?$/.test(extra.points.trim()) && extraPoints > 0);
  const extraScore = hasPoints
    ? readTyped(extra.score, scale, extraPoints)
    : null;
  const isWrong =
    values.includes(null) ||
    (extraScore === null && !!extra.score.trim() && !!extra.points.trim());

  const now = calculateGrade(scale, work);
  const then = calculateGrade(
    scale,
    extraScore
      ? [...imagined, { points: extraPoints, score: extraScore }]
      : imagined,
  );
  const isTouched =
    Object.values(typed).some(Boolean) || !!extra.score || !!extra.points;

  return (
    <>
      <dl className="my-4 grid grid-cols-2 gap-4">
        <div>
          <dt className={mutedClass}>From scores now</dt>
          <dd className="text-xl font-semibold">{formatGrade(now, scale)}</dd>
        </div>
        <div aria-live="polite">
          <dt className={mutedClass}>What if</dt>
          <dd className="text-xl font-semibold text-blue-600 dark:text-blue-400">
            {formatGrade(then, scale)}
          </dd>
        </div>
      </dl>
      <ul className="divide-y divide-zinc-100 dark:divide-zinc-900">
        {work.map(({ assignment_id, title, points, score }) => (
          <li
            key={assignment_id}
            className="flex items-center justify-between gap-4 py-2"
          >
            <span className="min-w-0 break-words">
              <span className="font-medium">{title}</span>
              <span className={`block ${mutedClass}`}>
                {formatScore(score, scale, points)}
                {isPercent && Number.isNaN(Number(score || "x")) &&
                  ` · ${points} points`}
              </span>
            </span>
            <ScoreInput
              label={`What if score for ${title}`}
              scale={scale}
              points={points}
              value={typed[assignment_id] ?? ""}
              onChange={(value) =>
                setTyped((all) => ({ ...all, [assignment_id]: value }))
              }
            />
          </li>
        ))}
        <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2">
          <span>
            <span className="font-medium">Something else</span>
            <span className={`block ${mutedClass}`}>
              Work that isn&apos;t listed yet
            </span>
          </span>
          <span className="flex items-center gap-2">
            <ScoreInput
              label="What if score for something else"
              scale={scale}
              // Until the points are typed, any score is fine.
              points={hasPoints ? extraPoints : 9999}
              value={extra.score}
              onChange={(score) => setExtra((all) => ({ ...all, score }))}
            />
            {isPercent && (
              <>
                out of
                <input
                  aria-label="Points for something else"
                  aria-invalid={!!extra.points.trim() && !hasPoints}
                  inputMode="decimal"
                  autoComplete="off"
                  maxLength={6}
                  value={extra.points}
                  onChange={(event) =>
                    setExtra((all) => ({ ...all, points: event.target.value }))
                  }
                  className={`w-20 aria-invalid:border-red-600 dark:aria-invalid:border-red-400 ${inputClass}`}
                />
              </>
            )}
          </span>
        </li>
      </ul>
      {isWrong && (
        <p role="alert" className="mt-2 text-sm text-red-600 dark:text-red-400">
          A score must be a number from 0 to the points it&apos;s worth, with at
          most one decimal.
        </p>
      )}
      <button
        type="button"
        disabled={!isTouched}
        onClick={() => {
          setTyped({});
          setExtra({ score: "", points: "" });
        }}
        className={`mt-3 ${secondaryClass}`}
      >
        Clear
      </button>
    </>
  );
}

/** Tries out scores to see the grade they'd give. Nothing is sent or saved. */
export default function WhatIf({
  classes,
  term,
}: {
  classes: WhatIfClass[];
  /** The term to start on, if it has any work. */
  term: Term;
}) {
  const [chosen, setChosen] = useState(() =>
    keyOf(classes.find((item) => item.term === term) ?? classes[0]),
  );
  // The list can change while the page is open.
  const item = classes.find((one) => keyOf(one) === chosen) ?? classes[0];
  const terms = (["fall", "spring"] as const).filter((value) =>
    classes.some((one) => one.term === value),
  );
  return (
    <>
      <p className={`mb-4 ${mutedClass}`}>
        Type a score you might get to see how it would change the grade. Nothing
        here is saved, and the teacher&apos;s grade is the one that counts.
      </p>
      <label className="flex flex-col items-start gap-1 text-sm font-medium">
        Class
        <select
          value={keyOf(item)}
          onChange={(event) => setChosen(event.target.value)}
          className={inputClass}
        >
          {terms.map((value) => (
            <optgroup key={value} label={termLabels[value]}>
              {classes
                .filter((one) => one.term === value)
                .map((one) => (
                  <option key={keyOf(one)} value={keyOf(one)}>
                    {one.course_name} ({termLabels[value]})
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </label>
      <Calculator key={keyOf(item)} item={item} />
    </>
  );
}
