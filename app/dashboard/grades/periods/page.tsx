import type { Metadata } from "next";
import { Suspense } from "react";
import { query } from "../../../lib/db";
import { requireUser } from "../../../lib/session";
import { NoAccess } from "../../allowed";
import type { Period } from "../data";
import { BackLink, failed, LoadError } from "../parts";
import { mutedClass } from "../styles";
import PeriodsForm from "./periods-form";

export const metadata: Metadata = {
  title: "Grading periods | Portal",
};

async function Periods() {
  const user = await requireUser();
  if (user.group !== "admin") return <NoAccess />;

  const data = await query<{
    district_id: string;
    district_name: string;
    school_year: string | null;
    periods: Period[];
  }>(
    `SELECT d.district_id, d.district_name, y.school_year,
       coalesce((
         SELECT jsonb_agg(jsonb_build_object('term', p.term,
           'from_day', p.from_day, 'to_day', p.to_day, 'closes_on', p.closes_on))
         FROM public.grading_periods p
         WHERE p.district_id = d.district_id AND p.school_year = y.school_year
       ), '[]') AS periods
     FROM public.districts d,
       (SELECT max(school_year) AS school_year FROM public.classes) y
     ORDER BY d.district_name`,
  ).catch(failed);
  if (!data) return <LoadError />;

  return data.rows.map(
    ({ district_id, district_name, school_year, periods }) =>
      school_year && (
        <PeriodsForm
          key={district_id}
          districtId={district_id}
          name={district_name}
          schoolYear={school_year}
          periods={periods}
        />
      ),
  );
}

export default function PeriodsPage() {
  return (
    <>
      <BackLink href="/dashboard/grades" label="Classes" />
      <h1 className="text-3xl font-semibold tracking-tight">Grading periods</h1>
      <p className={`mt-1 mb-6 max-w-2xl ${mutedClass}`}>
        Teachers can enter a term&apos;s grades from its first day until the end
        of the closing day. After that, only people who can correct grades can
        change them, and they must give a reason. Final grades follow the spring
        dates.
      </p>
      <Suspense fallback={<p>Loading…</p>}>
        <Periods />
      </Suspense>
    </>
  );
}
