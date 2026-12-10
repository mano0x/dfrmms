"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { fetchMyDocuments } from "@/lib/dorm-documents-client";
import { useWords } from "@/lib/LanguageContext";
import { btn, cx } from "@/components/ui";

/**
 * A band on the student's first page (Group G, items 29 and 34) while the
 * newest rules of their dormitory are not confirmed as read, or the newest
 * agreement is not accepted. It links to "Rules and documents" and shows
 * nothing when there is nothing to do or when the texts cannot be read.
 */
export function DocumentsBand() {
  const { t } = useWords();
  const [todo, setTodo] = useState<{ rules: boolean; agreement: boolean } | null>(null);
  useEffect(() => {
    fetchMyDocuments()
      .then((mine) => setTodo({ rules: !!mine.rules.current && !mine.rules.acceptedAt, agreement: !!mine.agreement.current && !mine.agreement.acceptedAt }))
      .catch(() => setTodo(null));
  }, []);
  if (!todo || (!todo.rules && !todo.agreement)) return null;
  return (
    <div role="status" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border-2 border-ink bg-surface-2 px-4 py-3">
      <p className="text-sm font-semibold text-ink">{t(todo.rules && todo.agreement ? "documents.band.both" : todo.rules ? "documents.band.rules" : "documents.band.agreement")}</p>
      <Link href="/student/documents" className={cx(btn.secondary)}>{t("documents.band.open")}</Link>
    </div>
  );
}
