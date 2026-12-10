"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useWords } from "@/lib/LanguageContext";
import { dateLocaleOf } from "@/lib/locale";
import { dayLabel, moneyLabel, monthLabel, type MyCharge } from "@/lib/payments";
import { fetchMyRent, type MyRent } from "@/lib/payments-client";
import { momentLabel } from "@/lib/queue-words";
import { Alert, AppShell, Card, LoadingScreen, PageHeader, Spinner, cx } from "@/components/ui";
import { MyKeyFees } from "@/components/KeyFees";
import { MyFines } from "@/components/Fines";
import { PaidClaim } from "@/components/PaidClaim";

/**
 * The student's Payments page (fast mode, section 8): what rent is due,
 * until when, and what the dormitory office has marked as paid. A student
 * pays nothing here.
 *
 * Since 2026-12-08 (FR-PAY-10) a charge that is due has one press, "I have
 * paid" (components/PaidClaim.tsx). The charge then reads "Waiting for
 * confirmation" until the office marks it as paid or answers that the
 * money was not received; that answer is shown with its reason.
 *
 * The server sends the student's own charges and nobody else's
 * (lib/server/payments.ts). No bank details are shown: none are stored.
 */
export default function MyPaymentsScreen() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t, locale } = useWords();
  const dates = dateLocaleOf(locale);
  const [rent, setRent] = useState<MyRent | null>(null);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    if (!loading && (!user || role !== "student")) router.push("/");
  }, [user, role, loading, router]);

  const signedIn = !!user && role === "student";
  /** Read the charges again after "I have paid". */
  const reload = useCallback(() => fetchMyRent().then((answer) => { setRent(answer); setLoadError(false); }).catch(() => setLoadError(true)), []);
  useEffect(() => {
    if (!signedIn) return;
    let current = true;
    fetchMyRent()
      .then((answer) => { if (current) { setRent(answer); setLoadError(false); } })
      .catch(() => { if (current) setLoadError(true); });
    return () => {
      current = false;
    };
  }, [signedIn]);

  if (loading || !user || role !== "student") return <LoadingScreen label={t("payments.my.loading")} />;

  const charges = rent?.charges ?? [];
  const open = charges.filter((charge) => charge.state !== "paid");
  const paid = charges.filter((charge) => charge.state === "paid");
  const openCents = open.reduce((sum, charge) => sum + charge.amountCents, 0);
  const money = (cents: number) => moneyLabel(cents, dates);
  /** The state of one charge in words. */
  const stateWords = (charge: MyCharge): string => {
    if (charge.waiting) return t("claim.state.waiting");
    if (charge.state === "paid") return t("payments.state.paid", { date: charge.paidAt ? momentLabel(charge.paidAt, dates).split(",")[0] : "" });
    if (charge.state === "overdue") return t(charge.daysOverdue === 1 ? "payments.state.overdue.one" : "payments.state.overdue.many", { days: charge.daysOverdue });
    return t("payments.state.due", { date: dayLabel(charge.dueDate, dates) });
  };
  const line = (charge: MyCharge) => (
    <li key={charge.month} className={cx("flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl bg-surface px-4 py-3", charge.state === "overdue" ? "border-2 border-ink" : "border border-line")}>
      <div className="min-w-0">
        <p className="font-semibold text-ink">{t("payments.my.rentFor", { month: monthLabel(charge.month, dates) })}</p>
        <p className={cx("text-sm", charge.state === "due" && !charge.waiting ? "text-ink-2" : "font-semibold text-ink")}>{stateWords(charge)}</p>
        {/* After "I have paid": when it was pressed. The office answers; until then nothing more can be pressed. */}
        {charge.waiting && <p className="mt-0.5 text-sm text-ink-2">{t("claim.waiting.since", { date: momentLabel(charge.claimedAt, dates) })}</p>}
        {/* The office answered that the money was not received: its reason, as it was written. */}
        {charge.refusedReason && (
          <p className="mt-1 whitespace-pre-wrap break-words rounded-lg border border-line-strong bg-surface-2 px-3 py-2 text-sm text-ink">
            {t("claim.refused", { reason: charge.refusedReason })} <span className="text-ink-2">{t("claim.refused.again")}</span>
          </p>
        )}
      </div>
      <p className="text-lg font-bold tabular-nums text-ink">{money(charge.amountCents)}</p>
      {charge.state !== "paid" && !charge.waiting && <PaidClaim month={charge.month} monthName={monthLabel(charge.month, dates)} amount={money(charge.amountCents)} onDone={reload} />}
    </li>
  );

  return (
    <AppShell
      role="student"
      name={user.name || user.email}
      detail={user.dormitory ? `${user.dormitory}${user.roomNumber ? ` · ${user.roomNumber}` : ""}` : undefined}
      onSignOut={() => signOut().then(() => router.push("/"))}
    >
      <PageHeader title={t("payments.my.title")} subtitle={t("payments.my.lead")} />

      {loadError && <div className="mb-5"><Alert tone="error">{t("payments.my.loadError")}</Alert></div>}

      {!rent ? (
        !loadError && <p className="flex items-center gap-2 text-sm text-ink-2"><Spinner /> {t("payments.my.loading")}</p>
      ) : charges.length === 0 ? (
        <Card className="px-6 py-12 text-center">
          <p className="font-semibold text-ink">{t("payments.my.empty.title")}</p>
          <p className="mt-1 text-sm text-ink-2">{t("payments.my.empty.body")}</p>
        </Card>
      ) : (
        <div className="mx-auto max-w-2xl">
          <section aria-labelledby="rent-open">
            <h2 id="rent-open" className="mb-3 text-base font-semibold text-ink">{t("payments.my.open")}</h2>
            {open.length === 0 ? (
              <Card className="px-5 py-6 text-center">
                <p className="font-semibold text-ink">{t("payments.my.nothingDue")}</p>
              </Card>
            ) : (
              <>
                <p className="mb-3 text-sm text-ink-2">{t("payments.my.total")}: <span className="text-lg font-bold tabular-nums text-ink">{money(openCents)}</span></p>
                <ul className="space-y-3">{open.map(line)}</ul>
              </>
            )}
          </section>

          {paid.length > 0 && (
            <section aria-labelledby="rent-paid" className="mt-8">
              <h2 id="rent-paid" className="mb-3 text-base font-semibold text-ink">{t("payments.my.paid")}</h2>
              <ul className="space-y-3">{paid.map(line)}</ul>
            </section>
          )}

          <p className="mt-6 rounded-lg border border-line-strong bg-surface-2 px-3.5 py-2.5 text-sm text-ink-2">{t("payments.my.note")}</p>
        </div>
      )}

      {/* The fees for a replaced key (Group D, item 12): shown only when the student has one. */}
      <MyKeyFees />
      <MyFines />
    </AppShell>
  );
}
