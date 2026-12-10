"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { paragraphsOf } from "@/lib/dorm-documents";
import { fetchMyDocuments, type StudentDocuments } from "@/lib/dorm-documents-client";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import { momentLabel } from "@/lib/queue-words";
import { LoadingScreen, btn } from "@/components/ui";

/**
 * A page to print (or save as a PDF with the browser) the student's
 * accepted agreement or an issued residence confirmation (Group G, item
 * 34). It shows only what the server sent the student for their own page;
 * nothing is sent from here. Black on white, without the menus.
 */
export default function PrintDocumentScreen({ what, id }: { what: string; id: string }) {
  const { user, role, loading } = useAuth();
  const router = useRouter();
  const { t, locale } = useWords();
  const dates = dateLocaleOf(locale);
  const [mine, setMine] = useState<StudentDocuments | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!loading && (!user || role !== "student")) router.push("/");
  }, [user, role, loading, router]);
  useEffect(() => {
    if (user && role === "student") fetchMyDocuments().then(setMine).catch(() => setFailed(true));
  }, [user, role]);
  if (loading || !user || role !== "student" || (!mine && !failed)) return <LoadingScreen label={t("documents.loading")} />;

  const confirmation = what === "confirmation" ? mine?.confirmations.find((c) => c.id === id && c.status === "issued") : undefined;
  const agreement = what === "agreement" && mine?.agreement.acceptedAt ? mine.agreement : undefined;

  return (
    <main className="mx-auto max-w-2xl bg-white px-6 py-8 text-black print:max-w-none print:p-0">
      <div className="mb-6 flex flex-wrap gap-2 print:hidden">
        <button type="button" className={btn.primary} onClick={() => window.print()}>{t("documents.print.button")}</button>
        <Link href="/student/documents" className={btn.ghost}>{t("documents.print.back")}</Link>
      </div>
      {agreement?.current ? (
        <article>
          <p className="text-sm">{mine!.dormitory}</p>
          <h1 className="mt-2 text-xl font-bold">{agreement.current.title}</h1>
          <p className="mt-1 text-xs">{t("documents.version", { version: agreement.current.version, date: momentLabel(agreement.current.publishedAt, dates) })}</p>
          <div className="mt-5 space-y-3 text-sm leading-relaxed">{paragraphsOf(agreement.current.body).map((p, i) => <p key={i} className="whitespace-pre-wrap break-words">{p}</p>)}</div>
          {agreement.facts && <p className="mt-6 border-t border-black pt-3 text-sm">{t("documents.agreement.facts", { facts: agreement.facts })}</p>}
          <p className="mt-3 text-sm">{t("documents.agreement.accepted", { version: agreement.current.version, date: momentLabel(agreement.acceptedAt, dates), name: agreement.typedName ?? "" })}</p>
          <p className="mt-3 break-all text-xs">{t("documents.print.fingerprint", { hash: agreement.current.sha256 })}</p>
        </article>
      ) : confirmation ? (
        <article>
          <p className="text-sm">{mine!.dormitory}</p>
          <h1 className="mt-2 text-xl font-bold">{t("documents.confirmation.title")}</h1>
          <div className="mt-5 space-y-3 text-sm leading-relaxed">{paragraphsOf(confirmation.issuedText ?? "").map((p, i) => <p key={i} className="whitespace-pre-wrap break-words">{p}</p>)}</div>
          <p className="mt-10 text-sm">{confirmation.signerName}</p>
          <p className="text-sm">{confirmation.signerPosition}</p>
          <p className="mt-6 text-xs">{t("documents.print.reference", { id: confirmation.id, date: confirmation.decidedAt ? momentLabel(confirmation.decidedAt, dates) : "" })}</p>
        </article>
      ) : (
        <p className="text-sm">{t("documents.print.nothing")}</p>
      )}
    </main>
  );
}
