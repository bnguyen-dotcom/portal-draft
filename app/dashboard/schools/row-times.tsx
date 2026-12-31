import { type Bells, meets } from "../calendar/days";
import { mutedClass } from "../grades/styles";
import { type BellRow, rowGrades, rowName, rowTime } from "./bell-rows";

/** A school's rows, to read. Odd and even days are listed apart. */
export default function RowTimes({
  rows,
  schedule = "daily",
}: {
  rows: BellRow[];
  schedule?: Bells["bell_schedule"];
}) {
  const days =
    schedule === "daily"
      ? [{ label: "Every day", index: 0 }]
      : [
          { label: "Odd days", index: 0 },
          { label: "Even days", index: 1 },
        ];
  return (
    <div className="flex flex-wrap gap-x-12 gap-y-4 text-sm">
      {days.map(({ label, index }) => (
        <div key={label}>
          <h3 className="mb-1 font-medium">{label}</h3>
          <ul className={mutedClass}>
            {rows
              .filter(
                ({ period }) =>
                  period === null ||
                  meets({ bell_schedule: schedule }, period, index),
              )
              .map((row, position) => (
                <li key={position}>
                  {rowName(row)}: {rowTime(row)}
                  {row.from !== null && ` · ${rowGrades(row)}`}
                </li>
              ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
