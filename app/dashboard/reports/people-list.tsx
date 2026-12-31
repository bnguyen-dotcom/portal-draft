import Link from "next/link";
import DataTable from "../lists/data-table";
import { linkClass } from "../grades/styles";
import type { ReportId } from "./catalog";
import { reportOf } from "./catalog";
import type { Person } from "./result";
import { formatValue } from "./shapes";

const number = (value: number) =>
  value.toLocaleString("en-US", { maximumFractionDigits: 1 });

/** Students to sort and filter, each with a link to their record. */
export default function PeopleList({
  id,
  people,
  isRanked = false,
}: {
  id: ReportId;
  people: Person[];
  /** The report is this list, so each student gets a bar. */
  isRanked?: boolean;
}) {
  const { measure, unit, behind } = reportOf(id);
  const hasShare = people.some(({ den }) => den !== null);
  const most = Math.max(...people.map(({ num, den }) => den ?? num), 1);
  const isCredits = id === "credits";
  // A yes or no for each student says nothing the list doesn't already.
  const hasValue =
    isRanked || people.some(({ num, den }) => num > 1 || (den ?? 0) > 1);
  return (
    <DataTable
      inCard
      columns={[
        { key: "name", label: "Student" },
        { key: "grade", label: "Grade", type: "grade" },
        { key: "school", label: "School", pick: true },
        ...(hasValue
          ? [
              {
                key: "value",
                label: isCredits
                  ? "Credits"
                  : hasShare && measure === "percent"
                    ? "Percent"
                    : "Count",
                type: "number" as const,
              },
            ]
          : []),
        ...(isCredits
          ? [
              {
                key: "place",
                label: "For their grade",
                type: "number" as const,
              },
            ]
          : []),
      ]}
      rows={people.map(
        ({ id: student, name, grade, school, num, den, place }) => {
          const share = den ? (num / den) * 100 : null;
          const value = isCredits || share === null ? num : share;
          const text = isCredits
            ? `${number(num)} of ${den}`
            : share === null
              ? number(num)
              : `${formatValue(share, "percent")}`;
          return {
            id: student,
            values: [
              name,
              grade,
              school,
              ...(hasValue ? [value] : []),
              ...(isCredits ? [place] : []),
            ],
            cells: [
              <Link
                key="name"
                href={`/dashboard/students/${student}`}
                className={linkClass}
              >
                {name}
              </Link>,
              grade,
              school,
              ...(hasValue
                ? [
                    <span key="value" className="flex items-center gap-3">
                      {isRanked && (
                        <span
                          aria-hidden="true"
                          className="h-2.5 w-24 overflow-hidden rounded-full bg-zinc-200 sm:w-40 dark:bg-zinc-800"
                        >
                          <span
                            className="block h-full rounded-full bg-[#257de0] dark:bg-[#338ced]"
                            style={{
                              width: `${(num / (den ?? most)) * 100}%`,
                            }}
                          />
                        </span>
                      )}
                      <span className="whitespace-nowrap tabular-nums">
                        {text}
                        {behind === "none" && !isCredits && ` ${unit}`}
                      </span>
                    </span>,
                  ]
                : []),
              ...(isCredits
                ? [
                    <span
                      key="place"
                      className={
                        place < 0
                          ? "font-medium text-red-600 dark:text-red-400"
                          : ""
                      }
                    >
                      {place < 0
                        ? `${number(-place)} behind`
                        : place > 0
                          ? `${number(place)} ahead`
                          : "On track"}
                    </span>,
                  ]
                : []),
            ],
          };
        },
      )}
    />
  );
}
