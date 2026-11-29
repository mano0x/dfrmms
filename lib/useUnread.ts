"use client";
import { useEffect, useState } from "react";
import { INBOX_CHANGED, fetchInbox } from "./community";

/**
 * The number of unread notifications of the signed-in person. Read once,
 * and again whenever a page says the inbox changed. With `enabled` false
 * nothing is asked of the server and the number stays 0.
 */
export function useUnread(enabled = true): number {
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const load = () => fetchInbox().then((box) => active && setUnread(box.unread)).catch(() => {});
    load();
    window.addEventListener(INBOX_CHANGED, load);
    return () => {
      active = false;
      window.removeEventListener(INBOX_CHANGED, load);
    };
  }, [enabled]);

  return unread;
}
