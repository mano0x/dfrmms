"use client";
import type { ReactNode, SVGProps } from "react";
import Link from "next/link";
import { SectionNav } from "./SectionNav";
import { NotificationBell } from "./NotificationBell";
import { DraftNote, LanguageSwitch } from "./LanguageSwitch";
import { statusWord } from "@/lib/plain-words";
import { hasBell, type Role } from "@/lib/roles";
import { useWords } from "@/lib/LanguageContext";
import type { MessageKey, Messages } from "@/lib/messages/en";

/* ------------------------------------------------------------------ */
/* Shared option lists and labels                                      */
/* ------------------------------------------------------------------ */

export const CATEGORIES = [
  { value: "electrical", label: "Electrical" },
  { value: "plumbing", label: "Plumbing" },
  { value: "hvac", label: "HVAC / Heating" },
  { value: "structural", label: "Structural" },
  { value: "internet", label: "Internet / Network" },
  { value: "furniture", label: "Furniture" },
  { value: "cleaning", label: "Cleaning" },
  { value: "pests", label: "Pests" },
  { value: "other", label: "Other" },
];

// Maintenance classifications. The stored `urgency` values are unchanged
// (normal / urgent / emergency) so existing reports and the database
// structure stay the same; only the labels and priority mapping changed.
export const URGENCIES = [
  {
    value: "normal",
    label: "Routine Maintenance",
    hint: "Minor facility issues that can be handled during regular maintenance.",
    priority: "low",
  },
  {
    value: "urgent",
    label: "Priority Maintenance",
    hint: "Facility problems that require prompt maintenance attention.",
    priority: "high",
  },
  {
    value: "emergency",
    label: "Emergency Maintenance",
    hint: "Serious facility problems requiring immediate attention.",
    priority: "critical",
  },
];

export const STATUSES = [
  { value: "open", label: "Open" },
  { value: "assigned", label: "Assigned" },
  { value: "in-progress", label: "In progress" },
  { value: "resolved", label: "Resolved" },
  { value: "closed", label: "Closed" },
];

export const PRIORITIES = [
  { value: "critical", label: "Critical" },
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
];

export const categoryLabel = (v?: string) =>
  CATEGORIES.find((c) => c.value === v)?.label ?? v ?? "—";
export const statusLabel = (v?: string) =>
  STATUSES.find((s) => s.value === v)?.label ?? v ?? "—";

/* ------------------------------------------------------------------ */
/* Class helpers                                                       */
/* ------------------------------------------------------------------ */

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export const inputCls =
  "min-h-11 w-full rounded-lg border border-line bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-muted shadow-card transition hover:border-line-strong focus:border-brand focus:outline-none focus:ring-4 focus:ring-ring disabled:opacity-60";

export const selectCls = `ui-select ${inputCls}`;

/** A select that is only as wide as its content (for filter bars). */
export const selectInlineCls = selectCls.replace("w-full", "w-auto");

/**
 * The four looks of a button. Everything that does an action on a page uses
 * one of them, so that it looks like a button and is at least 44 px tall;
 * only a link to another page looks like a link (FR-UX-39; a unit test reads
 * every page).
 *
 *   primary    the main action of a page or a question;
 *   secondary  any other action;
 *   ghost      a quiet action such as "Cancel" or the cross that closes a
 *              box: a thin border and no shadow;
 *
 * Since 2026-12-09 (the owner: "make it darker so the user can see that") the
 * border of "secondary" and "ghost" is the dark grey of small print, not the
 * light grey of a dividing line, and their words are black on white. The dark
 * grey on white has a contrast of more than 3 to 1; the light grey had less.
 *   open       a title in a list or a table that opens its details on the
 *              same page: left-aligned, and it may wrap.
 */
export const btn = {
  primary:
    "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-on-brand shadow-card transition hover:bg-brand-hover focus:outline-none focus-visible:ring-4 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
  secondary:
    "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-muted bg-surface px-4 py-2.5 text-sm font-medium text-ink shadow-card transition hover:border-ink hover:bg-surface-2 focus:outline-none focus-visible:ring-4 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
  ghost:
    "inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-lg border border-muted bg-surface px-3 py-2 text-sm font-medium text-ink transition hover:border-ink hover:bg-surface-2 focus:outline-none focus-visible:ring-4 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
  open:
    "inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 py-2 text-left text-sm text-ink shadow-card transition hover:bg-surface-2 focus:outline-none focus-visible:ring-4 focus-visible:ring-ring",
};

/* ------------------------------------------------------------------ */
/* Icons (inline, stroke-based)                                        */
/* ------------------------------------------------------------------ */

type IconProps = SVGProps<SVGSVGElement>;
const base = (p: IconProps) => ({
  width: 18,
  height: 18,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
  ...p,
});

export const Icon = {
  Logo: (p: IconProps) => (
    <svg {...base(p)}><path d="M3 10.5 12 4l9 6.5" /><path d="M5 9.5V20h14V9.5" /><path d="m14.5 12.5-3.5 3.5-1.5-1.5" /></svg>
  ),
  Clipboard: (p: IconProps) => (
    <svg {...base(p)}><rect x="6" y="4" width="12" height="17" rx="2" /><path d="M9 4.5h6V3H9z" /><path d="M9 10h6M9 14h6M9 18h3" /></svg>
  ),
  Alert: (p: IconProps) => (
    <svg {...base(p)}><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5" /><path d="M12 16h.01" /></svg>
  ),
  Clock: (p: IconProps) => (
    <svg {...base(p)}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
  ),
  Check: (p: IconProps) => (
    <svg {...base(p)}><circle cx="12" cy="12" r="9" /><path d="m8 12.5 2.5 2.5L16 9.5" /></svg>
  ),
  Pin: (p: IconProps) => (
    <svg {...base(p)}><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0C18.5 15.4 12 21 12 21Z" /><circle cx="12" cy="10" r="2.3" /></svg>
  ),
  Logout: (p: IconProps) => (
    <svg {...base(p)}><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" /><path d="M10 16l-4-4 4-4" /><path d="M6 12h10" /></svg>
  ),
  Plus: (p: IconProps) => (
    <svg {...base(p)}><path d="M12 5v14M5 12h14" /></svg>
  ),
  Search: (p: IconProps) => (
    <svg {...base(p)}><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4-4" /></svg>
  ),
  Users: (p: IconProps) => (
    <svg {...base(p)}><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5" /></svg>
  ),
  UserPlus: (p: IconProps) => (
    <svg {...base(p)}><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path d="M19 8v6M16 11h6" /></svg>
  ),
  Wrench: (p: IconProps) => (
    <svg {...base(p)}><path d="M14.7 6.3a4 4 0 0 0 5 5L21 13l-8 8-3-3 8-8-1.3-1.3a4 4 0 0 1-5-5L13 2.4" /><path d="M3 21l5.5-5.5" /></svg>
  ),
  Image: (p: IconProps) => (
    <svg {...base(p)}><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="1.8" /><path d="m21 16-5-5-9 9" /></svg>
  ),
  Upload: (p: IconProps) => (
    <svg {...base(p)}><path d="M12 16V4" /><path d="m7 9 5-5 5 5" /><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></svg>
  ),
  X: (p: IconProps) => (
    <svg {...base(p)}><path d="M6 6l12 12M18 6 6 18" /></svg>
  ),
  ChevronDown: (p: IconProps) => (
    <svg {...base(p)}><path d="m6 9 6 6 6-6" /></svg>
  ),
  Edit: (p: IconProps) => (
    <svg {...base(p)}><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="m13.5 6.5 4 4" /></svg>
  ),
  Inbox: (p: IconProps) => (
    <svg {...base(p)}><path d="M3 13h5l1.5 3h5L16 13h5" /><path d="M5 5h14l2 8v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-6z" /></svg>
  ),
  Chart: (p: IconProps) => (
    <svg {...base(p)}><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg>
  ),
  Shield: (p: IconProps) => (
    <svg {...base(p)}><path d="M12 3 4.5 6v6c0 4.5 3.2 7.8 7.5 9 4.3-1.2 7.5-4.5 7.5-9V6z" /><path d="m9 12 2 2 4-4" /></svg>
  ),
  Mail: (p: IconProps) => (
    <svg {...base(p)}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3.5 6.5 8.5 6 8.5-6" /></svg>
  ),
  Lock: (p: IconProps) => (
    <svg {...base(p)}><rect x="4.5" y="10.5" width="15" height="10" rx="2" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" /></svg>
  ),
};

/* ------------------------------------------------------------------ */
/* Badges                                                              */
/* ------------------------------------------------------------------ */

// Monochrome: statuses differ by marker shape/shade, not colour.
const STATUS_TONE: Record<string, string> = {
  open: "bg-surface text-ink ring-ink/80",
  assigned: "bg-surface text-ink ring-ink/50",
  "in-progress": "bg-surface text-ink ring-line-strong",
  resolved: "bg-surface-2 text-ink-2 ring-line",
  closed: "bg-transparent text-muted ring-line",
};
function StatusMarker({ status }: { status: string }) {
  if (status === "resolved") return <Icon.Check width={12} height={12} strokeWidth={2.4} />;
  const cls: Record<string, string> = {
    open: "bg-ink",
    assigned: "border-2 border-ink",
    "in-progress": "bg-ink/45",
    closed: "border border-muted",
  };
  return <span className={cx("h-1.5 w-1.5 rounded-full", cls[status] ?? cls.closed)} />;
}
export const STATUS_BAR: Record<string, string> = {
  open: "before:bg-ink",
  assigned: "before:bg-ink/70",
  "in-progress": "before:bg-ink/45",
  resolved: "before:bg-ink/15",
  closed: "before:bg-transparent",
};

const PRIORITY_TONE: Record<string, string> = {
  critical: "bg-ink text-on-brand ring-ink font-semibold",
  high: "bg-surface text-ink ring-ink/80 font-semibold",
  medium: "bg-surface-2 text-ink-2 ring-line-strong",
  low: "bg-transparent text-muted ring-line",
};

const pill = "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset";

/** The status of a report. With `reader="student"` the resident's plain words are shown (lib/plain-words.ts). */
/** The status as a small label. Give `messages` to say it in the reader's language; without it the word is English. */
export function StatusBadge({ status, reader = "admin", messages, label }: { status: string; reader?: Role; messages?: Messages; /** Words to show in place of the status word, for example "Rejected" for a closed report that was rejected. */ label?: string }) {
  return (
    <span className={cx(pill, STATUS_TONE[status] ?? STATUS_TONE.closed)}>
      <StatusMarker status={status} />
      {label ?? statusWord(status, reader, messages)}
    </span>
  );
}

/** The priority as a small label. Give `messages` to say it in the reader's language; without it the stored word is shown. */
export function PriorityBadge({ priority, messages }: { priority: string; messages?: Messages }) {
  const known = `priority.${priority}`;
  return (
    <span className={cx(pill, "capitalize", PRIORITY_TONE[priority] ?? PRIORITY_TONE.low)}>
      {messages && known in messages ? messages[known as MessageKey] : priority || "—"}
    </span>
  );
}

export function Tag({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-md bg-surface-2 px-2 py-0.5 text-xs font-medium text-ink-2">
      {children}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Layout                                                              */
/* ------------------------------------------------------------------ */

/**
 * The frame of every signed-in page: the logo with the role, the name, the
 * language switch, Help, Sign out, and the tabs of the role. The role given
 * here only chooses what is drawn; the server decides what the person may do.
 */
export function AppShell({
  role,
  name,
  detail,
  onSignOut,
  children,
}: {
  role: Role;
  name: string;
  detail?: string;
  onSignOut: () => void;
  children: ReactNode;
}) {
  const { t } = useWords();
  // The administrator's header follows the owner's prototype (decision D64): a black badge, the name with
  // "All dormitories" under it, a bell for the notifications and "Sign out" in words. The other roles keep theirs.
  const admin = role === "admin";
  const under = detail ?? (admin ? t("shell.allDormitories") : undefined);
  const initials = (name || "?")
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]!.toUpperCase())
    .join("");

  return (
    <div className="min-h-screen bg-bg">
      {/* The header and the tabs are for the screen: a page that is printed (the monthly summary) leaves them out. */}
      <header className="sticky top-0 z-20 border-b border-line bg-surface/85 backdrop-blur-md print:hidden">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-4 sm:gap-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Brand />
            {!admin && <span className="hidden h-5 w-px bg-line sm:block" />}
            <span className={cx("hidden rounded-md px-2 py-0.5 text-xs font-semibold sm:inline", admin ? "bg-ink text-on-brand" : "bg-brand-soft text-brand-ink")}>
              {t(`role.badge.${role}`)}
            </span>
          </div>
          <div className="flex min-w-0 items-center gap-1 sm:gap-3">
            <div className="hidden min-w-0 text-right lg:block">
              <p className="truncate text-sm font-semibold text-ink">{name}</p>
              {under && <p className="truncate text-xs text-muted">{under}</p>}
            </div>
            {!admin && (
              <span
                className="hidden h-9 w-9 shrink-0 place-items-center rounded-full bg-brand text-xs font-bold text-on-brand sm:grid"
                aria-hidden
              >
                {initials}
              </span>
            )}
            <LanguageSwitch />
            {hasBell(role) && <NotificationBell />}
            {/* On a phone the administrator's header has no room for Help; it is in the "More" menu there. */}
            <span className={admin ? "hidden sm:inline-flex" : "inline-flex"}>
              <Link href="/help" className={btn.ghost} aria-label={t("shell.help")} title={t("shell.help")}>
                <span aria-hidden className="grid h-5 w-5 place-items-center rounded-full border border-current text-xs font-bold">?</span>
                <span className="hidden md:inline">{t("shell.help")}</span>
              </Link>
            </span>
            <button onClick={onSignOut} className={btn.ghost} aria-label={t("shell.signOut")}>
              <Icon.Logout className={admin ? "sm:hidden" : undefined} />
              <span className={admin ? "hidden sm:inline" : "hidden md:inline"}>{t("shell.signOut")}</span>
            </button>
          </div>
        </div>
      </header>
      <SectionNav role={role} />
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        {children}
        <DraftNote className="mt-10" />
      </main>
    </div>
  );
}

export function Brand({ size = "md" }: { size?: "md" | "lg" }) {
  const lg = size === "lg";
  return (
    <div className="flex items-center gap-2.5">
      <span className={cx("grid place-items-center rounded-xl bg-brand text-on-brand shadow-card", lg ? "h-11 w-11" : "h-9 w-9")}>
        <Icon.Logo width={lg ? 24 : 20} height={lg ? 24 : 20} strokeWidth={2} />
      </span>
      <div className="leading-tight">
        <p className={cx("font-bold tracking-tight text-ink", lg ? "text-xl" : "text-base")}>DFRMMS</p>
        <p className={cx("text-muted", lg ? "text-sm" : "hidden text-[11px] lg:block")}>Dormitory Maintenance Management</p>
      </div>
    </div>
  );
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-[28px]">{title}</h1>
        {subtitle && <div className="mt-1 text-sm text-muted">{subtitle}</div>}
      </div>
      {action}
    </div>
  );
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx("rounded-xl border border-line bg-surface shadow-card", className)}>{children}</div>;
}

/* ------------------------------------------------------------------ */
/* Stats                                                               */
/* ------------------------------------------------------------------ */

const STAT_TONE = {
  solid: "bg-ink text-on-brand",
  plain: "bg-surface-2 text-ink",
};

export function StatGrid({
  items,
}: {
  items: { label: string; value: number; tone: keyof typeof STAT_TONE; icon: ReactNode }[];
}) {
  return (
    <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map((s) => (
        <Card key={s.label} className="p-4 sm:p-5">
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm font-medium text-muted">{s.label}</p>
            <span className={cx("grid h-8 w-8 place-items-center rounded-lg", STAT_TONE[s.tone])}>{s.icon}</span>
          </div>
          <p className="mt-2 text-3xl font-bold tabular-nums tracking-tight text-ink">{s.value}</p>
        </Card>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Tabs                                                                */
/* ------------------------------------------------------------------ */

export function Tabs<T extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: { value: T; label: string; icon?: ReactNode; count?: number }[];
  active: T;
  onChange: (v: T) => void;
}) {
  return (
    <div role="tablist" className="inline-flex max-w-full gap-1 overflow-x-auto rounded-xl border border-line bg-surface p-1 shadow-card">
      {tabs.map((t) => {
        const on = t.value === active;
        return (
          <button
            key={t.value}
            role="tab"
            aria-selected={on}
            onClick={() => onChange(t.value)}
            className={cx(
              "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition focus:outline-none focus-visible:ring-4 focus-visible:ring-ring",
              on ? "bg-brand text-on-brand shadow-card" : "text-muted hover:bg-surface-2 hover:text-ink"
            )}
          >
            {t.icon}
            {t.label}
            {typeof t.count === "number" && (
              <span className={cx("rounded-full px-1.5 text-xs tabular-nums", on ? "bg-on-brand/20" : "bg-surface-2")}>{t.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Forms & feedback                                                    */
/* ------------------------------------------------------------------ */

export function Field({
  label,
  hint,
  required,
  children,
  htmlFor,
}: {
  label: string;
  hint?: string;
  required?: boolean;
  children: ReactNode;
  htmlFor?: string;
}) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-medium text-ink-2">
        {label}
        {required && <span className="ml-0.5 text-muted">*</span>}
      </label>
      {children}
      {hint && <p className="mt-1.5 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export function Alert({ tone, children }: { tone: "error" | "success" | "info"; children: ReactNode }) {
  const t = {
    error: "border-ink/70 bg-surface text-ink font-medium",
    success: "border-line-strong bg-surface-2 text-ink",
    info: "border-line bg-surface-2 text-ink-2",
  }[tone];
  const I = tone === "success" ? Icon.Check : Icon.Alert;
  return (
    <div role={tone === "error" ? "alert" : "status"} className={cx("flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-sm", t)}>
      <I className="mt-px shrink-0" width={16} height={16} />
      <div>{children}</div>
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <span className={cx("inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent", className)} />;
}

export function LoadingScreen({ label = "Loading your workspace…" }: { label?: string }) {
  return (
    <div className="grid min-h-screen place-items-center bg-bg">
      <div className="flex flex-col items-center gap-4">
        <Brand />
        <div className="flex items-center gap-2 text-sm text-muted">
          <Spinner className="text-brand" />
          {label}
        </div>
      </div>
    </div>
  );
}

export function EmptyState({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <Card className="flex flex-col items-center px-6 py-14 text-center">
      <span className="grid h-12 w-12 place-items-center rounded-full bg-surface-2 text-muted">
        <Icon.Inbox width={22} height={22} />
      </span>
      <p className="mt-4 font-semibold text-ink">{title}</p>
      {body && <p className="mt-1 max-w-sm text-sm text-muted">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </Card>
  );
}

export function FilePicker({
  file,
  onChange,
  label = "Upload a photo",
}: {
  file: File | null;
  onChange: (f: File | null) => void;
  label?: string;
}) {
  return (
    <label className="group flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-line-strong bg-surface-2/60 px-4 py-4 transition hover:border-brand hover:bg-brand-soft/40 focus-within:ring-4 focus-within:ring-ring">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-surface text-muted shadow-card group-hover:text-brand">
        {file ? <Icon.Image /> : <Icon.Upload />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-ink">{file ? file.name : label}</span>
        <span className="block text-xs text-muted">
          {file ? `${(file.size / 1024 / 1024).toFixed(2)} MB · click to change` : "PNG or JPG, optional"}
        </span>
      </span>
      {file && (
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            onChange(null);
          }}
          className={btn.ghost}
          aria-label="Remove photo"
        >
          <Icon.X width={16} height={16} />
        </button>
      )}
      <input
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={(e) => onChange(e.target.files?.[0] || null)}
      />
    </label>
  );
}

export function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-1 text-sm text-ink">{children}</dd>
    </div>
  );
}
