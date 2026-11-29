"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { INBOX_CHANGED, fetchInbox } from "@/lib/community";
import { homeOf, tabsFor, type Role } from "@/lib/roles";
import { useWords } from "@/lib/LanguageContext";

/**
 * The tabs of the application, by role, in named groups, with the number of
 * unread notifications. Which tabs a role has is decided in lib/roles.ts
 * (with unit tests); this component only draws them, in the chosen language.
 * The list only decides what is shown: every page and every route checks
 * the role again on the server.
 */
export function SectionNav({ role }: { role: Role }) {
  const pathname = usePathname();
  const { t } = useWords();
  const groups = tabsFor(role);
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    let active = true;
    const load = () => fetchInbox().then((box) => active && setUnread(box.unread)).catch(() => {});
    load();
    window.addEventListener(INBOX_CHANGED, load);
    return () => {
      active = false;
      window.removeEventListener(INBOX_CHANGED, load);
    };
  }, []);

  return (
    <nav aria-label={t("shell.sections")} className="border-b border-line bg-surface">
      <ul className="mx-auto flex max-w-7xl items-stretch overflow-x-auto px-4 [scrollbar-width:thin] sm:px-6">
        {groups.map((group) => (
          <li
            key={group.tabs[0]?.href ?? group.name}
            role={group.name ? "group" : undefined}
            aria-label={group.name ? t(group.name) : undefined}
            className="flex shrink-0 items-stretch"
          >
            {/* One plain row of tabs, as in the owner's prototype. The groups are kept for screen readers, which are given each group's name. */}
            <ul className="flex items-stretch">
              {group.tabs.map((tab) => {
                // A page under a tab keeps that tab marked. The first page of a role is matched exactly, because every page of the role is under it.
                const on = pathname === tab.href || (tab.href !== homeOf(role) && pathname.startsWith(`${tab.href}/`));
                return (
                  <li key={tab.href} className="flex">
                    <Link
                      href={tab.href}
                      aria-current={on ? "page" : undefined}
                      className={`inline-flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-3 py-3.5 text-sm transition focus:outline-none focus-visible:bg-surface-2 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${
                        on ? "border-ink font-semibold text-ink" : "border-transparent font-medium text-ink-2 hover:text-ink"
                      }`}
                    >
                      {t(tab.label)}
                      {tab.href === "/notifications" && unread > 0 && (
                        <span className="rounded-full bg-ink px-1.5 py-0.5 text-[11px] font-semibold leading-none text-on-brand" aria-label={t("shell.unread", { count: unread })}>
                          {unread > 99 ? "99+" : unread}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ul>
    </nav>
  );
}
