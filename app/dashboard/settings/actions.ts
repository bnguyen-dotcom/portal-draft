"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isHex } from "../../lib/color";
import { logAccess } from "../../lib/access";
import { query } from "../../lib/db";
import {
  type ClockLook,
  isClockLook,
  isTabsPlace,
  lookOptions,
  lookParts,
  readChart,
  readLook,
  type ChartLook,
  type TabsPlace,
} from "../../lib/look";
import { getUser } from "../../lib/session";
import type { SaveState } from "../grades/actions";

const failed = (message: string): SaveState => ({ message, isError: true });

/** Saves the signed-in person's own look and birthday, and nobody else's. */
export async function saveSettings(
  _previous: SaveState,
  formData: FormData,
): Promise<SaveState> {
  const user = await getUser();
  if (!user) redirect("/");

  const values = Object.fromEntries(
    lookParts.map((part) => [part, formData.get(part)]),
  );
  const isKnown = lookParts.every((part) =>
    Object.hasOwn(lookOptions[part], String(values[part])),
  );
  if (!isKnown) return failed("Choose one of the options for each setting.");

  const custom = String(formData.get("custom") ?? "");
  if (!isHex(custom)) return failed("Enter a color such as #1a7f64.");

  // Students' birthdays come from their record, so they can't change them.
  let birthday = user.birthday;
  if (user.group !== "student") {
    const month = String(formData.get("month") ?? "");
    const day = String(formData.get("day") ?? "");
    if (!month !== !day) return failed("Choose both a month and a day.");
    birthday = month ? `${month}-${day}` : null;
    // 2024 is a leap year, so it has every possible birthday.
    if (birthday) {
      const date = new Date(`2024-${birthday}T00:00:00Z`);
      const isReal =
        /^\d\d-\d\d$/.test(birthday) &&
        !Number.isNaN(date.getTime()) &&
        date.toISOString().slice(5, 10) === birthday;
      if (!isReal) return failed("That month doesn't have that many days.");
    }
  }

  try {
    await query(
      `UPDATE public.portal_users SET look = look || $2::jsonb, birthday = $3
       WHERE user_id = $1`,
      [user.id, JSON.stringify(readLook({ ...values, custom })), birthday],
    );
  } catch (error) {
    console.error(
      "Saving settings failed:",
      (error as { code?: string }).code ?? "no error code",
    );
    return failed("Couldn't save. Please try again.");
  }
  revalidatePath("/dashboard", "layout");
  return { message: "Saved.", isError: false };
}

/** Saves how the signed-in person's own attendance chart looks. */
export async function saveChart(chart: ChartLook): Promise<void> {
  const user = await getUser();
  if (!user) redirect("/");
  try {
    await query(
      `UPDATE public.portal_users
       SET look = look || jsonb_build_object('chart', $2::jsonb)
       WHERE user_id = $1`,
      [user.id, JSON.stringify(readChart({ chart }))],
    );
  } catch (error) {
    // The chart still looks right for now, so there's nothing to tell them.
    console.error(
      "Saving the chart's look failed:",
      (error as { code?: string }).code ?? "no error code",
    );
  }
}

/** Saves whether the signed-in person's own clock has a face. */
export async function saveClock(clock: ClockLook): Promise<void> {
  const user = await getUser();
  if (!user) redirect("/");
  if (!isClockLook(clock)) return;
  try {
    await query(
      `UPDATE public.portal_users
       SET look = look || jsonb_build_object('clock', $2::text)
       WHERE user_id = $1`,
      [user.id, clock],
    );
  } catch (error) {
    // The clock still looks right for now, so there's nothing to tell them.
    console.error(
      "Saving the clock's look failed:",
      (error as { code?: string }).code ?? "no error code",
    );
  }
}

/** Saves whether a line follows the mouse on the person's line charts. */
export async function saveGuide(isOn: boolean): Promise<void> {
  const user = await getUser();
  if (!user) redirect("/");
  if (typeof isOn !== "boolean") return;
  try {
    await query(
      `UPDATE public.portal_users
       SET look = look || jsonb_build_object('guide', $2::boolean)
       WHERE user_id = $1`,
      [user.id, isOn],
    );
  } catch (error) {
    // The charts still look right for now, so there's nothing to tell them.
    console.error(
      "Saving the chart line failed:",
      (error as { code?: string }).code ?? "no error code",
    );
  }
}

/** Saves where the signed-in person's own tabs are. */
export async function saveTabs(place: TabsPlace): Promise<boolean> {
  const user = await getUser();
  if (!user) redirect("/");
  if (!isTabsPlace(place)) return false;
  try {
    await query(
      `UPDATE public.portal_users
       SET look = look || jsonb_build_object('tabs', $2::text)
       WHERE user_id = $1`,
      [user.id, place],
    );
    return true;
  } catch (error) {
    console.error(
      "Saving the tabs' place failed:",
      (error as { code?: string }).code ?? "no error code",
    );
    return false;
  }
}

/**
 * Turns messages on or off for everyone. This only changes who can open them:
 * every message stays in the database either way.
 */
export async function setMessagesOn(isOn: boolean): Promise<SaveState> {
  const user = await getUser();
  if (!user) redirect("/");
  if (user.group !== "admin") return failed("Only admins can change this.");
  if (typeof isOn !== "boolean") return failed("That request isn't valid.");
  try {
    await query(
      `UPDATE public.portal_settings
       SET messages_on = $1, updated_by = $2, updated_at = now()`,
      [isOn, user.username],
    );
  } catch (error) {
    console.error(
      "Changing messages failed:",
      (error as { code?: string }).code ?? "no error code",
    );
    return failed("Couldn't save. Please try again.");
  }
  await logAccess(user, isOn ? "Turned on messages" : "Turned off messages");
  revalidatePath("/dashboard", "layout");
  return {
    message: isOn
      ? "Messages are on. Everything from before is back."
      : "Messages are off. Nothing was deleted.",
    isError: false,
  };
}
