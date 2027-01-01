import { can, type User } from "../lib/session";
import { COMPLETED, exitReasons } from "./students/[id]/enrollments/rules";

export type Field = {
  name: string;
  label: string;
  type?: "text" | "date" | "email" | "tel" | "checkbox" | "select";
  required?: boolean;
  hint?: string;
  /** Regular expression the whole value must match. */
  pattern?: string;
  /** Fixed choices for a select. */
  options?: string[];
  /** Loads a select's choices from the database. */
  source?: "districts" | "schools";
};

export type TableForm = {
  title: string;
  /** Where the Cancel link goes. */
  cancelHref: string;
  fields: Field[];
  /**
   * Asks for a 10-digit student_id, then saves that student's id and district
   * as student_uuid and district_id.
   */
  belongsToStudent?: boolean;
  /** The table has an updated_by column. */
  tracksUser?: boolean;
};

const district: Field = {
  name: "district_id",
  label: "District",
  type: "select",
  source: "districts",
  required: true,
};

const student: Field = {
  name: "student_id",
  label: "Student ID",
  required: true,
  pattern: "[0-9]{10}",
  hint: "The student's 10-digit ID",
};

/** The "add" forms, keyed by table name. Field names are column names. */
export const forms: Record<string, TableForm> = {
  students: {
    title: "Add student",
    cancelHref: "/dashboard/students",
    tracksUser: true,
    fields: [
      district,
      { ...student, hint: "10 digits" },
      { name: "local_id", label: "Local ID" },
      { name: "first_name", label: "First name", required: true },
      { name: "middle_name", label: "Middle name" },
      { name: "last_name", label: "Last name", required: true },
      { name: "preferred_name", label: "Preferred name" },
      {
        name: "date_of_birth",
        label: "Date of birth",
        type: "date",
        required: true,
      },
      {
        name: "gender",
        label: "Gender",
        type: "select",
        options: ["F", "M", "X"],
      },
      { name: "address_line1", label: "Address line 1" },
      { name: "address_line2", label: "Address line 2" },
      { name: "city", label: "City" },
      { name: "state", label: "State" },
      { name: "zip_code", label: "ZIP code" },
      { name: "home_language", label: "Home language" },
      {
        name: "status",
        label: "Status",
        type: "select",
        options: ["Active", "Withdrawn", "Transferred", "Graduated"],
        required: true,
      },
    ],
  },
  enrollments: {
    title: "Add enrollment",
    cancelHref: "/dashboard/students",
    belongsToStudent: true,
    tracksUser: true,
    fields: [
      student,
      {
        name: "school_id",
        label: "School",
        type: "select",
        source: "schools",
        required: true,
      },
      {
        name: "school_year",
        label: "School year",
        required: true,
        hint: "For example, 2026-2027",
      },
      { name: "grade_level", label: "Grade level", required: true },
      { name: "entry_date", label: "Entry date", type: "date", required: true },
      { name: "exit_date", label: "Exit date", type: "date" },
      {
        name: "exit_reason",
        label: "Exit reason",
        type: "select",
        options: [...Object.keys(exitReasons), COMPLETED],
      },
    ],
  },
  guardians: {
    title: "Add guardian",
    cancelHref: "/dashboard/students",
    belongsToStudent: true,
    tracksUser: true,
    fields: [
      student,
      { name: "first_name", label: "First name", required: true },
      { name: "last_name", label: "Last name", required: true },
      { name: "relationship", label: "Relationship" },
      { name: "phone", label: "Phone", type: "tel" },
      { name: "email", label: "Email", type: "email" },
      { name: "preferred_language", label: "Preferred language" },
      { name: "is_primary", label: "Primary guardian", type: "checkbox" },
      { name: "can_pick_up", label: "Can pick up student", type: "checkbox" },
      { name: "can_view_records", label: "Can view records", type: "checkbox" },
    ],
  },
  schools: {
    title: "Add school",
    cancelHref: "/dashboard/schools",
    fields: [
      district,
      {
        name: "school_id",
        label: "School ID",
        hint: "Leave blank to create one automatically",
      },
      { name: "school_name", label: "School name", required: true },
      { name: "school_level", label: "School level" },
      { name: "lowest_grade", label: "Lowest grade" },
      { name: "highest_grade", label: "Highest grade" },
      { name: "city", label: "City" },
      { name: "state", label: "State" },
      { name: "zip_code", label: "ZIP code" },
    ],
  },
  districts: {
    title: "Add district",
    cancelHref: "/dashboard",
    fields: [
      {
        name: "district_id",
        label: "District ID",
        hint: "Leave blank to create one automatically",
      },
      { name: "district_name", label: "District name", required: true },
    ],
  },
};

/** Whether someone can add records to a table. */
export function canAdd(user: User, table: string) {
  switch (table) {
    case "students":
    case "enrollments":
    case "guardians":
      return can(user, "edit_students");
    case "schools":
      return can(user, "edit_schools");
    default:
      return user.group === "admin";
  }
}

/**
 * District is left out because a student's enrollments and guardians are tied
 * to it, so it can't be changed on its own.
 */
export const studentEditFields = forms.students.fields.filter(
  (field) => field.name !== "district_id",
);
