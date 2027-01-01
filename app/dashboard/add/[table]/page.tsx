import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { visibleSchools } from "../../../lib/access";
import { query } from "../../../lib/db";
import { requireUser, type User } from "../../../lib/session";
import { addRecord } from "../../actions";
import { NoAccess } from "../../allowed";
import { canAdd, forms, type Field } from "../../forms";
import RecordForm, { type Option } from "../../record-form";

export const metadata: Metadata = {
  title: "Add record | Portal",
};

/** Each query is given a condition for the schools (s) someone can see. */
const optionQueries: Record<
  NonNullable<Field["source"]>,
  (condition: string) => string
> = {
  districts: (condition) => `SELECT district_id AS value, district_name AS label
    FROM public.districts d WHERE ${condition === "TRUE"} OR EXISTS (
      SELECT 1 FROM public.schools s
      WHERE s.district_id = d.district_id AND ${condition})
    ORDER BY district_name`,
  schools: (condition) => `SELECT s.school_id AS value,
      s.school_name || ' (' || d.district_name || ')' AS label
    FROM public.schools s JOIN public.districts d USING (district_id)
    WHERE ${condition} ORDER BY s.school_name`,
};

/** Loads the choices for every select, keyed by field name. */
async function loadOptions(user: User, fields: Field[]) {
  const options: Record<string, Option[]> = {};
  for (const field of fields) {
    if (field.options) {
      options[field.name] = field.options.map((value) => ({
        value,
        label: value,
      }));
    } else if (field.source) {
      const params: unknown[] = [];
      const condition = visibleSchools(user, "s.school_id", params);
      const { rows } = await query<Option>(
        optionQueries[field.source](condition),
        params,
      );
      options[field.name] = rows;
    }
  }
  return options;
}

async function AddRecord({
  params,
  searchParams,
}: PageProps<"/dashboard/add/[table]">) {
  const user = await requireUser();

  const [{ table }, { student }] = await Promise.all([params, searchParams]);
  if (!Object.hasOwn(forms, table)) notFound();
  if (!canAdd(user, table)) return <NoAccess />;
  const form = forms[table];

  const options = await loadOptions(user, form.fields).catch(
    (error: { code?: string }) => {
      console.error("Loading form choices failed:", error.code ?? error);
      return null;
    },
  );
  const missing =
    options &&
    form.fields.find((field) => field.source && !options[field.name].length);

  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold tracking-tight">
        {form.title}
      </h1>
      {!options ? (
        <p role="alert" className="text-red-600 dark:text-red-400">
          Couldn&apos;t load this form. Check that the database is connected and
          its tables have been created.
        </p>
      ) : missing?.source ? (
        <p>
          You need to add a {missing.label.toLowerCase()} first.{" "}
          <Link
            href={`/dashboard/add/${missing.source}`}
            className="font-medium text-blue-600 hover:underline dark:text-blue-400"
          >
            {forms[missing.source].title}
          </Link>
        </p>
      ) : (
        <RecordForm
          key={table}
          action={addRecord.bind(null, table)}
          cancelHref={form.cancelHref}
          fields={form.fields}
          options={options}
          initialValues={
            form.belongsToStudent && typeof student === "string"
              ? { student_id: student.slice(0, 10) }
              : undefined
          }
        />
      )}
    </>
  );
}

export default function AddRecordPage({
  params,
  searchParams,
}: PageProps<"/dashboard/add/[table]">) {
  return (
    <main className="flex-1 bg-zinc-100 px-4 py-12 font-sans dark:bg-black">
      <div className="mx-auto w-full max-w-3xl">
        <Link
          href="/dashboard"
          className="mb-6 inline-block text-sm font-medium hover:underline"
        >
          ← Home
        </Link>
        <Suspense fallback={<p>Loading…</p>}>
          <AddRecord params={params} searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}
