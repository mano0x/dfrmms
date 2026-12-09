"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ApiError, api } from "@/lib/api";
import { useAuth, type AuthUser } from "@/lib/AuthContext";
import { useWords } from "@/lib/LanguageContext";
import { firstPageFor, homeOf, isRole } from "@/lib/roles";
import { cancelSignIn, finishSignIn, type SignInAnswer } from "@/lib/second-step-client";
import { SETTINGS } from "@/lib/settings";
import type { MessageKey } from "@/lib/messages/en";
import { Landing } from "@/components/Landing";
import { DraftNote, LanguageSwitch } from "@/components/LanguageSwitch";
import { Alert, Brand, Field, Icon, LoadingScreen, Spinner, btn, cx, inputCls } from "@/components/ui";

const POINTS: { icon: typeof Icon.Clipboard; text: MessageKey }[] = [
  { icon: Icon.Clipboard, text: "signin.point1" },
  { icon: Icon.Clock, text: "signin.point2" },
  { icon: Icon.Check, text: "signin.point3" },
];

/** The words for a refused sign-in, by the kind of refusal. English readers get the server's own sentence, which can say how long to wait. */
const refusalKey = (status: number): MessageKey => {
  if (status === 401) return "signin.error.wrong";
  if (status === 429) return "signin.error.locked";
  if (status === 403) return "signin.error.noRole";
  return "signin.error.other";
};

/**
 * The first screen: one sign-in box for everybody (FR-UX-01). Nobody is
 * asked who they are: the server reads the role from the account and the
 * page opens that role's first page. The words speak to the student first
 * (FR-UX-02); staff use the same box.
 *
 * A staff account with a sign-in code from an app (item 26 of the order of
 * 2026-12-07) is asked for that code in the same box, after the password.
 * Until the code is right the server has signed nobody in.
 *
 * Below the box the screen goes on as a landing page (FR-UX-36): how it
 * works, what each role gets, how personal data is treated, and the way to
 * the user manual and the privacy notice (components/Landing.tsx).
 */
export default function SignInPage() {
  const router = useRouter();
  const { user, role, loading, refresh, recheck } = useAuth();
  const { t, locale } = useWords();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // The password was right and the account has a second step: the box asks for the code.
  const [needCode, setNeedCode] = useState(false);
  const [code, setCode] = useState("");

  // Already signed in: go on to the first page of the role. The server is asked again first, and its answer decides.
  // Every page sends a visitor whose role it does not expect to this screen. With a role remembered from before
  // (another account signed in in another tab) this screen would send them back, and the two would go on for ever.
  const uid = user?.uid;
  const mustChange = !!user?.mustChangePassword;
  useEffect(() => {
    if (loading || !uid || !role) return;
    let active = true;
    recheck().then((current) => {
      if (!active) return;
      // `undefined`: the server could not be asked just now, so go by what this page knows.
      const next = firstPageFor(current === undefined ? { role, mustChangePassword: mustChange } : current);
      if (next) router.push(next);
    });
    return () => {
      active = false;
    };
  }, [uid, role, mustChange, loading, router, recheck]);

  const signIn = async () => {
    setError("");
    setBusy(true);
    try {
      // The server checks the password and the lockout, reads the role from the account and sets the session cookie.
      const answer = await api<SignInAnswer>("/api/auth/login", { method: "POST", body: { email, password } });
      if (answer.secondStep) {
        // Nobody is signed in yet. The password is not kept on the page while the code is typed.
        setPassword("");
        setCode("");
        setNeedCode(true);
        return;
      }
      await open(answer.user);
    } catch (err) {
      if (err instanceof ApiError) setError(locale === "en" ? err.message : t(refusalKey(err.status)));
      else setError(t("signin.error.other"));
    } finally {
      setBusy(false);
    }
  };

  /** After the server signed the person in: read who it is and open the first page of the role. */
  const open = async (signedIn: AuthUser) => {
    await refresh();
    // The role comes from the server. An answer without a role we know opens nothing.
    router.push(signedIn.mustChangePassword ? "/change-password" : isRole(signedIn.role) ? homeOf(signedIn.role) : "/");
  };

  /** The second half of the sign-in: the code of the app, or a recovery code. The server checks it and only then signs in. */
  const sendCode = async () => {
    setError("");
    setBusy(true);
    try {
      await open((await finishSignIn(code)).user);
    } catch (err) {
      setCode("");
      if (err instanceof ApiError) setError(locale === "en" ? err.message : t(err.status === 429 ? "signin.error.locked" : err.status === 400 || err.status === 401 ? "signin.code.error.wrong" : "signin.error.other"));
      else setError(t("signin.error.other"));
    } finally {
      setBusy(false);
    }
  };

  /** "Back to the password": the waiting sign-in is ended on the server. */
  const backToPassword = () => {
    setNeedCode(false);
    setCode("");
    setError("");
    void cancelSignIn().catch(() => {});
  };

  if (loading || (user && role)) return <LoadingScreen label={t("shell.checkingSession")} />;

  return (
    <>
    <div id="top" className="grid min-h-screen bg-bg lg:grid-cols-[1.05fr_1fr]">
      {/* What the system is for, in the student's words */}
      <aside className="border-b border-line bg-surface-2 px-4 py-6 sm:px-10 lg:flex lg:items-center lg:border-b-0 lg:border-r lg:px-16 lg:py-10">
        <div className="mx-auto w-full max-w-md lg:mx-0">
          <div className="flex items-center justify-between gap-3">
            <Brand size="lg" />
            <div className="lg:hidden">
              <LanguageSwitch />
            </div>
          </div>
          <h1 className="mt-6 text-2xl font-bold leading-tight tracking-tight text-ink sm:text-3xl">{t("signin.headline")}</h1>
          <p className="mt-3 text-sm leading-6 text-ink-2">{t("signin.lead")}</p>

          <ul className="mt-6 hidden space-y-4 lg:block">
            {POINTS.map(({ icon: I, text }) => (
              <li key={text} className="flex gap-3 text-sm text-ink-2">
                <I width={20} height={20} className="mt-0.5 shrink-0 text-ink" />
                {t(text)}
              </li>
            ))}
          </ul>

          <p className="mt-6 flex items-start gap-2 text-sm font-semibold text-ink">
            <Icon.Alert width={18} height={18} className="mt-0.5 shrink-0" />
            {t("signin.emergency", { number: SETTINGS.emergencyNumber })}
          </p>

          <a href="#how" className="mt-4 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-ink-2 underline underline-offset-4 hover:text-ink focus:outline-none focus-visible:ring-4 focus-visible:ring-ring">
            {t("landing.more")}
            <Icon.ChevronDown width={16} height={16} />
          </a>
        </div>
      </aside>

      {/* The one sign-in box */}
      <main className="flex items-start justify-center px-4 py-8 sm:px-8 lg:items-center lg:py-12">
        <div className="ui-fade-up w-full max-w-sm">
          <div className="mb-6 hidden justify-end lg:flex">
            <LanguageSwitch />
          </div>

          {needCode ? (
            <>
              <h2 className="text-2xl font-bold tracking-tight text-ink">{t("signin.code.title")}</h2>
              <p className="mt-2 text-sm text-ink-2">{t("signin.code.lead")}</p>
              <form
                className="mt-6 space-y-5"
                onSubmit={(e) => {
                  e.preventDefault();
                  sendCode();
                }}
              >
                <Field label={t("signin.code.label")} htmlFor="signin-code" hint={t("signin.code.hint")}>
                  <input id="signin-code" inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={80} value={code} onChange={(e) => setCode(e.target.value)} className={inputCls} />
                </Field>

                {error && <Alert tone="error">{error}</Alert>}

                <button type="submit" disabled={busy || !code.trim()} className={cx(btn.primary, "w-full py-3")}>
                  {busy ? <Spinner /> : t("signin.code.button")}
                </button>
                <button type="button" disabled={busy} onClick={backToPassword} className={cx(btn.secondary, "w-full")}>
                  {t("signin.code.back")}
                </button>
              </form>
            </>
          ) : (
            <>
          <h2 className="text-2xl font-bold tracking-tight text-ink">{t("signin.title")}</h2>
          <p className="mt-2 text-sm text-muted">{t("signin.staff")}</p>

          <form
            className="mt-6 space-y-5"
            onSubmit={(e) => {
              e.preventDefault();
              signIn();
            }}
          >
            <Field label={t("signin.email")} htmlFor="email">
              <div className="relative">
                <Icon.Mail className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" width={16} height={16} />
                <input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={cx(inputCls, "pl-10")} />
              </div>
            </Field>

            <Field label={t("signin.password")} htmlFor="password">
              <div className="relative">
                <Icon.Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" width={16} height={16} />
                <input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={cx(inputCls, "pl-10")} />
              </div>
            </Field>

            {error && <Alert tone="error">{error}</Alert>}

            <button type="submit" disabled={busy} className={cx(btn.primary, "w-full py-3")}>
              {busy ? (
                <>
                  <Spinner /> {t("signin.busy")}
                </>
              ) : (
                t("signin.button")
              )}
            </button>

            <div className="text-center">
              <Link href="/forgot-password" className="inline-flex min-h-11 items-center text-sm font-medium text-ink-2 underline underline-offset-4 hover:text-ink">
                {t("signin.forgot")}
              </Link>
            </div>
          </form>
            </>
          )}

          <p className="mt-6 flex items-center gap-2 text-xs text-muted">
            <Icon.Shield width={14} height={14} />
            {t("signin.accounts")}
          </p>
          <DraftNote className="mt-3" />
        </div>
      </main>
    </div>
    <Landing />
    </>
  );
}
