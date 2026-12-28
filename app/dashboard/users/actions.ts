"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  AdminCreateUserCommand,
  CognitoIdentityProviderClient,
} from "@aws-sdk/client-cognito-identity-provider";
import { logAccess } from "../../lib/access";
import { query } from "../../lib/db";
import {
  groups,
  isAvailable,
  isGroup,
  permissionNames,
  type Settings,
} from "../../lib/permissions";
import { getUser } from "../../lib/session";
import { isUuid } from "../../lib/uuid";

export type SaveState = { message: string; isError: boolean } | null;

const failed = (message: string): SaveState => ({ message, isError: true });

// Actions can be called directly, so each one checks that it's an admin.
async function requireAdmin() {
  const user = await getUser();
  if (!user) redirect("/");
  if (user.group !== "admin") throw new Error("Only admins can do that.");
  return user;
}

/** Reads the group, schools and classes from a form, or returns a message. */
async function readAccess(formData: FormData) {
  const group = formData.get("group");
  if (!isGroup(group)) return "Choose a group.";
  const schoolIds =
    group === "office"
      ? [...new Set(formData.getAll("schools").map(String))]
      : [];
  const teacherIds =
    group === "teacher"
      ? [...new Set(formData.getAll("teachers").map(String))]
      : [];
  if (group === "office" && schoolIds.length === 0) {
    return "Choose at least one school.";
  }
  if (group === "teacher" && teacherIds.length === 0) {
    return "Choose the teacher whose classes they teach.";
  }
  if (!teacherIds.every(isUuid)) return "That request isn't valid.";
  const { rows } = await query<{ schools: number; teachers: number }>(
    `SELECT (SELECT count(*)::int FROM public.schools
         WHERE school_id = ANY ($1::text[])) AS schools,
       (SELECT count(DISTINCT school_id)::int FROM public.teachers
         WHERE teacher_id = ANY ($2::uuid[])) AS teachers`,
    [schoolIds, teacherIds],
  );
  if (rows[0].schools !== schoolIds.length) return "That school doesn't exist.";
  if (rows[0].teachers !== teacherIds.length) {
    return "Choose only one teacher for each school.";
  }
  return { group, schoolIds, teacherIds };
}

/** Saves someone's group, schools, exceptions and whether they can sign in. */
export async function savePerson(
  id: string,
  version: string,
  _previous: SaveState,
  formData: FormData,
): Promise<SaveState> {
  const admin = await requireAdmin();
  // This also means there's always at least one working admin.
  if (id === admin.id) return failed("You can't change your own access.");

  try {
    const access = await readAccess(formData);
    if (typeof access === "string") return failed(access);
    const { group, schoolIds, teacherIds } = access;

    const overrides: Settings = {};
    for (const name of permissionNames) {
      const choice = formData.get(`permission:${name}`);
      if (group === "admin" || !isAvailable(group, name)) continue;
      if (choice === "allow" || choice === "block") {
        overrides[name] = choice === "allow";
      }
    }
    const isActive = formData.get("active") === "on";
    const { rows } = await query<{ username: string }>(
      `UPDATE public.portal_users SET group_name = $3, school_ids = $4,
         teacher_ids = $5, overrides = $6, is_active = $7,
         full_name = nullif($8, ''), updated_by = $9, updated_at = now()
       WHERE user_id = $1 AND updated_at = $2::timestamptz RETURNING username`,
      [
        id,
        version,
        group,
        schoolIds,
        teacherIds,
        JSON.stringify(overrides),
        isActive,
        String(formData.get("name") ?? "")
          .trim()
          .slice(0, 100),
        admin.username,
      ],
    );
    if (rows.length === 0) {
      return failed("Someone else changed this person. Reload and try again.");
    }
    const exceptions = Object.entries(overrides).map(
      ([name, allowed]) => `${allowed ? "+" : "-"}${name}`,
    );
    await logAccess(admin, "Changed user access", {
      detail: [
        rows[0].username,
        groups[group].label,
        ...(isActive ? [] : ["access off"]),
        ...schoolIds,
        ...exceptions,
      ].join(", "),
    });
  } catch (error) {
    console.error("Saving a user failed:", (error as { code?: string }).code);
    return failed("Couldn't save. Please try again.");
  }
  revalidatePath("/dashboard", "layout");
  return { message: "Saved. It applies on their next click.", isError: false };
}

/** Saves what each group can see and change. */
export async function saveGroups(
  _previous: SaveState,
  formData: FormData,
): Promise<SaveState> {
  const admin = await requireAdmin();
  const rows = (["district", "office", "teacher"] as const).flatMap((group) =>
    permissionNames
      .filter((name) => isAvailable(group, name))
      .map((name) => ({
        group_name: group,
        permission: name,
        allowed: formData.get(`${group}:${name}`) === "on",
      })),
  );
  try {
    const changed = await query<{ item: string }>(
      `INSERT INTO public.group_permissions
         (group_name, permission, allowed, updated_by)
       SELECT group_name, permission, allowed, $2
       FROM jsonb_to_recordset($1::jsonb)
         AS x(group_name text, permission text, allowed boolean)
       ON CONFLICT (group_name, permission) DO UPDATE SET
         allowed = excluded.allowed, updated_by = excluded.updated_by,
         updated_at = now()
       WHERE group_permissions.allowed <> excluded.allowed
       RETURNING group_name || ' ' || CASE WHEN allowed THEN '+' ELSE '-' END
         || permission AS item`,
      [JSON.stringify(rows), admin.username],
    );
    await logAccess(admin, "Changed group settings", {
      detail: changed.rows
        .map((row) => row.item)
        .join(", ")
        .slice(0, 1000),
    });
  } catch (error) {
    console.error("Saving groups failed:", (error as { code?: string }).code);
    return failed("Couldn't save. Please try again.");
  }
  revalidatePath("/dashboard", "layout");
  return {
    message: "Saved. It applies on everyone's next click.",
    isError: false,
  };
}

const cognito = new CognitoIdentityProviderClient({
  region: process.env.COGNITO_REGION,
});

/** Creates a Cognito account, which emails the person a temporary password. */
export async function invitePerson(
  _previous: SaveState,
  formData: FormData,
): Promise<SaveState> {
  const admin = await requireAdmin();
  const name = String(formData.get("name") ?? "")
    .trim()
    .slice(0, 100);
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  if (!name) return failed("Enter their name.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 128) {
    return failed("Enter a valid email address.");
  }

  let id: string | undefined;
  try {
    const access = await readAccess(formData);
    if (typeof access === "string") return failed(access);

    const { User } = await cognito.send(
      new AdminCreateUserCommand({
        UserPoolId: process.env.COGNITO_USER_POOL_ID,
        Username: email,
        DesiredDeliveryMediums: ["EMAIL"],
        UserAttributes: [
          { Name: "email", Value: email },
          { Name: "email_verified", Value: "true" },
          { Name: "name", Value: name },
        ],
      }),
    );
    id = User?.Attributes?.find((item) => item.Name === "sub")?.Value;
    if (!id) throw new Error("Cognito didn't return an ID");
    await query(
      `INSERT INTO public.portal_users (user_id, username, full_name, email,
         group_name, school_ids, teacher_ids, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        id,
        User?.Username ?? email,
        name,
        email,
        access.group,
        access.schoolIds,
        access.teacherIds,
        admin.username,
      ],
    );
    await logAccess(admin, "Invited user", {
      detail: `${email}, ${groups[access.group].label}`,
    });
  } catch (error) {
    const { name: reason } = error as Error;
    console.error("Inviting a user failed:", reason);
    if (reason === "UsernameExistsException") {
      return failed("Someone with that email already has an account.");
    }
    if (reason === "AccessDeniedException") {
      return failed("This site doesn't have AWS permission to add people yet.");
    }
    if (id) {
      return failed(
        "They were invited, but their group wasn't saved. Choose it here after they first sign in.",
      );
    }
    return failed("Couldn't invite them. Please try again.");
  }
  revalidatePath("/dashboard/users");
  return {
    message: `Invited. We emailed ${email} a temporary password.`,
    isError: false,
  };
}
