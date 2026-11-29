"use client";
import { useSyncExternalStore } from "react";

/** The width from which the reports queue shows the chosen report beside the list: 1280 px, the same as the "xl" step of the styles. */
export const WIDE_QUERY = "(min-width: 1280px)";

/**
 * Whether the window is wide enough for two columns. False on the server
 * and for the first paint, so the page is the same in both places, and
 * right from the first moment in the browser after that.
 */
export function useWide(): boolean {
  return useSyncExternalStore(
    (notify) => {
      const media = window.matchMedia(WIDE_QUERY);
      media.addEventListener("change", notify);
      return () => media.removeEventListener("change", notify);
    },
    () => window.matchMedia(WIDE_QUERY).matches,
    () => false,
  );
}
