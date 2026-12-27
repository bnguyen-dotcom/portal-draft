import type { Field } from "./forms";

const MAX_LENGTH = 500;

/**
 * Reads and checks submitted fields. `values` is the text to show again if
 * saving fails, and `columns` holds what to save, with null for empty fields.
 */
export function parseForm(fields: Field[], formData: FormData) {
  const values: Record<string, string> = {};
  for (const field of fields) {
    values[field.name] = String(formData.get(field.name) ?? "").trim();
  }

  const columns: Record<string, string | boolean | null> = {};
  const fail = (error: string) => ({ values, columns, error });

  for (const field of fields) {
    const value = values[field.name];
    if (field.type === "checkbox") {
      columns[field.name] = value === "on";
      continue;
    }
    if (!value) {
      if (field.required) return fail(`${field.label} is required.`);
      columns[field.name] = null;
      continue;
    }
    if (value.length > MAX_LENGTH) return fail(`${field.label} is too long.`);
    if (field.pattern && !new RegExp(`^(?:${field.pattern})$`).test(value)) {
      return fail(`${field.label} isn't valid. Expected: ${field.hint}.`);
    }
    if (field.options && !field.options.includes(value)) {
      return fail(`${field.label} isn't valid.`);
    }
    columns[field.name] = value;
  }
  return { values, columns, error: "" };
}
