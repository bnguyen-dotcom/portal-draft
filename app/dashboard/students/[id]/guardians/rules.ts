import { type Field, forms } from "../../../forms";

/** What a guardian's history keeps, and what each part is called. */
export const guardianDetails = forms.guardians.fields.filter(
  ({ name }) => name !== "student_id",
);

export const guardianFields: Field[] = [
  ...guardianDetails.map((field) =>
    field.name === "email"
      ? { ...field, hint: "This doesn't change the email they sign in with" }
      : field,
  ),
  {
    name: "reason",
    label: "Reason for the change",
    hint: "Needed when you turn off their access to records, such as a court order and its date. Only staff who can edit guardians see it.",
  },
];
