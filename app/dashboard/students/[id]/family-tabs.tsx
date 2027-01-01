import { cookies } from "next/headers";
import { Suspense } from "react";
import { isFamily } from "../../../lib/permissions";
import { can, getUser } from "../../../lib/session";
import { loadChildren } from "../../family";
import StudentNav from "./student-nav";
import { tabsFor } from "./student-tabs";
import { LAST_CHILD } from "./tab-paths";

async function LoadTabs() {
  const user = await getUser();
  if (!user || !isFamily(user.group) || !can(user, "students")) return null;
  const children = await loadChildren(user).catch((error: Error) => {
    console.error("Loading a family's tabs failed:", error.message);
    return [];
  });
  // Only ever one of their own children, whatever the cookie says.
  const last = (await cookies()).get(LAST_CHILD)?.value;
  const child = children.find(({ id }) => id === last) ?? children[0];
  return (
    child && (
      <StudentNav
        id={child.id}
        tabs={tabsFor(user)}
        isMain
        isRecord={false}
        family={children.map(({ id, first_name }) => ({
          id,
          name: first_name,
        }))}
      />
    )
  );
}

/**
 * The tabs of a family's record, for pages outside it such as Messages. With
 * several children, it's the one they looked at last. Staff get nothing.
 */
export default function FamilyTabs() {
  return (
    <Suspense>
      <LoadTabs />
    </Suspense>
  );
}
