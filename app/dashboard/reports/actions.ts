"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { logAccess } from "../../lib/access";
import { query } from "../../lib/db";
import { getUser, type User } from "../../lib/session";
import type { SaveState } from "../grades/actions";
import {
  isReportId,
  isStarter,
  type ReportId,
  reportOf,
  starters,
} from "./catalog";
import { canSeeReport, loadBehind, loadChoices, settle } from "./data";
import { optionNames, readOptions } from "./options";
import type { Person } from "./result";
import {
  loadSaved,
  MAX_SAVED,
  type SavedReport,
  suggested,
  usualStarter,
} from "./saved";

const failed = (message: string): SaveState => ({ message, isError: true });
const COULD_NOT_SAVE = "Couldn't save. Please try again.";

// Actions can be called directly, so each one checks who is calling.
async function requireSignedIn() {
  const user = await getUser();
  if (!user) redirect("/");
  return user;
}

const logError = (what: string, error: unknown) =>
  console.error(
    `${what} failed:`,
    (error as { code?: string }).code ?? (error as Error).name,
  );

const isSavedId = (value: unknown): value is string =>
  typeof value === "string" && /^\d{1,15}$/.test(value);

/** The students behind one part of a chart, or null if they can't be shown. */
export async function loadStudents(
  id: string,
  choices: string,
  cat: string,
  ser: string,
): Promise<Person[] | null> {
  const user = await requireSignedIn();
  if (!isReportId(id) || !canSeeReport(user, id)) return null;
  if (typeof cat !== "string" || typeof ser !== "string") return null;
  try {
    const available = await loadChoices(user);
    const options = settle(
      user,
      id,
      readOptions(id, Object.fromEntries(new URLSearchParams(String(choices)))),
      available,
    );
    const people = await loadBehind(
      user,
      id,
      options,
      available.years,
      cat,
      ser,
    );
    if (people) {
      await logAccess(user, "Opened report students", {
        detail: `${reportOf(id).title}: ${[cat, ser].filter(Boolean).join(", ")}`,
      });
    }
    return people;
  } catch (error) {
    logError("Loading a report's students", error);
    return null;
  }
}

/** Writes a whole dashboard, for one that starts from suggestions. */
async function replaceSaved(user: User, list: SavedReport[]) {
  await query(
    `WITH gone AS (DELETE FROM public.saved_reports WHERE user_id = $1)
     INSERT INTO public.saved_reports
       (user_id, report, title, options, is_wide, position)
     SELECT $1, x.report, x.title, x.options, x.wide, x.position
     FROM jsonb_to_recordset($2::jsonb) AS x(report text, title text,
       options jsonb, wide boolean, position int)`,
    [
      user.id,
      JSON.stringify(
        list.map(({ report, title, options, isWide }, position) => ({
          report,
          title,
          options,
          wide: isWide,
          position,
        })),
      ),
    ],
  );
}

/** Suggestions become the person's own as soon as they change something. */
async function keepSuggestions(user: User) {
  if ((await loadSaved(user)) === null) {
    await replaceSaved(
      user,
      suggested(user, starters[usualStarter(user)].reports),
    );
  }
}

/** Adds a report to the person's dashboard, or changes one they saved. */
export async function saveReport(
  id: ReportId,
  savedId: string | null,
  choices: string,
  _previous: SaveState,
  formData: FormData,
): Promise<SaveState> {
  const user = await requireSignedIn();
  if (
    !isReportId(id) ||
    !canSeeReport(user, id) ||
    (savedId !== null && !isSavedId(savedId))
  ) {
    return failed("That request isn't valid.");
  }
  const title = String(formData.get("title") ?? "").trim();
  if (!title || title.length > 80) {
    return failed("Enter a name of up to 80 characters.");
  }
  // Only what differs from the usual is kept, so a new year moves it along.
  const params = new URLSearchParams(String(choices));
  const options = readOptions(id, Object.fromEntries(params));
  const kept = Object.fromEntries(
    optionNames.flatMap((name) =>
      params.has(name) && options[name] ? [[name, options[name]]] : [],
    ),
  );
  try {
    if (savedId !== null) {
      const { rows } = await query(
        `UPDATE public.saved_reports SET title = $4, options = $5::jsonb
         WHERE saved_id = $1::bigint AND user_id = $2 AND report = $3
         RETURNING saved_id`,
        [savedId, user.id, id, title, JSON.stringify(kept)],
      );
      if (rows.length === 0) return failed("That report isn't there any more.");
    } else {
      await keepSuggestions(user);
      const { rows } = await query(
        `INSERT INTO public.saved_reports
           (user_id, report, title, options, is_wide, position)
         SELECT $1, $2, $3, $4::jsonb, $5, coalesce(max(position), 0) + 1
         FROM public.saved_reports WHERE user_id = $1
         HAVING count(*) < $6 RETURNING saved_id`,
        [
          user.id,
          id,
          title,
          JSON.stringify(kept),
          reportOf(id).kinds[0] === "people",
          MAX_SAVED,
        ],
      );
      if (rows.length === 0) {
        return failed(
          `A dashboard can have up to ${MAX_SAVED} reports. Remove one first.`,
        );
      }
    }
  } catch (error) {
    logError("Saving a report", error);
    return failed(COULD_NOT_SAVE);
  }
  revalidatePath("/dashboard/reports", "layout");
  return {
    message: savedId === null ? "Added to your dashboard." : "Saved.",
    isError: false,
  };
}

export type CardChange = "earlier" | "later" | "resize" | "remove";

/** Moves, resizes or removes a report on the person's own dashboard. */
export async function changeCard(
  index: number,
  report: string,
  change: CardChange,
): Promise<SaveState> {
  const user = await requireSignedIn();
  try {
    const list =
      (await loadSaved(user)) ??
      suggested(user, starters[usualStarter(user)].reports);
    const card = list[index];
    // It moved in another window, so this would change the wrong one.
    if (!card || card.report !== report) {
      return failed("Your dashboard changed. Reload the page and try again.");
    }
    if (change === "remove") {
      list.splice(index, 1);
      if (list.length === 0) {
        return failed("A dashboard needs at least one report.");
      }
    } else if (change === "resize") {
      list[index] = { ...card, isWide: !card.isWide };
    } else if (change === "earlier" || change === "later") {
      const to = index + (change === "earlier" ? -1 : 1);
      if (!list[to]) return null;
      [list[index], list[to]] = [list[to], list[index]];
    } else return failed("That request isn't valid.");
    await replaceSaved(user, list);
  } catch (error) {
    logError("Changing a dashboard", error);
    return failed(COULD_NOT_SAVE);
  }
  revalidatePath("/dashboard/reports", "layout");
  return null;
}

/** Starts the person's dashboard over with a set of reports. */
export async function startOver(name: string): Promise<SaveState> {
  const user = await requireSignedIn();
  if (!isStarter(name)) return failed("That request isn't valid.");
  try {
    const list = suggested(user, starters[name].reports);
    if (list.length === 0) {
      return failed("You don't have access to any of those reports.");
    }
    await replaceSaved(user, list);
  } catch (error) {
    logError("Starting a dashboard over", error);
    return failed(COULD_NOT_SAVE);
  }
  revalidatePath("/dashboard/reports", "layout");
  return null;
}
