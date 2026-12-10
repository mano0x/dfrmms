"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import { dayLabel, placeLine, studentMatches, type AccountStatus } from "@/lib/students";
import { fetchStudents, type StudentRow, type StudentsData } from "@/lib/students-client";
import { Alert, AppShell, Card, EmptyState, Field, LoadingScreen, PageHeader, btn, cx, inputCls, selectCls } from "@/components/ui";

const STATUSES: AccountStatus[] = ["active", "suspended", "moved-out"];
const th = "px-3 py-3 font-medium first:pl-5 last:pr-5";
const td = "px-3 py-4 align-top text-ink-2 first:pl-5 last:pr-5";
const headCls = "border-b border-line text-left text-xs uppercase tracking-wide text-muted";

/**
 * Students: everyone who lives or lived in a dormitory, laid out as in the
 * owner's prototype (docs/prototype/admin, "phase3-students-list").
 * Administrators only; the server checks the role again (/api/students).
 * The list holds no telephone numbers.
 */
export default function StudentsScreen() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t, locale } = useWords();
  const [data, setData] = useState<StudentsData | null>(null);
  const [loadError, setLoadError] = useState("");
  const [q, setQ] = useState("");
  const [dormitoryId, setDormitoryId] = useState("");
  const [status, setStatus] = useState<AccountStatus | "">("");

  useEffect(() => {
    if (!loading && (!user || role !== "admin")) router.push("/");
  }, [user, role, loading, router]);

  useEffect(() => {
    if (!user || role !== "admin") return;
    fetchStudents().then(setData).catch(() => setLoadError(t("students.loadError")));
  }, [user, role, t]);

  if (loading || !user || role !== "admin") return <LoadingScreen label={t("students.loading")} />;

  const students = data?.students ?? [];
  const shown = students.filter((student) => studentMatches(student, { q, dormitoryId, status }));
  const place = (student: StudentRow) => placeLine(student) || t("students.noRoom");
  const ends = (student: StudentRow) => (student.stayEnds ? dayLabel(student.stayEnds, dateLocaleOf(locale)) : "—");
  const nameLink = (student: StudentRow) => (
    <Link href={`/admin/students/${encodeURIComponent(student.id)}`} className="inline-flex min-h-11 items-center font-bold text-ink underline underline-offset-4" aria-label={t("students.open", { name: student.name })}>
      {student.name}
    </Link>
  );
  const statusText = (student: StudentRow) => (
    <span className={cx(student.status !== "active" && "font-semibold text-ink")}>{t(`students.status.${student.status}`)}</span>
  );

  return (
    <AppShell role="admin" name={user.name || user.email} onSignOut={() => signOut().then(() => router.push("/"))}>
      <PageHeader
        title={t("students.title")}
        subtitle={data ? t("students.subtitle", { students: students.length, dormitories: data.dormitories.length }) : undefined}
        action={
          <div className="flex flex-wrap gap-2">
            <Link href="/admin/students/add" className={btn.primary}>+ {t("students.add")}</Link>
            {/* Group G, item 30 (FR-UX-13): many students from a file. */}
            <Link href="/admin/students/import" className={btn.secondary}>{t("import.open")}</Link>
          </div>
        }
      />

      {loadError && <div className="mb-5"><Alert tone="error">{loadError}</Alert></div>}

      <Card className="p-5">
        <div className="grid gap-3 lg:grid-cols-[2fr_1fr_1fr]">
          <Field label={t("students.search")} htmlFor="students-search">
            <input id="students-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} maxLength={80} className={inputCls} />
          </Field>
          <Field label={t("students.filter.dormitory")} htmlFor="students-dormitory">
            <select id="students-dormitory" value={dormitoryId} onChange={(e) => setDormitoryId(e.target.value)} className={selectCls}>
              <option value="">{t("students.allDormitories")}</option>
              {(data?.dormitories ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </Field>
          <Field label={t("students.filter.account")} htmlFor="students-status">
            <select id="students-status" value={status} onChange={(e) => setStatus(e.target.value as AccountStatus | "")} className={selectCls}>
              <option value="">{t("students.allAccounts")}</option>
              {STATUSES.map((value) => <option key={value} value={value}>{t(`students.status.${value}`)}</option>)}
            </select>
          </Field>
        </div>
        <p className="mt-3 text-sm text-muted" aria-live="polite">{t("students.shown", { shown: shown.length, total: students.length })}</p>

        {data && shown.length === 0 ? (
          <div className="mt-4"><EmptyState title={t("students.empty.title")} body={t("students.empty.body")} /></div>
        ) : (
          <>
            {/* On a phone each student is a card; from large width a table, as in the prototype. */}
            <ul className="mt-4 space-y-3 lg:hidden">
              {shown.map((student) => (
                <li key={student.id} className="rounded-xl border border-line p-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className="inline-flex min-h-11 items-center">{nameLink(student)}</span>
                    <span className="text-sm">{statusText(student)}</span>
                  </div>
                  <p className="text-sm text-ink-2">{student.studentNumber ?? "—"} · {place(student)}</p>
                  <p className="mt-1 text-xs text-muted">{t("students.col.reports")}: {student.reports} · {t("students.col.contractEnds")}: {ends(student)}</p>
                </li>
              ))}
            </ul>
            <div className="mt-2 hidden overflow-x-auto lg:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className={headCls}>
                    <th className={th}>{t("students.col.student")}</th>
                    <th className={th}>{t("students.col.studentId")}</th>
                    <th className={th}>{t("students.col.place")}</th>
                    <th className={th}>{t("students.col.reports")}</th>
                    <th className={th}>{t("students.col.account")}</th>
                    <th className={th}>{t("students.col.contractEnds")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {shown.map((student) => (
                    <tr key={student.id}>
                      <td className={td}>{nameLink(student)}</td>
                      <td className={td}>{student.studentNumber ?? "—"}</td>
                      <td className={td}>{place(student)}</td>
                      <td className={cx(td, "tabular-nums")}>{student.reports}</td>
                      <td className={td}>{statusText(student)}</td>
                      <td className={cx(td, "whitespace-nowrap")}>{ends(student)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>
    </AppShell>
  );
}
