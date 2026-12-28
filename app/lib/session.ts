import { cache } from "react";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { CognitoJwtVerifier } from "aws-jwt-verify";
import { query } from "./db";
import {
  type Group,
  isGroup,
  type Permission,
  permissionsFor,
  type Settings,
} from "./permissions";

export const SESSION_COOKIE = "access_token";

/** Which schools and students someone's permissions apply to. */
export type Scope =
  | { type: "all" }
  | { type: "schools"; schoolIds: string[] }
  | { type: "classes"; teacherIds: string[] }
  | { type: "family"; studentIds: string[]; guardianIds: string[] };

export type User = {
  id: string;
  username: string;
  group: Group | null;
  permissions: ReadonlySet<Permission>;
  scope: Scope;
};

export const can = (user: User, permission: Permission) =>
  user.permissions.has(permission);

function createVerifier() {
  return CognitoJwtVerifier.create({
    userPoolId: process.env.COGNITO_USER_POOL_ID!,
    clientId: process.env.COGNITO_CLIENT_ID!,
    tokenUse: "access",
  });
}

// Created on first use and then reused, so Cognito's public keys stay cached.
let verifier: ReturnType<typeof createVerifier> | undefined;

// Cognito's group names. They only decide someone's first group: after that,
// the Users page does.
const cognitoGroups: Record<string, Group> = {
  Admin: "admin",
  DistrictStaff: "district",
  SchoolOffice: "office",
  Teacher: "teacher",
};

function getScope(group: Group | null, row: UserRow): Scope {
  switch (group) {
    case "admin":
    case "district":
      return { type: "all" };
    case "office":
      return { type: "schools", schoolIds: row.school_ids };
    case "teacher":
      return { type: "classes", teacherIds: row.teacher_ids };
    case "student":
      return { type: "family", studentIds: row.student_ids, guardianIds: [] };
    case "parent":
      return { type: "family", studentIds: [], guardianIds: row.guardian_ids };
    case null:
      return { type: "schools", schoolIds: [] };
  }
}

type UserRow = {
  username: string;
  group_name: string | null;
  is_active: boolean;
  school_ids: string[];
  teacher_ids: string[];
  student_ids: string[];
  guardian_ids: string[];
  overrides: Settings;
  updated_by: string | null;
  group_settings: Settings | null;
};

/**
 * Checks a Cognito token and loads what its owner can do. Returns null if the
 * token isn't valid or an admin has turned off the person's access.
 */
export async function loadUser(token: string): Promise<User | null> {
  let claims;
  try {
    verifier ??= createVerifier();
    claims = await verifier.verify(token);
  } catch {
    return null;
  }

  const { sub, username } = claims;
  const load = () =>
    query<UserRow>(
      `SELECT u.*, (
         SELECT jsonb_object_agg(permission, allowed)
         FROM public.group_permissions g WHERE g.group_name = u.group_name
       ) AS group_settings
       FROM public.portal_users u WHERE user_id = $1`,
      [sub],
    );
  let { rows } = await load();
  // Until an admin chooses a group here, use the one from Cognito. Someone who
  // was added to it after signing in gets it the next time they sign in.
  const names = claims["cognito:groups"] ?? [];
  const first = Object.keys(cognitoGroups).find((name) => names.includes(name));
  const isUndecided = rows[0]?.group_name === null && !rows[0].updated_by;
  if (rows.length === 0 || (isUndecided && first)) {
    await query(
      `INSERT INTO public.portal_users (user_id, username, group_name)
       VALUES ($1, $2, $3)
       ON CONFLICT (user_id) DO UPDATE SET group_name = excluded.group_name
       WHERE portal_users.group_name IS NULL
         AND portal_users.updated_by IS NULL`,
      [sub, username, first ? cognitoGroups[first] : null],
    );
    ({ rows } = await load());
  }

  const [row] = rows;
  if (!row?.is_active) return null;
  const group = isGroup(row.group_name) ? row.group_name : null;
  return {
    id: sub,
    username,
    group,
    permissions: permissionsFor(group, row.group_settings ?? {}, row.overrides),
    scope: getScope(group, row),
  };
}

/** Returns the signed-in user, or null if there is no valid session. */
export const getUser = cache(async () => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  // Next.js also renders pages ahead of time, with the cookie, for links the
  // person might click. This leaves the check, and everything after it, for
  // when they really open the page.
  await io();
  return loadUser(token);
});

/** Returns the signed-in user, or sends the visitor to the sign-in page. */
export async function requireUser() {
  const user = await getUser();
  if (!user) redirect("/");
  return user;
}
