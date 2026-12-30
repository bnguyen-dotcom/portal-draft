"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { query } from "../../lib/db";
import { lookOptions, lookParts, readLook } from "../../lib/look";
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
      `UPDATE public.portal_users SET look = $2, birthday = $3
       WHERE user_id = $1`,
      [user.id, JSON.stringify(readLook(values)), birthday],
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
