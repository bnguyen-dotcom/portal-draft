import { cache } from "react";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { CognitoJwtVerifier } from "aws-jwt-verify";
import { query } from "./db";
import { isNotice, type Notice } from "../dashboard/calendar/notice";
import {
  type ChartLook,
  type Look,
  type ClockLook,
  readChart,
  readClock,
  readGuide,
  readLook,
  readTabs,
  type TabsPlace,
} from "./look";
import {
  type Group,
  isGroup,
  needsTwoStep,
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
  /** They must use an authenticator app, and this session didn't. */
  lacksTwoStep: boolean;
  /** The main admin, who can download every record and put a backup back. */
  canBackUp: boolean;
  look: Look;
  /** Where the tabs are. */
  tabs: TabsPlace;
  /** How the attendance chart looks. */
  chart: ChartLook;
  /** How the clock on Home looks. */
  clock: ClockLook;
  /** A line follows the mouse on line charts. */
  guide: boolean;
  /** How far ahead their calendar announces things. */
  notice: Notice;
  /** "MM-DD", if they've entered it. A student's is in their record instead. */
  birthday: string | null;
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

async function verify(token: string) {
  try {
    verifier ??= createVerifier();
    return await verifier.verify(token);
  } catch {
    return null;
  }
}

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
  used_two_step: boolean;
  skips_two_step: boolean;
  can_back_up: boolean;
  messages_on: boolean;
  look: unknown;
  notice_count: number;
  notice_unit: string;
  birthday: string | null;
};

/**
 * Checks a Cognito token and loads what its owner can do. Returns null if the
 * token isn't valid or an admin has turned off the person's access. The caller
 * must also check `lacksTwoStep`.
 */
export async function loadUser(token: string): Promise<User | null> {
  const claims = await verify(token);
  if (!claims) return null;

  const { sub, username } = claims;
  const load = () =>
    query<UserRow>(
      `SELECT u.*, (
         SELECT jsonb_object_agg(permission, allowed)
         FROM public.group_permissions g WHERE g.group_name = u.group_name
       ) AS group_settings,
       -- Once their app is set up, Cognito won't sign them in without a code.
       -- Sessions from before that don't count, except the one that set it up.
       coalesce(u.mfa_jti = $2 OR to_timestamp($3) > u.mfa_at, false)
         AS used_two_step,
       coalesce((SELECT messages_on FROM public.portal_settings), true)
         AS messages_on
       FROM public.portal_users u WHERE user_id = $1`,
      [sub, claims.jti, claims.auth_time],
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
  const permissions = permissionsFor(
    group,
    row.group_settings ?? {},
    row.overrides,
  );
  // An admin can turn messages off for everyone, admins too.
  if (!row.messages_on) permissions.delete("messages");
  return {
    id: sub,
    username,
    group,
    permissions,
    scope: getScope(group, row),
    lacksTwoStep:
      needsTwoStep(group) && !row.skips_two_step && !row.used_two_step,
    canBackUp: group === "admin" && row.can_back_up,
    look: readLook(row.look),
    tabs: readTabs(row.look),
    chart: readChart(row.look),
    clock: readClock(row.look),
    guide: readGuide(row.look),
    notice: isNotice(row.notice_count, row.notice_unit)
      ? ({ count: row.notice_count, unit: row.notice_unit } as Notice)
      : { count: 1, unit: "weeks" },
    birthday: row.birthday,
  };
}

/** Records that Cognito has just accepted a code for this session. */
export async function recordTwoStep(token: string) {
  const claims = await verify(token);
  if (!claims) return;
  await query(
    `INSERT INTO public.portal_users (user_id, username, mfa_at, mfa_jti)
     VALUES ($1, $2, now(), $3)
     ON CONFLICT (user_id) DO UPDATE
     SET mfa_at = excluded.mfa_at, mfa_jti = excluded.mfa_jti
     WHERE portal_users.mfa_at IS NULL`,
    [claims.sub, claims.username, claims.jti],
  );
}

/** Forgets someone's app, because Cognito let them in without a code. */
export async function forgetTwoStep(userId: string) {
  await query(
    `UPDATE public.portal_users SET mfa_at = NULL, mfa_jti = NULL
     WHERE user_id = $1`,
    [userId],
  );
}

/** Returns the signed-in user, or null if there is no valid session. */
export const getUser = cache(async () => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  // Next.js also renders pages ahead of time, with the cookie, for links the
  // person might click. This leaves the check, and everything after it, for
  // when they really open the page.
  await io();
  const user = await loadUser(token);
  return user?.lacksTwoStep ? null : user;
});

/** Returns the signed-in user, or sends the visitor to the sign-in page. */
export async function requireUser() {
  const user = await getUser();
  if (!user) redirect("/");
  return user;
}
