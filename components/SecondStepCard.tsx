"use client";
import { useEffect, useState } from "react";
import { ApiError } from "@/lib/api";
import { useWords } from "@/lib/LanguageContext";
import { keyInGroups } from "@/lib/second-step";
import { confirmSecondStepApp, fetchSecondStep, secondStepErrorKey, startSecondStep, switchOffSecondStep, switchOnSecondStep } from "@/lib/second-step-client";
import { ConfirmAsk } from "@/components/ConfirmAsk";
import { Alert, Card, Field, Spinner, btn, inputCls } from "@/components/ui";

type Stage =
  | { at: "loading" }
  | { at: "error" }
  | { at: "off" }
  | { at: "key"; key: string; link: string }
  | { at: "codes"; codes: string[] }
  | { at: "on" }
  | { at: "asking-off" };

/**
 * "Sign-in code from an app" on My profile, for staff (item 26 of the order
 * of 2026-12-07; FR-06, SEC-18).
 *
 * Switching on takes three small steps, in this order on purpose: the key
 * for the app, one code that proves the app has the key, and the recovery
 * codes. Only after the person said that the recovery codes are saved is
 * the second step switched on, so a page closed half-way locks nobody out.
 * Switching off asks for a code and asks "are you sure" first. The key and
 * the recovery codes are shown once and are not kept by this page.
 */
export function SecondStepCard() {
  const { t, locale } = useWords();
  const [stage, setStage] = useState<Stage>({ at: "loading" });
  const [code, setCode] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  useEffect(() => {
    let active = true;
    fetchSecondStep()
      .then((state) => active && setStage(state.available ? { at: state.on ? "on" : "off" } : { at: "error" }))
      .catch(() => active && setStage({ at: "error" }));
    return () => {
      active = false;
    };
  }, []);

  /** One call to the server, with the same handling of "busy" and of a refusal. */
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError("");
    setDone("");
    try {
      await work();
      setCode("");
    } catch (err) {
      setError(locale === "en" && err instanceof ApiError ? err.message : t(secondStepErrorKey(err)));
    } finally {
      setBusy(false);
    }
  };

  const codeField = (id: string) => (
    <Field label={t("signin.code.label")} htmlFor={id}>
      <input id={id} inputMode="numeric" autoComplete="one-time-code" maxLength={80} value={code} onChange={(e) => setCode(e.target.value)} className={inputCls} />
    </Field>
  );

  return (
    <Card className="p-5">
      <h2 className="text-base font-semibold text-ink">{t("secondStep.title")}</h2>
      <p className="mt-2 text-sm leading-6 text-ink-2">{t("secondStep.lead")}</p>

      {stage.at === "loading" && <p className="mt-3 flex items-center gap-2 text-sm text-ink-2"><Spinner /> {t("secondStep.loading")}</p>}
      {stage.at === "error" && <div className="mt-3"><Alert tone="error">{t("secondStep.loadError")}</Alert></div>}

      {stage.at === "off" && (
        <>
          <p className="mt-3 text-sm font-semibold text-ink">{t("secondStep.state.off")}</p>
          <button type="button" className={`${btn.primary} mt-3`} disabled={busy} onClick={() => run(async () => { const made = await startSecondStep(); setSaved(false); setStage({ at: "key", ...made }); })}>
            {busy ? <Spinner /> : t("secondStep.start")}
          </button>
        </>
      )}

      {stage.at === "key" && (
        <form className="mt-4 space-y-4" onSubmit={(e) => { e.preventDefault(); run(async () => { const { recoveryCodes } = await confirmSecondStepApp(code); setStage({ at: "codes", codes: recoveryCodes }); }); }}>
          <div>
            <h3 className="text-sm font-semibold text-ink">{t("secondStep.step1.title")}</h3>
            <p className="mt-1 text-sm leading-6 text-ink-2">{t("secondStep.step1.body")}</p>
            <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-muted">{t("secondStep.step1.key")}</p>
            <p className="mt-1 select-all break-all rounded-lg border-2 border-ink p-3 font-mono text-sm font-semibold text-ink">{keyInGroups(stage.key)}</p>
            <a href={stage.link} className={`${btn.secondary} mt-2`}>{t("secondStep.step1.link")}</a>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-ink">{t("secondStep.step2.title")}</h3>
            <div className="mt-2">{codeField("second-step-confirm")}</div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="submit" className={btn.primary} disabled={busy || !code.trim()}>{busy ? <Spinner /> : t("secondStep.confirm")}</button>
            <button type="button" className={btn.ghost} disabled={busy} onClick={() => { setCode(""); setError(""); setStage({ at: "off" }); }}>{t("secondStep.cancel")}</button>
          </div>
        </form>
      )}

      {stage.at === "codes" && (
        <div className="mt-4">
          <h3 className="text-sm font-semibold text-ink">{t("secondStep.step3.title")}</h3>
          <p className="mt-1 text-sm leading-6 text-ink-2">{t("secondStep.step3.body")}</p>
          <ul className="mt-2 grid select-all grid-cols-2 gap-x-4 gap-y-1 rounded-lg border-2 border-ink p-3 font-mono text-sm font-semibold text-ink">
            {stage.codes.map((one) => <li key={one} className="break-all">{one}</li>)}
          </ul>
          <label className="mt-3 flex min-h-11 items-center gap-2 text-sm text-ink">
            <input type="checkbox" className="h-5 w-5 accent-black" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
            {t("secondStep.step3.saved")}
          </label>
          <button type="button" className={`${btn.primary} mt-2`} disabled={busy || !saved} onClick={() => run(async () => { await switchOnSecondStep(); setStage({ at: "on" }); setDone(t("secondStep.done.on")); })}>
            {busy ? <Spinner /> : t("secondStep.finish")}
          </button>
        </div>
      )}

      {(stage.at === "on" || stage.at === "asking-off") && (
        <>
          <p className="mt-3 text-sm font-semibold text-ink">{t("secondStep.state.on")}</p>
          {stage.at === "on" && <button type="button" className={`${btn.secondary} mt-3`} onClick={() => { setError(""); setDone(""); setCode(""); setStage({ at: "asking-off" }); }}>{t("secondStep.off")}</button>}
          {stage.at === "asking-off" && (
            <ConfirmAsk
              id="second-step-off"
              question={t("secondStep.off.confirm")}
              note={t("secondStep.off.note")}
              yes={t("secondStep.off.yes")}
              busy={busy}
              disabled={!code.trim()}
              onYes={() => run(async () => { await switchOffSecondStep(code); setStage({ at: "off" }); setDone(t("secondStep.done.off")); })}
              onNo={() => { setCode(""); setError(""); setStage({ at: "on" }); }}
            >
              <div className="mt-3">{codeField("second-step-off-code")}</div>
            </ConfirmAsk>
          )}
          <p className="mt-3 text-xs text-muted">{t("secondStep.lost")}</p>
        </>
      )}

      {error && <div className="mt-3"><Alert tone="error">{error}</Alert></div>}
      {done && <div className="mt-3"><Alert tone="success">{done}</Alert></div>}
    </Card>
  );
}
