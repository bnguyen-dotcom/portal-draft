"use client";

import { useLayoutEffect } from "react";
import {
  forgetLook,
  type Look,
  rememberLook,
  rememberTabs,
  showLook,
  showTabs,
  type TabsPlace,
} from "../lib/look";

/**
 * Shows someone's saved look while they're signed in. Signing out hides this,
 * which runs the cleanup, so the next person doesn't get their colors.
 */
export default function ApplyLook({
  look,
  tabs,
}: {
  look: Look;
  tabs: TabsPlace;
}) {
  useLayoutEffect(() => forgetLook, []);
  useLayoutEffect(() => {
    showLook(look);
    rememberLook(look);
  }, [look]);
  // Apart from the look, which is new each time the page loads its data again.
  // That can be from just before the tabs were moved, and shouldn't undo it.
  useLayoutEffect(() => {
    showTabs(tabs);
    rememberTabs(tabs);
  }, [tabs]);
  return null;
}
