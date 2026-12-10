"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ConfirmAsk } from "@/components/ConfirmAsk";
import { useAuth } from "@/lib/AuthContext";
import { useWords } from "@/lib/LanguageContext";
import { errorMessage } from "@/lib/reports";
import { IMPORT_CHUNK, IMPORT_COLUMNS, IMPORT_MAX_CHARS, IMPORT_MAX_ROWS, type ImportCheck, type ImportLine } from "@/lib/student-import";
import { importStudents } from "@/lib/students-client";
import { Alert, AppShell, Card, Field, LoadingScreen, Spinner, btn, cx } from "@/components/ui";

/**
 * Students from a file (Group G, item 30; FR-UX-13). The administrator
 * chooses a CSV file; "Check the file" shows, for every line, what will be
 * made or what is wrong, and nothing is saved. "Create the students" then
 * makes the lines without a problem, five at a time, each with an
 * invitation e-mail; the page shows how far it is. The file is read in the
 * browser and sent as text to the application's own server.
 */
export default function ImportStudentsScreen() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t } = useWords();
  const [csv, setCsv] = useState("");
  const [fileName, setFileName] = useState("");
  const [check, setCheck] = useState<ImportCheck | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [note, setNote] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (!loading && (!user || role !== "admin")) router.push("/");
  }, [user, role, loading, router]);
  if (loading || !user || role !== "admin") return <LoadingScreen label={t("students.loading")} />;

  const choose = async (file: File | undefined) => {
    setCheck(null);
    setNote(null);
    setAsking(false);
    if (!file) return;
    if (file.size > IMPORT_MAX_CHARS * 2) {
      setNote({ tone: "error", text: t("import.tooLarge") });
      return;
    }
    setFileName(file.name);
    setCsv(await file.text());
  };
  const runCheck = async () => {
    setBusy(true);
    setNote(null);
    try {
      setCheck(await importStudents(csv));
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };
  const create = async () => {
    if (!check) return;
    const ready = check.lines.filter((l) => l.problems.length === 0 && !l.created).map((l) => l.line);
    setBusy(true);
    setAsking(false);
    setNote(null);
    setProgress({ done: 0, total: ready.length });
    let latest = check;
    const made = new Set<number>();
    const failed = new Map<number, string[]>();
    try {
      for (let i = 0; i < ready.length; i += IMPORT_CHUNK) {
        const chunk = ready.slice(i, i + IMPORT_CHUNK);
        latest = await importStudents(csv, chunk);
        for (const line of latest.lines) {
          if (!chunk.includes(line.line)) continue;
          if (line.created) made.add(line.line);
          else failed.set(line.line, line.problems);
        }
        setProgress({ done: Math.min(i + IMPORT_CHUNK, ready.length), total: ready.length });
      }
      setNote({ tone: failed.size ? "error" : "success", text: t("import.done", { made: made.size, failed: failed.size }) });
    } catch (err) {
      setNote({ tone: "error", text: `${t("import.stopped", { made: made.size })} ${errorMessage(err)}` });
    } finally {
      // The table shows what was made in this run, and why a line was not.
      setCheck({ ...latest, lines: latest.lines.map((l): ImportLine => (made.has(l.line) ? { ...l, created: true, problems: [] } : failed.has(l.line) ? { ...l, problems: failed.get(l.line)! } : l)) });
      setBusy(false);
      setProgress(null);
    }
  };
  const ready = check ? check.lines.filter((l) => l.problems.length === 0 && !l.created).length : 0;

  return (
    <AppShell role="admin" name={user.name || user.email} onSignOut={() => signOut().then(() => router.push("/"))}>
      <Link href="/admin/students" className="inline-flex min-h-11 items-center text-sm font-medium text-ink-2 underline underline-offset-4 hover:text-ink">{t("students.back")}</Link>
      <h1 className="mt-2 text-2xl font-bold tracking-tight text-ink">{t("import.title")}</h1>
      <p className="mt-1 text-sm text-muted">{t("import.lead", { max: IMPORT_MAX_ROWS })}</p>
      {note && <div className="mt-4"><Alert tone={note.tone}>{note.text}</Alert></div>}

      <Card className="mt-5 p-5">
        <p className="text-sm text-ink">{t("import.columns")}</p>
        <p className="mt-1 break-words font-mono text-xs text-ink-2">{IMPORT_COLUMNS.join(",")}</p>
        <p className="mt-2 text-xs text-ink-2">{t("import.columns.note")}</p>
        <div className="mt-4 grid gap-4 sm:max-w-md">
          <Field label={t("import.file")} required htmlFor="import-file" hint={fileName || undefined}>
            <input id="import-file" type="file" accept=".csv,text/csv" onChange={(e) => choose(e.target.files?.[0])} className="block w-full text-sm text-ink file:mr-3 file:min-h-11 file:rounded-lg file:border file:border-muted file:bg-white file:px-4 file:text-sm file:font-medium file:text-ink" />
          </Field>
          <button type="button" className={btn.primary} disabled={busy || !csv} onClick={runCheck}>{busy && !progress ? <Spinner /> : t("import.check")}</button>
        </div>
      </Card>

      {check && (
        <section aria-labelledby="import-result" className="mt-6">
          <h2 id="import-result" className="text-base font-semibold text-ink">{t("import.result", { ready, wrong: check.wrong })}</h2>
          <Card className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line text-xs uppercase text-ink-2">
                <tr>
                  <th className="px-4 py-3 font-medium">{t("import.col.line")}</th>
                  <th className="px-4 py-3 font-medium">{t("import.col.student")}</th>
                  <th className="px-4 py-3 font-medium">{t("import.col.place")}</th>
                  <th className="px-4 py-3 font-medium">{t("import.col.state")}</th>
                </tr>
              </thead>
              <tbody>
                {check.lines.map((l) => (
                  <tr key={l.line} className="border-b border-line align-top last:border-0">
                    <td className="px-4 py-3 tabular-nums text-ink-2">{l.line}</td>
                    <td className="px-4 py-3"><span className="font-medium text-ink">{l.name || "–"}</span><br /><span className="break-all text-xs text-ink-2">{l.email}</span></td>
                    <td className="px-4 py-3 text-ink-2">{l.place}</td>
                    <td className={cx("px-4 py-3", l.problems.length ? "font-semibold text-ink" : "text-ink-2")}>
                      {l.created ? t("import.state.made") : l.problems.length ? l.problems.join(" ") : t("import.state.ready")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          {progress && <p className="mt-3 flex items-center gap-2 text-sm text-ink" role="status"><Spinner /> {t("import.progress", { done: progress.done, total: progress.total })}</p>}
          {ready > 0 && !progress && (asking ? (
            <ConfirmAsk id="import-confirm" busy={busy} onYes={create} onNo={() => setAsking(false)} question={t("import.confirm", { count: ready })} note={t("import.confirm.note")} yes={t("import.confirm.yes")} />
          ) : (
            <button type="button" className={cx(btn.primary, "mt-4")} disabled={busy} onClick={() => setAsking(true)}>{t("import.create")}</button>
          ))}
        </section>
      )}
    </AppShell>
  );
}
