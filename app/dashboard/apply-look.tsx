"use client";

import { useLayoutEffect } from "react";
import { forgetLook, type Look, rememberLook, showLook } from "../lib/look";

/**
 * Shows someone's saved look while they're signed in. Signing out hides this,
 * which runs the cleanup, so the next person doesn't get their colors.
 */
export default function ApplyLook({ look }: { look: Look }) {
  useLayoutEffect(() => {
    showLook(look);
    rememberLook(look);
    return forgetLook;
  }, [look]);
  return null;
}
