import { type ReactNode, Suspense } from "react";
import type { Permission } from "../lib/permissions";
import { can, getUser, type User } from "../lib/session";

async function Check({
  permission,
  children,
}: {
  permission: Permission;
  children: ReactNode;
}) {
  const user = await getUser();
  return user && can(user, permission) ? children : null;
}

/**
 * Shows a button or link only to people who can use it. This is a courtesy:
 * the page or action behind it must check as well.
 */
export default function Allowed(props: {
  permission: Permission;
  children: ReactNode;
}) {
  return (
    <Suspense fallback={null}>
      <Check {...props} />
    </Suspense>
  );
}

export function NoAccess() {
  return (
    <p role="alert">
      You don&apos;t have access to this. If you need it, ask your school or portal
      admin.
    </p>
  );
}

/** Explains an account that isn't fully set up, or null if it is. */
export function setupMessage({ group, scope }: User) {
  if (!group) return "An admin still needs to choose your group.";
  if (scope.type === "schools" && scope.schoolIds.length === 0) {
    return "An admin still needs to choose your school.";
  }
  if (scope.type === "classes" && scope.teacherIds.length === 0) {
    return "An admin still needs to link your account to your classes.";
  }
  if (
    scope.type === "family" &&
    scope.studentIds.length + scope.guardianIds.length === 0
  ) {
    return "The school still needs to link your account to a student.";
  }
  return null;
}
