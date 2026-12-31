import Form from "next/form";
import { inputClass, secondaryClass } from "../grades/styles";
import type { School } from "./data";

/** The chosen school, or the only one. */
export const chooseSchool = (
  schools: School[],
  requested: string | string[] | undefined,
) =>
  schools.find((item) => item.school_id === requested) ??
  (schools.length === 1 ? schools[0] : undefined);

export default function SchoolPicker({
  action,
  schools,
  school,
}: {
  action: string;
  schools: School[];
  school?: School;
}) {
  if (schools.length < 2) return null;
  return (
    <Form
      key={school?.school_id}
      action={action}
      className="mb-6 flex flex-wrap items-end gap-3"
    >
      <label className="flex min-w-0 flex-col gap-1 text-sm font-medium">
        School
        <select
          name="school"
          required
          defaultValue={school?.school_id ?? ""}
          className={inputClass}
        >
          <option value="">Choose a school</option>
          {schools.map((item) => (
            <option key={item.school_id} value={item.school_id}>
              {item.school_name}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" className={secondaryClass}>
        Show
      </button>
    </Form>
  );
}
