"use client";
import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useWords } from "@/lib/LanguageContext";
import { helpFor } from "@/lib/plain-words";
import { OfficeTimesCard } from "@/components/OfficeTimes";
import { WelcomeAgain } from "@/components/Onboarding";
import { AppShell, Card, LoadingScreen, PageHeader, btn } from "@/components/ui";

/**
 * Help: the common questions for the reader's own role, and how to reach
 * the dormitory office. Reached from the "?" at the top of every page.
 *
 * The questions and answers are text from lib/messages, and the page shows
 * a role only its own questions. For a student the page also asks the
 * server for one thing: the office times of their dormitory (Group C of
 * the order of 2026-12-07, item 7).
 * The answers say what the system does and name a button by the text the
 * page itself shows (helpFor in lib/plain-words.ts). The contact details of
 * the office are not entered, and the page says so. The page is shown in
 * the language the reader chose.
 *
 * The button at the top opens the user manual (FR-UX-37): a public page
 * with the steps of every task, for each role.
 */
export default function HelpPage() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t, messages } = useWords();

  useEffect(() => {
    if (!loading && (!user || !role)) router.push("/");
  }, [user, role, loading, router]);

  if (loading || !user || !role) return <LoadingScreen label={t("help.loading")} />;

  return (
    <AppShell role={role} name={user.name || user.email} onSignOut={() => signOut().then(() => router.push("/"))}>
      <PageHeader title={t("help.title")} subtitle={t("help.subtitle")} action={<Link href="/manual" className={btn.secondary}>{t("public.manual")}</Link>} />


      <Card className="p-5 sm:p-6">
        <h2 className="text-base font-semibold text-ink">{t("help.common")}</h2>
        <dl className="mt-4 space-y-5">
          {helpFor(role, messages).map((item) => (
            <div key={item.question}>
              <dt className="text-sm font-semibold text-ink">{item.question}</dt>
              <dd className="mt-1 text-sm leading-6 text-ink-2">{item.answer}</dd>
            </div>
          ))}
        </dl>
      </Card>

      {/* When somebody is in the office: the student's own dormitory, from the server (Group C, item 7). */}
      {role === "student" && <OfficeTimesCard className="mt-6 sm:p-6" />}
      {role === "student" && <WelcomeAgain />}

      <Card className="mt-6 p-5 sm:p-6">
        <h2 className="text-base font-semibold text-ink">{t("help.contact.title")}</h2>
        <p className="mt-2 text-sm leading-6 text-ink-2">{t("help.contact.body")}</p>
        <p className="mt-3 text-sm font-semibold text-ink">{t("help.emergency")}</p>
        {/* The duty numbers of the dormitories are on a page that needs no sign-in (Group E, item 21). */}
        <Link href="/emergency" className="mt-1 inline-flex min-h-11 items-center text-sm font-medium text-ink underline underline-offset-4">{t("emergency.title")}</Link>
      </Card>
    </AppShell>
  );
}
