"use client";
import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { hasBell, homeOf, moreFor, tabsFor, type Role, type Tab } from "@/lib/roles";
import { useWords } from "@/lib/LanguageContext";
import { useUnread } from "@/lib/useUnread";

/** One tab, and the "More" button: at least 44 px tall, the open one underlined in black. */
const tabCls = (on: boolean) =>
  `inline-flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-3 py-3.5 text-sm transition focus:outline-none focus-visible:bg-surface-2 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${
    on ? "border-ink font-semibold text-ink" : "border-transparent font-medium text-ink-2 hover:text-ink"
  }`;

/**
 * The tabs of the application, by role, with the number of unread
 * notifications. Which tabs a role has is decided in lib/roles.ts (with
 * unit tests); this component only draws them, in the chosen language.
 * The list only decides what is shown: every page and every route checks
 * the role again on the server.
 *
 * The administrator's row follows the owner's prototype (decision D64):
 * the sections in a fixed order, then one "More" menu with the pages the
 * prototype does not show. The notifications are a bell in the header.
 */
export function SectionNav({ role }: { role: Role }) {
  const pathname = usePathname();
  const { t } = useWords();
  const groups = tabsFor(role);
  const more = moreFor(role);
  // A role with a bell has its unread number there; the others have it on the Notifications tab.
  const unread = useUnread(!hasBell(role));
  // A page under a tab keeps that tab marked. The first page of a role is matched exactly, because every page of the role is under it.
  const isOn = (href: string) => pathname === href || (href !== homeOf(role) && pathname.startsWith(`${href}/`));

  // The administrator has eight tabs: on a phone the open one may be out of sight, so the strip is moved to show it.
  const strip = useRef<HTMLUListElement>(null);
  const longRow = hasBell(role);
  useEffect(() => {
    if (!longRow) return;
    strip.current?.querySelector("[aria-current=page]")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [pathname, longRow]);

  return (
    <nav aria-label={t("shell.sections")} className="border-b border-line bg-surface print:hidden">
      <div className="mx-auto flex max-w-7xl items-stretch px-4 sm:px-6">
        {/* The tabs scroll sideways on a narrow screen. The "More" menu stands outside that strip, so its list is never cut off. */}
        <ul ref={strip} className="flex min-w-0 items-stretch overflow-x-auto [scrollbar-width:thin]">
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
                  const on = isOn(tab.href);
                  return (
                    <li key={tab.href} className="flex">
                      <Link href={tab.href} aria-current={on ? "page" : undefined} className={tabCls(on)}>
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
        {more.length > 0 && <MoreMenu links={more} isOn={isOn} withHelp={hasBell(role)} />}
      </div>
    </nav>
  );
}

/** The "More" button opens a list, so it looks like a button and not like the links beside it (FR-UX-39). */
const moreCls = (on: boolean) =>
  `inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg border px-3 text-sm transition focus:outline-none focus-visible:ring-4 focus-visible:ring-ring ${
    on ? "border-2 border-ink font-semibold text-ink" : "border-line font-medium text-ink-2 hover:border-line-strong hover:text-ink"
  }`;

const menuLinkCls = (on: boolean) =>
  `flex min-h-11 items-center rounded-lg px-3 text-sm transition hover:bg-surface-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${
    on ? "bg-surface-2 font-semibold text-ink" : "font-medium text-ink-2 hover:text-ink"
  }`;

/**
 * The "More" menu at the end of the row: a button that shows and hides a
 * list of links. It opens with a click, a tap, Enter or Space; Escape, a
 * click elsewhere or leaving it with the Tab key closes it. On a phone the
 * list also holds Help, which has no room in the header there.
 */
function MoreMenu({ links, isOn, withHelp }: { links: Tab[]; isOn: (href: string) => boolean; withHelp: boolean }) {
  const { t } = useWords();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const on = links.some((link) => isOn(link.href));

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    const onPointer = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointer);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  return (
    <div
      ref={box}
      className="relative flex shrink-0 items-center"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <button ref={button} type="button" aria-expanded={open} aria-controls={listId} onClick={() => setOpen((was) => !was)} className={moreCls(on)}>
        {t("nav.more")}
        <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={open ? "rotate-180 transition" : "transition"}>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      <ul id={listId} hidden={!open} className="absolute right-0 top-full z-30 mt-1 w-60 rounded-xl border border-line bg-surface p-1.5 shadow-pop lg:left-0 lg:right-auto">
        {links.map((link) => (
          <li key={link.href}>
            <Link href={link.href} aria-current={isOn(link.href) ? "page" : undefined} onClick={() => setOpen(false)} className={menuLinkCls(isOn(link.href))}>
              {t(link.label)}
            </Link>
          </li>
        ))}
        {withHelp && (
          <li className="sm:hidden">
            <Link href="/help" aria-current={pathname === "/help" ? "page" : undefined} onClick={() => setOpen(false)} className={menuLinkCls(pathname === "/help")}>
              {t("shell.help")}
            </Link>
          </li>
        )}
      </ul>
    </div>
  );
}
