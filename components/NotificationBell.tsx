"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useWords } from "@/lib/LanguageContext";
import { useUnread } from "@/lib/useUnread";

/**
 * The bell in the administrator's header (decision D64): a link to the
 * Notifications page with the number of unread ones. The number is also
 * in the link's name, so a screen reader says it. At least 44 px each way.
 */
export function NotificationBell() {
  const { t } = useWords();
  const pathname = usePathname();
  const unread = useUnread();
  const label = unread > 0 ? t("shell.bell.unread", { count: unread }) : t("shell.bell");
  const on = pathname === "/notifications";

  return (
    <Link
      href="/notifications"
      aria-label={label}
      title={label}
      aria-current={on ? "page" : undefined}
      className={`relative inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg transition hover:bg-surface-2 hover:text-ink focus:outline-none focus-visible:ring-4 focus-visible:ring-ring ${
        on ? "bg-surface-2 text-ink" : "text-muted"
      }`}
    >
      <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M6 9.5a6 6 0 1 1 12 0c0 4.5 1.5 6 2 6.5H4c.5-.5 2-2 2-6.5Z" />
        <path d="M10 19.5a2 2 0 0 0 4 0" />
      </svg>
      {unread > 0 && (
        <span aria-hidden className="absolute right-0.5 top-1 min-w-[18px] rounded-full bg-ink px-1 text-center text-[11px] font-bold leading-[18px] text-on-brand">
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </Link>
  );
}
