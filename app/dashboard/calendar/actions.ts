"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { query } from "../../lib/db";
import { getUser } from "../../lib/session";
import { isNotice, type Notice } from "./notice";

/** Saves how far ahead the signed-in person's own calendar looks. */
export async function saveNotice(notice: Notice): Promise<boolean> {
  const user = await getUser();
  if (!user) redirect("/");
  if (!isNotice(notice?.count, notice?.unit)) return false;
  try {
    await query(
      `UPDATE public.portal_users SET notice_count = $2, notice_unit = $3
       WHERE user_id = $1`,
      [user.id, notice.count, notice.unit],
    );
  } catch (error) {
    console.error(
      "Saving the announcement range failed:",
      (error as { code?: string }).code ?? "no error code",
    );
    return false;
  }
  revalidatePath("/dashboard", "layout");
  return true;
}
