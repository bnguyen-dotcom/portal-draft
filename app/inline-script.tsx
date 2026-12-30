"use client";

/**
 * A script that runs while the page's HTML loads. React warns about scripts it
 * renders in the browser, where they never run, so there it's plain text.
 */
export default function InlineScript({ html }: { html: string }) {
  return (
    <script
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
