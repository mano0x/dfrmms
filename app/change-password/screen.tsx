"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useWords } from "@/lib/LanguageContext";
import { homeOf } from "@/lib/roles";
import { errorMessage } from "@/lib/reports";
import { passwordChangeSchema } from "@/lib/students";
import { changePassword } from "@/lib/students-client";
import { DraftNote, LanguageSwitch } from "@/components/LanguageSwitch";
import { Alert, Brand, Card, Field, Icon, LoadingScreen, Spinner, btn, cx, inputCls } from "@/components/ui";

/**
 * Choose one's own password (Phase 3 of the upgrade).
 *
 * Somebody whose password was typed by the dormitory office lands here at
 * the first sign-in and can do nothing else until it is replaced (decision
 * D54): the server refuses every other page and every other action. Anybody
 * else can come here to change their password.
 *
 * The page has no tabs on purpose: with a starting password there is
 * nowhere else to go. After the change every session ends, and the person
 * signs in again with the new password.
 */
export default function ChangePasswordScreen() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t } = useWords();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!loading && !user && !done) router.push("/");
  }, [user, loading, done, router]);

  if (done) {
    return (
      <div className="grid min-h-screen place-items-center bg-bg px-4">
        <div className="w-full max-w-sm text-center" role="status">
          <div className="flex justify-center"><Brand size="lg" /></div>
          <span className="mx-auto mt-6 grid h-11 w-11 place-items-center rounded-full bg-ink text-on-brand"><Icon.Check width={20} height={20} /></span>
          <h1 className="mt-4 text-xl font-bold text-ink">{t("password.done.title")}</h1>
          <p className="mt-2 text-sm text-ink-2">{t("password.done.body")}</p>
          <Link href="/" className={cx(btn.primary, "mt-6")}>{t("password.signin")}</Link>
        </div>
      </div>
    );
  }
  if (loading || !user || !role) return <LoadingScreen label={t("shell.checkingSession")} />;

  const must = user.mustChangePassword;
  const submit = async () => {
    if (next !== repeat) {
      setError(t("password.mismatch"));
      return;
    }
    // The same rules as on the server, so a slip is shown before anything is sent.
    const parsed = passwordChangeSchema.safeParse({ current, next });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await changePassword(current, next);
      // The server ended every session; this page forgets who was signed in.
      setDone(true);
      await signOut();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-bg">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          <Brand />
          <div className="flex items-center gap-2">
            <LanguageSwitch />
            <button type="button" className={btn.ghost} onClick={() => signOut().then(() => router.push("/"))} aria-label={t("shell.signOut")}>
              <Icon.Logout />
              <span className="hidden md:inline">{t("shell.signOut")}</span>
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-md px-4 py-10">
        {!must && (
          <Link href={homeOf(role)} className="inline-flex min-h-11 items-center text-sm font-medium text-ink-2 underline underline-offset-4 hover:text-ink">{t("password.back")}</Link>
        )}
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-ink">{must ? t("password.title.must") : t("password.title")}</h1>
        {must && <p className="mt-2 text-sm leading-6 text-ink-2">{t("password.must")}</p>}

        <Card className="mt-6 p-5">
          <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); if (!busy) submit(); }}>
            <Field label={t("password.current")} required htmlFor="pw-current">
              <input id="pw-current" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} maxLength={128} className={inputCls} />
            </Field>
            <Field label={t("password.next")} required htmlFor="pw-next" hint={t("password.next.hint")}>
              <input id="pw-next" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} maxLength={128} className={inputCls} />
            </Field>
            <Field label={t("password.repeat")} required htmlFor="pw-repeat">
              <input id="pw-repeat" type="password" autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} maxLength={128} className={inputCls} />
            </Field>
            {error && <Alert tone="error">{error}</Alert>}
            <button type="submit" disabled={busy} className={cx(btn.primary, "w-full")}>
              {busy ? <><Spinner /> {t("rooms.working")}</> : t("password.button")}
            </button>
          </form>
        </Card>
        <DraftNote className="mt-4" />
      </main>
    </div>
  );
}
